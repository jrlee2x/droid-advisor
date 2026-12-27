"""Windows capture and offline OCR helpers."""

from __future__ import annotations

import ctypes
import re
import time
from collections.abc import Iterable
from ctypes import wintypes
from dataclasses import dataclass

import numpy as np
from PIL import Image, ImageEnhance, ImageOps

from .engine import ALL_DROIDS, canonical
from .cycles import CYCLES, MAX_REBIRTH
from .droid_catalog import CATALOG, droid_metadata
from .qualities import ACTIVE_KYBER, RARITY_ORDER, SPAWN_VARIANT_ORDER, variant_label
from .advice_state import TextPatch, VisualEvidence


# OCR can give either "Red Kyber" or "Kyber Red". Match whole colour
# words on cards so e.g. BLUEPRINT or REQUIRED never counts as a colour.
_KYBER_COLOURS = "|".join(value.removeprefix("KYBER_") for value in ACTIVE_KYBER)
_KYBER_BADGE = re.compile(
    rf"\b(?=(?:KYBER[\s-]+({_KYBER_COLOURS})|({_KYBER_COLOURS})[\s-]+KYBER)\b)"
)
_SPAWN_LABELS = {canonical(value): value for value in SPAWN_VARIANT_ORDER}
_FINISH_LABELS = set(_SPAWN_LABELS) | {canonical(variant_label(value)) for value in ACTIVE_KYBER}
_SPAWN_NOTIFICATION = re.compile(
    rf"({'|'.join(_SPAWN_LABELS)})DROID({'|'.join(RARITY_ORDER)})SPAWN(?:ED)?"
)


@dataclass(frozen=True)
class OcrToken:
    text: str
    confidence: float
    box: tuple[tuple[float, float], ...]

    @property
    def center(self) -> tuple[float, float]:
        return (
            sum(point[0] for point in self.box) / len(self.box),
            sum(point[1] for point in self.box) / len(self.box),
        )

    @property
    def height(self) -> float:
        return max(p[1] for p in self.box) - min(p[1] for p in self.box)


@dataclass(frozen=True)
class CardScanRegion:
    """Short-lived panel geometry; never caches a droid identity or decision."""

    region_name: str
    identity_rect: tuple[int, int, int, int]
    controls: tuple[OcrToken, ...]
    visual: VisualEvidence
    captured_at: float


@dataclass(frozen=True)
class ScanPriorities:
    """Bounded OCR work selected from the inexpensive visual gates."""

    scan_rebirth_gate: bool
    probe_rebirth_fallback: bool
    interaction_active: bool
    scan_spawn: bool


def scan_priorities(
    card_gate: bool,
    rebirth_gate: bool,
    blueprint_gate: bool,
) -> ScanPriorities:
    """Keep card and blueprint decisions ahead of background OCR."""
    interaction_active = card_gate or blueprint_gate
    focused_ui_active = interaction_active or rebirth_gate
    return ScanPriorities(
        scan_rebirth_gate=rebirth_gate and not interaction_active,
        probe_rebirth_fallback=not focused_ui_active,
        interaction_active=interaction_active,
        scan_spawn=not focused_ui_active,
    )


class OfflineOcr:
    def __init__(self, threads: int = 1) -> None:
        import cv2
        from rapidocr_onnxruntime import RapidOCR

        # OpenCV also owns a worker pool, independent of ONNX. Its default
        # can fail inside cvtColor while a running game consumes the CPU.
        cv2.setNumThreads(threads)
        # Unrestricted ONNX defaults can consume every logical CPU and make a
        # full-screen scan block focused UI checks for more than a minute.
        self._engine = RapidOCR(
            intra_op_num_threads=threads,
            inter_op_num_threads=1,
            det_limit_type="max",
            det_limit_side_len=736,
        )

    def read(self, image: Image.Image, max_width: int = 1400, grayscale: bool = True) -> list[OcrToken]:
        # Limiting width keeps continuous monitoring light on typical gaming PCs.
        scale = min(1.0, max_width / image.width)
        if scale < 1:
            image = image.resize((int(image.width * scale), int(image.height * scale)))
        prepared = ImageEnhance.Contrast(ImageOps.grayscale(image) if grayscale else image).enhance(1.35)
        # Droid Tycoon UI text is upright. Skipping the angle classifier avoids
        # another model pass, and max-side limiting prevents thin crops from
        # being enlarged into multi-million-pixel detector inputs.
        result, _ = self._engine(prepared, use_cls=False)
        if not result:
            return []
        inverse = 1 / scale
        return [
            OcrToken(
                text=str(item[1]).strip(),
                confidence=float(item[2]),
                box=tuple((float(x) * inverse, float(y) * inverse) for x, y in item[0]),
            )
            for item in result
            if len(item) >= 3 and float(item[2]) >= 0.35
        ]


def read_region(
    ocr: OfflineOcr,
    image: Image.Image,
    box: tuple[int, int, int, int],
    max_width: int = 1400,
    grayscale: bool = True,
) -> list[OcrToken]:
    """OCR a crop and translate token boxes back to full-image coordinates."""
    left, top, _right, _bottom = box
    tokens = ocr.read(image.crop(box), max_width=max_width, grayscale=grayscale)
    return [
        OcrToken(
            text=token.text,
            confidence=token.confidence,
            box=tuple((x + left, y + top) for x, y in token.box),
        )
        for token in tokens
    ]


CARD_BUTTONS = ("WORK", "SWAP", "LOUNGE", "CUSTOMIZE", "SELL")


def _max_true_run(row: np.ndarray) -> int:
    padded = np.pad(row.astype(np.int8), (1, 1))
    changes = np.diff(padded)
    starts = np.flatnonzero(changes == 1)
    ends = np.flatnonzero(changes == -1)
    return int((ends - starts).max()) if len(starts) else 0


def _rows_with_run(mask: np.ndarray, run_length: int) -> np.ndarray:
    """Vectorized test for rows containing a contiguous run of true pixels."""
    if run_length <= 1:
        return mask.any(axis=1)
    cumulative = np.pad(np.cumsum(mask, axis=1, dtype=np.int32), ((0, 0), (1, 0)))
    windows = cumulative[:, run_length:] - cumulative[:, :-run_length]
    return (windows >= run_length).any(axis=1)


def _probe_pixels(image: Image.Image) -> np.ndarray:
    probe = image.copy()
    probe.thumbnail((640, 360))
    return np.asarray(probe.convert("RGB"))


def card_visual_gate(image: Image.Image) -> bool:
    """Detect the stable stack of yellow card controls without running OCR."""
    pixels = _probe_pixels(image)
    red, green, blue = pixels[..., 0], pixels[..., 1], pixels[..., 2]
    yellow = (
        (red > 170) & (green > 100) & (green < 235) &
        (blue < 95) & ((red.astype(int) - blue.astype(int)) > 100)
    )
    minimum_run = int(pixels.shape[1] * 0.10)
    active_rows = _rows_with_run(yellow, minimum_run)
    padded = np.pad(active_rows.astype(np.int8), (1, 1))
    changes = np.diff(padded)
    starts = np.flatnonzero(changes == 1)
    ends = np.flatnonzero(changes == -1)
    bands = sum((end - start) >= 4 for start, end in zip(starts, ends))
    return bool(bands >= 3)


def rebirth_visual_gate(image: Image.Image) -> bool:
    """Detect the bright green REBIRTH header in the top-left client area."""
    pixels = _probe_pixels(image)
    top = pixels[: max(1, int(pixels.shape[0] * 0.14)), : int(pixels.shape[1] * 0.33)]
    red, green, blue = top[..., 0], top[..., 1], top[..., 2]
    vivid_green = (
        (green > 150) &
        (green.astype(float) > red.astype(float) * 1.5) &
        (green.astype(float) > blue.astype(float) * 1.3)
    )
    return float(vivid_green.mean()) >= 0.035


def blueprint_visual_gate(image: Image.Image) -> bool:
    """Detect the wide cyan held-blueprint prompt without reading its text."""
    pixels = _probe_pixels(image)
    lower = pixels[int(pixels.shape[0] * 0.38): int(pixels.shape[0] * 0.82)]
    red, green, blue = lower[..., 0], lower[..., 1], lower[..., 2]
    cyan = (red < 105) & (green > 125) & (blue > 140)
    minimum_run = int(pixels.shape[1] * 0.18)
    return bool(_rows_with_run(cyan, minimum_run).any())


def visual_gates(image: Image.Image) -> tuple[bool, bool, bool]:
    """Return card, Rebirth, and blueprint gates from one downsample pass."""
    pixels = _probe_pixels(image)

    red, green, blue = pixels[..., 0], pixels[..., 1], pixels[..., 2]
    yellow = (
        (red > 170) & (green > 100) & (green < 235) &
        (blue < 95) & ((red.astype(int) - blue.astype(int)) > 100)
    )
    active_rows = _rows_with_run(yellow, int(pixels.shape[1] * 0.10))
    padded = np.pad(active_rows.astype(np.int8), (1, 1))
    changes = np.diff(padded)
    starts = np.flatnonzero(changes == 1)
    ends = np.flatnonzero(changes == -1)
    card = sum((end - start) >= 4 for start, end in zip(starts, ends)) >= 3

    top = pixels[: max(1, int(pixels.shape[0] * 0.14)), : int(pixels.shape[1] * 0.33)]
    tr, tg, tb = top[..., 0], top[..., 1], top[..., 2]
    vivid_green = (
        (tg > 150) &
        (tg.astype(float) > tr.astype(float) * 1.5) &
        (tg.astype(float) > tb.astype(float) * 1.3)
    )
    rebirth = float(vivid_green.mean()) >= 0.035

    lower = pixels[int(pixels.shape[0] * 0.38): int(pixels.shape[0] * 0.82)]
    lr, lg, lb = lower[..., 0], lower[..., 1], lower[..., 2]
    cyan = (lr < 105) & (lg > 125) & (lb > 140)
    blueprint = _rows_with_run(cyan, int(pixels.shape[1] * 0.18)).any()
    return bool(card), bool(rebirth), bool(blueprint)


def is_card_button_text(text: str) -> bool:
    """Accept button labels while rejecting tooltip sentences containing a cue."""
    upper = text.strip().upper()
    # OCR may join a capacity counter to its label (WORK16/16), but role
    # labels such as WORKER must never become action-column anchors.
    return any(
        re.fullmatch(rf"{cue}(?:\s*\d+\s*/\s*\d+)?", upper)
        for cue in CARD_BUTTONS
    )


def game_window_rect(title_terms: Iterable[str] = ("fortnite", "droid tycoon")) -> tuple[int, int, int, int] | None:
    user32 = ctypes.windll.user32
    user32.GetForegroundWindow.restype = wintypes.HWND
    matches: list[tuple[int, int, int, int]] = []
    terms = tuple(term.lower() for term in title_terms)
    foreground = user32.GetForegroundWindow()

    @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
    def callback(hwnd, _):
        # MSS reads visible desktop pixels, not an obscured window's private
        # back buffer. Scanning while another application covers Fortnite can
        # therefore interpret browser or chat text as an in-game notification.
        if hwnd != foreground or not user32.IsWindowVisible(hwnd) or user32.IsIconic(hwnd):
            return True
        length = user32.GetWindowTextLengthW(hwnd)
        if not length:
            return True
        buffer = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buffer, length + 1)
        if not any(term in buffer.value.lower() for term in terms):
            return True
        rect = wintypes.RECT()
        if user32.GetWindowRect(hwnd, ctypes.byref(rect)):
            width, height = rect.right - rect.left, rect.bottom - rect.top
            if width > 640 and height > 480:
                matches.append((rect.left, rect.top, width, height))
        return True

    user32.EnumWindows(callback, 0)
    return max(matches, key=lambda r: r[2] * r[3]) if matches else None


def capture_game() -> Image.Image | None:
    from mss import mss

    rect = game_window_rect()
    if rect is None:
        return None
    left, top, width, height = rect
    with mss() as camera:
        shot = camera.grab({"left": left, "top": top, "width": width, "height": height})
        return Image.frombytes("RGB", shot.size, shot.rgb)


def game_ui_viewport(image: Image.Image, target_aspect: float = 16 / 9) -> Image.Image:
    """Return Fortnite's centered UI viewport on ultrawide captures.

    Fortnite keeps interaction panels and prompts in a centered 16:9 safe
    area on 21:9 and 32:9 displays. Coordinate ratios calculated against the
    full ultrawide frame otherwise miss those controls.
    """
    if image.width / image.height <= 1.90:
        return image
    viewport_width = min(image.width, round(image.height * target_aspect))
    left = max(0, (image.width - viewport_width) // 2)
    return image.crop((left, 0, left + viewport_width, image.height))


def game_ui_viewports(
    image: Image.Image, target_aspect: float = 16 / 9
) -> list[tuple[str, Image.Image]]:
    """Return candidate Fortnite UI viewports for wide multi-monitor layouts.

    Most ultrawide clients use a centered 16:9 safe area, but some 32:9 and
    spanning-window configurations anchor menus to the left or right display.
    Returning all plausible regions lets the monitor learn the active layout
    without asking the player to configure a resolution preset.
    """
    if image.width / image.height <= 1.90:
        return [("full", image)]
    viewport_width = min(image.width, round(image.height * target_aspect))
    positions = (
        ("center", max(0, (image.width - viewport_width) // 2)),
        ("left", 0),
        ("right", max(0, image.width - viewport_width)),
    )
    result = []
    seen = set()
    for name, left in positions:
        if left in seen:
            continue
        seen.add(left)
        result.append((name, image.crop((left, 0, left + viewport_width, image.height))))
    return result


class GameCapture:
    """Thread-owned persistent capture session with a briefly cached game rect."""

    def __init__(self, rect_refresh_seconds: float = 0.0) -> None:
        from mss import mss

        self._camera = mss()
        self._rect_refresh_seconds = rect_refresh_seconds
        self._rect = None
        self._rect_checked_at = 0.0

    def capture(self) -> Image.Image | None:
        now = time.monotonic()
        # Revalidate on every probe by default. This immediately suspends
        # capture when Fortnite loses focus instead of scanning the window
        # that is visibly covering it.
        if self._rect is None or now - self._rect_checked_at >= self._rect_refresh_seconds:
            self._rect = game_window_rect()
            self._rect_checked_at = now
        if self._rect is None:
            return None
        left, top, width, height = self._rect
        try:
            shot = self._camera.grab({"left": left, "top": top, "width": width, "height": height})
        except Exception:
            self._rect = None
            raise
        return Image.frombytes("RGB", shot.size, shot.rgb)

    def close(self) -> None:
        self._camera.close()


def panel_is_open(tokens: list[OcrToken], width: int, height: int) -> bool:
    """Recognize the vertically stacked card controls, not stray world text."""
    card_cues = []
    for token in tokens:
        cx, cy = token.center
        if not (0.18 * width <= cx <= 0.82 * width and 0.30 * height <= cy <= 0.86 * height):
            continue
        if is_card_button_text(token.text):
            card_cues.append((cx, cy, token.text.upper()))
    if len(card_cues) < 3:
        return False
    # Real card buttons form a vertical column; unrelated UI labels do not.
    xs = [item[0] for item in card_cues]
    ys = sorted(item[1] for item in card_cues)
    aligned = max(xs) - min(xs) <= 0.28 * width
    vertically_spread = ys[-1] - ys[0] >= 0.16 * height
    return aligned and vertically_spread


def card_header_rect(tokens: list[OcrToken], width: int, height: int) -> tuple[int, int, int, int] | None:
    """Locate the name/quality block in either supported card layout."""
    cues = []
    for token in tokens:
        cx, cy = token.center
        if 0.25 * height <= cy <= 0.88 * height and is_card_button_text(token.text):
            cues.append((cx, cy))
    if len(cues) < 3:
        return None
    anchor_x = sum(x for x, _ in cues) / len(cues)
    first_button_y = min(y for _, y in cues)
    if anchor_x >= 0.55 * width:
        # Update 1.28 moved the identity block to the left of a right-side
        # action column. The droid name can now sit below the first button.
        return (
            max(0, int(0.12 * width)),
            max(0, int(0.22 * height)),
            min(width, int(min(anchor_x - 0.08 * width, 0.58 * width))),
            min(height, int(0.52 * height)),
        )
    return (
        max(0, int(anchor_x - 0.22 * width)),
        max(0, int(0.04 * height)),
        min(width, int(anchor_x + 0.28 * width)),
        min(height, int(first_button_y)),
    )


def rebirth_view_is_open(tokens: list[OcrToken]) -> bool:
    """Require menu-language evidence before changing the configured cycle."""
    text = " ".join(token.text.upper() for token in tokens)
    return "REBIRTH" in text and any(cue in text for cue in ("RANK", "NEED", "DROID", "REQUIRED", "COST"))


def rebirth_header_is_open(tokens: list[OcrToken]) -> bool:
    """Recognize a valid rank in the focused View Rebirth header strip.

    The caller has already confirmed the menu's visual gate. On very wide
    displays the word REBIRTH can fall outside this narrow OCR crop even while
    the adjacent Rank label remains clear, so requiring both words rejects a
    valid menu.
    """
    return rebirth_rank(tokens) is not None


def blueprint_is_visible(tokens: list[OcrToken], width: int, height: int) -> bool:
    """Trigger only on the held-blueprint pickup prompt."""
    lower_text = canonical(" ".join(
        token.text for token in tokens if token.center[1] >= 0.60 * height
    ))
    if "BLUEPRINT" in lower_text and "CRAFTING" in lower_text:
        return True
    for token in tokens:
        _cx, cy = token.center
        compact = canonical(token.text)
        if cy >= 0.60 * height and "BLUEPRINT" in compact and "CRAFTING" in compact:
            return True
    return False


def classify_interaction(
    tokens: list[OcrToken],
    width: int,
    height: int,
    card_gate: bool,
    blueprint_gate: bool,
    *,
    allow_ungated: bool = False,
) -> tuple[bool, bool]:
    """Return blueprint/card state after a visual gate requests focused OCR.

    Update 1.28's cyan card outline can resemble the held-blueprint prompt,
    while its orange action buttons can miss the legacy yellow-card gate. OCR
    button geometry is the definitive card check once either visual gate fires.
    """
    blueprint_open = (blueprint_gate or allow_ungated) and blueprint_is_visible(tokens, width, height)
    card_open = (
        not blueprint_open
        and (card_gate or blueprint_gate or allow_ungated)
        and panel_is_open(tokens, width, height)
    )
    return blueprint_open, card_open


def blueprint_droid(tokens: list[OcrToken]) -> tuple[str | None, float]:
    """Use the same conservative title reader for blueprints and owned cards."""
    return owned_droid(tokens)


def owned_droid(tokens: list[OcrToken]) -> tuple[str | None, float]:
    """Read complete title lines, never a fuzzy or substring match.

    Include the full catalog so an iconic/fusion name cannot be shortened to
    a rebirth droid. A weak or unknown title fragment invalidates its line.
    """
    names = {canonical(item.name): item.name.upper() for item in CATALOG.values()}
    names.update({canonical(name): name for name in ALL_DROIDS})
    lines: list[list[OcrToken]] = []
    for token in sorted(tokens, key=lambda item: (item.center[1], item.center[0])):
        # Tall two-character titles must not absorb small labels above them.
        # Require actual vertical overlap, not distance scaled by the tallest
        # token (which grouped an unrelated 2X event label into the R6 title).
        top = min(y for _, y in token.box)
        bottom = max(y for _, y in token.box)
        line = next((line for line in lines if min(
            max(y for _, y in line[0].box), bottom
        ) - max(min(y for _, y in line[0].box), top)
            >= min(line[0].height, token.height) * 0.5), None)
        if line is None:
            lines.append([token])
        else:
            line.append(token)
    candidates: dict[str, float] = {}
    labels = _FINISH_LABELS | set(RARITY_ORDER) | {"ICONIC", "WORKER", "COMPANION", "BATTLE"}
    for line in lines:
        line.sort(key=lambda token: token.center[0])
        compact = canonical(" ".join(token.text for token in line))
        if any(cue in compact for cue in (
            "SAFETOSELL", "KEEP", "NEEDEDAT", "NOTUSEDINTHISCYCLE", "NOTUSEDONTHISPATH",
            "LASTNEEDED", "FUSIONOPTION", "OPTIONALSUBSTITUTE",
        )):
            continue
        # Only standalone badge/role tokens can be removed. Unknown text
        # beside MOUSE, R2 or IG must not disappear into a shorter match.
        title = line if compact in names else [token for token in line if canonical(token.text) not in labels]
        if not title:
            continue
        confidence = min(token.confidence for token in title)
        key = canonical(" ".join(token.text for token in title))
        if confidence >= 0.80 and key in names:
            name = names[key]
            candidates[name] = max(candidates.get(name, 0.0), confidence)
    if len(candidates) != 1:
        return None, 0.0
    return next(iter(candidates.items()))


def focused_identity(tokens: list[OcrToken]) -> tuple[str | None, float, str | None, str | None]:
    """Validate the title against its badge; never invent a longer droid name."""
    name, confidence = owned_droid(tokens)
    finish, rarity = blueprint_details(tokens)
    badge_words = " ".join(token.text.upper() for token in tokens if token.confidence >= 0.80)
    badge_count = sum(bool(re.search(r"\b" + value + r"\b", badge_words)) for value in (*RARITY_ORDER, "ICONIC"))
    if not name or badge_count > 1:
        return None, 0.0, finish, rarity
    metadata = droid_metadata(name)
    if rarity and metadata and metadata.rarity != rarity:
        return None, 0.0, finish, rarity
    if metadata and metadata.kind == "ICONIC":
        # SCOURGE PRIME is a complete title, not a Scourge finish label.
        finish = "DEFAULT"
    key = canonical(name)
    longer = [item for other, item in CATALOG.items() if key != other and key in other]
    # A truncated title such as MOUSE needs a badge to rule out SNOW MOUSE.
    # RIC and RIC-1200 share a badge, so the short reading remains ambiguous.
    if longer and (not rarity or any(item.rarity == rarity for item in longer)):
        return None, 0.0, finish, rarity
    return name, confidence, finish, rarity


def identity_visual_evidence(full_image, image, region_name, rect, identity_tokens, controls):
    """Bind slow OCR to the title, badges and panel controls still on screen.

    Check text pixels on every capture rather than expiring a correct result
    just because OCR took longer than the capture interval. The title row has
    extra horizontal coverage so a longer name cannot reuse a short prefix.
    """
    offset = 0 if region_name in ("full", "left") else (
        full_image.width - image.width if region_name == "right" else (full_image.width - image.width) // 2
    )
    patches = []
    name, _ = owned_droid(identity_tokens)
    if not name:
        return VisualEvidence(full_image.size, ())
    name_key = canonical(name)
    title_count = 0
    for token in identity_tokens:
        if token.confidence < 0.80:
            continue
        key = canonical(token.text)
        is_title = bool(key) and key in name_key
        if not is_title and key not in (*RARITY_ORDER, "ICONIC"):
            continue
        title_count += int(is_title)
        xs, ys = zip(*token.box)
        margin = max(3, int(token.height * 0.15))
        box = (max(0, int(min(xs)) + rect[0] + offset - margin),
               max(0, int(min(ys)) + rect[1] - margin),
               # Title context catches a longer name reusing a short prefix.
               # Rarity words need only their own lettering: the old title-
               # sized extension included animated artwork beside RARE.
               min(full_image.width, int(max(xs)) + rect[0] + offset + (int(token.height * 2) if is_title else margin)),
               min(full_image.height, int(max(ys)) + rect[1] + margin))
        patches.append(TextPatch.capture(full_image, box, white_text=is_title, adaptive_threshold=not is_title))
    control_count = 0
    for token in controls:
        prompt_part = canonical(token.text)
        if is_card_button_text(token.text) or (len(prompt_part) >= 4 and prompt_part in "TOSSBLUEPRINTONCRAFTINGSTATION"):
            xs, ys = zip(*token.box)
            box = (int(min(xs)) + offset, int(min(ys)), int(max(xs)) + offset, int(max(ys)))
            patches.append(TextPatch.capture(full_image, box, adaptive_threshold=True))
            control_count += 1
    return VisualEvidence(full_image.size, tuple(patches) if title_count and control_count else ())


def card_controls_visual_evidence(full_image, image, region_name, controls):
    """Verify a located card's controls independently of animated title art."""
    offset = 0 if region_name in ("full", "left") else (
        full_image.width - image.width if region_name == "right" else (full_image.width - image.width) // 2
    )
    patches = []
    for token in controls:
        if not is_card_button_text(token.text):
            continue
        xs, ys = zip(*token.box)
        box = (int(min(xs)) + offset, int(min(ys)), int(max(xs)) + offset, int(max(ys)))
        patches.append(TextPatch.capture(full_image, box, adaptive_threshold=True))
    return VisualEvidence(full_image.size, tuple(patches) if len(patches) >= 3 else ())


def blueprint_details(tokens: list[OcrToken]) -> tuple[str | None, str | None]:
    """Return optional (finish, rarity) labels from the blueprint card."""
    words = " ".join(token.text.upper() for token in tokens if token.confidence >= 0.80).replace("_", " ")
    finishes = {value for value in SPAWN_VARIANT_ORDER if re.search(r"\b" + value + r"\b", words)}
    rarities = {value for value in (*RARITY_ORDER, "ICONIC") if re.search(r"\b" + value + r"\b", words)}
    finish = next(iter(finishes)) if len(finishes) == 1 else None
    rarity = next(iter(rarities)) if len(rarities) == 1 else None
    if finish == "KYBER":
        colours = {left or right for left, right in _KYBER_BADGE.findall(words)}
        if len(colours) == 1:
            finish = "KYBER_" + next(iter(colours))
        elif colours:
            finish = None  # Conflicting badges must not create an inactive inventory entry.
    return finish, rarity


def high_value_spawn(
    tokens: list[OcrToken],
    width: int,
    height: int,
    minimum_variant: str = "BESKAR",
    minimum_rarity: str = "LEGENDARY",
) -> tuple[str, str] | None:
    """Read Sandcrawler notifications meeting both configured minimums."""
    def notification_text(items: Iterable[OcrToken]) -> str:
        words = " ".join(item.text.upper() for item in items)
        # Flip the prefix only at a word boundary before compacting the OCR.
        # Otherwise the end of "REQUIRED KYBER" would look like a red badge.
        words = re.sub(rf"\b({_KYBER_COLOURS})[\s_-]*KYBER", r"KYBER\1", words)
        return canonical(words).replace("BESKER", "BESKAR")

    relevant_tokens = []
    for token in tokens:
        cx, cy = token.center
        if cx <= 0.68 * width and 0.20 * height <= cy <= 0.82 * height:
            relevant_tokens.append(token)
    lines: list[list[OcrToken]] = []
    for token in sorted(relevant_tokens, key=lambda item: (item.center[1], item.center[0])):
        cy = token.center[1]
        line = next(
            (
                candidate for candidate in lines
                if abs(sum(item.center[1] for item in candidate) / len(candidate) - cy)
                <= max(18.0, token.height * 1.5)
            ),
            None,
        )
        if line is None:
            lines.append([token])
        else:
            line.append(token)
    line_texts = [
        notification_text(sorted(line, key=lambda token: token.center[0]))
        for line in lines
    ]
    compact = notification_text(relevant_tokens)
    match = next(
        (
            candidate
            for text in (*line_texts, compact)
            if (candidate := _SPAWN_NOTIFICATION.search(text))
        ),
        None,
    )
    if not match:
        return None
    label, rarity = match.groups()
    finish = _SPAWN_LABELS[label]
    variant_floor = SPAWN_VARIANT_ORDER.get(str(minimum_variant).upper(), SPAWN_VARIANT_ORDER["BESKAR"])
    rarity_floor = RARITY_ORDER.get(str(minimum_rarity).upper(), RARITY_ORDER["LEGENDARY"])
    if SPAWN_VARIANT_ORDER[finish] >= variant_floor and RARITY_ORDER[rarity] >= rarity_floor:
        return finish, rarity
    return None


def rebirth_rank(tokens: list[OcrToken]) -> int | None:
    """Read the target rank shown by the View Rebirth menu (for example Rank23)."""
    text = " ".join(token.text for token in tokens)
    match = re.search(r"RANK\s*(\d{1,2})\b", text, re.IGNORECASE)
    return int(match.group(1)) if match and 1 <= int(match.group(1)) <= MAX_REBIRTH else None


def rebirth_path(tokens: list[OcrToken]) -> int | None:
    """Read only a confident PATH N label, never a nearby HUD number."""
    text = " ".join(token.text for token in tokens if token.confidence >= 0.80)
    matches = {int(value) for value in re.findall(r"\bPATH\s*(\d+)\b", text, re.IGNORECASE)}
    return next(iter(matches)) if len(matches) == 1 and matches.issubset(CYCLES) else None


def rebirth_visual_evidence(full_image, image, region_name, header_tokens, requirement_tokens, path_tokens=()):
    """Keep slow progress reads valid only while their exact menu text remains."""
    offset = 0 if region_name in ("full", "left") else (
        full_image.width - image.width if region_name == "right" else (full_image.width - image.width) // 2
    )
    names = {canonical(name) for name in visible_droids(requirement_tokens)}
    if rebirth_rank(header_tokens) is None or len(names) < 3:
        return VisualEvidence(full_image.size, ())
    def label_tokens(tokens, label):
        text = " ".join(token.text for token in tokens)
        match = re.search(rf"\b{label}\s*\d+\b", text, re.IGNORECASE)
        if not match:
            return []
        selected, start = [], 0
        for token in tokens:
            end = start + len(token.text)
            if start < match.end() and end > match.start():
                selected.append(token)
            start = end + 1
        return selected

    # Track split Rank/10 and PATH/3 labels, excluding changing ping/FPS text.
    tokens = [*label_tokens(header_tokens, "RANK"), *label_tokens(path_tokens, "PATH"), *[
        token for token in requirement_tokens if canonical(token.text) in names and token.confidence >= 0.80
    ]]
    patches = []
    for token in tokens:
        xs, ys = zip(*token.box)
        box = (max(0, int(min(xs)) + offset - 1), max(0, int(min(ys)) - 1),
               min(full_image.width, int(max(xs)) + offset + 2), min(full_image.height, int(max(ys)) + 2))
        patches.append(TextPatch.capture(full_image, box, white_text=True))
    return VisualEvidence(full_image.size, tuple(patches))


def visible_droids(tokens: list[OcrToken]) -> set[str]:
    """Require complete, confident names before changing rebirth progress."""
    names = {canonical(name): name for name in ALL_DROIDS}
    return {
        names[canonical(token.text)] for token in tokens
        if token.confidence >= 0.80 and canonical(token.text) in names
    }


def selected_droid(tokens: list[OcrToken], width: int, height: int) -> tuple[str | None, float]:
    button_cues = []
    for token in tokens:
        cx, cy = token.center
        if 0.25 * height <= cy <= 0.88 * height and is_card_button_text(token.text):
            button_cues.append((cx, cy))
    anchor_x = sum(x for x, _ in button_cues) / len(button_cues) if button_cues else width * 0.42
    first_button_y = min((y for _, y in button_cues), default=height * 0.56)

    identity_tokens = []
    role_labels = {"BATTLE", "WORKER", "COMPANION"}
    for token in tokens:
        cx, cy = token.center
        classic_header = (
            0.03 * width <= cx <= 0.82 * width
            and 0.08 * height <= cy < first_button_y
            and (not button_cues or abs(cx - anchor_x) <= 0.28 * width)
        )
        side_identity = (
            bool(button_cues)
            and anchor_x >= 0.55 * width
            and 0.10 * width <= cx <= anchor_x - 0.12 * width
            and 0.20 * height <= cy <= 0.56 * height
        )
        if not (classic_header or side_identity):
            continue
        token_key = canonical(token.text)
        if token_key in role_labels or any(
            phrase in token.text.upper()
            for phrase in ("SAFE TO SELL", "KEEP", "NEEDED AT", "NOT USED IN THIS CYCLE",
                           "NOT USED ON THIS PATH", "FUSION OPTION", "OPTIONAL SUBSTITUTE")
        ):
            continue
        identity_tokens.append(token)
    return owned_droid(identity_tokens)


def completed_rebirth(tokens: list[OcrToken], width: int, height: int) -> int | None:
    candidates = []
    for token in tokens:
        cx, cy = token.center
        if not (0.10 * width <= cx <= 0.32 * width and 0.70 * height <= cy <= 0.91 * height):
            continue
        for raw in re.findall(r"\b\d{1,2}\b", token.text):
            if 0 <= int(raw) <= MAX_REBIRTH:
                candidates.append((cy, int(raw), token.confidence))
    if not candidates:
        return None
    # The green indicator sits near 22% from the left and 80% from the top.
    return min(candidates, key=lambda item: (abs(item[0] / height - 0.80), -item[2]))[1]
