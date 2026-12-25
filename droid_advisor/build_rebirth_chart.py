"""Build shareable Droid Advisor rebirth path charts and web preview assets."""

from __future__ import annotations

import json
import random
from collections import Counter
from itertools import groupby
from operator import itemgetter
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from .build_rebirth_tiles import WIDTH as CARD_WIDTH
from .build_rebirth_tiles import (
    COVERAGE_MINT, FUSION_AMBER, QUALITY_COLORS, RARITY_COLORS, next_rebirth, next_use, render_card,
)
from .cycles import CYCLES, MAX_REBIRTH, NUM_CYCLES
from .qualities import QUALITY_ORDER, quality_table
from .engine import canonical, coverage_uses, fusion_uses, rebirth_uses
from .fusion_recipes import FUSION_RECIPES
from .rebirth_metadata import CREDIT_COSTS, REGULAR_REBIRTH_NOVA, SUPER_REBIRTH_REWARDS, rarity_for


ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "rebirth-chart-site"
ASSETS = SITE / "assets"
BRANDING = Path(__file__).resolve().parent / "assets" / "branding"

BG = "#07111f"
PANEL = "#0b1a2e"
INK = "#ffffff"
MUTED = "#9cb0c8"
CYAN = "#34d7ff"
ORANGE = "#ff9d00"
PINK = "#ff2870"
GAME_UPDATE = "1.42"


def font(name: str, size: int) -> ImageFont.FreeTypeFont:
    path = Path("C:/Windows/Fonts") / name
    try:
        return ImageFont.truetype(str(path), size)
    except OSError:
        return ImageFont.load_default()


TITLE = font("ariblk.ttf", 66)
SUBTITLE = font("arialbd.ttf", 25)
CYCLE_TITLE = font("ariblk.ttf", 28)
CYCLE_META = font("arialbd.ttf", 15)
OG_TITLE = font("ariblk.ttf", 56)
OG_SUBTITLE = font("arialbd.ttf", 25)
OG_STAT = font("ariblk.ttf", 31)
OG_LABEL = font("arialbd.ttf", 15)
LIST_TITLE = font("ariblk.ttf", 46)
LIST_META = font("arialbd.ttf", 18)
LIST_GROUP = font("arialbd.ttf", 24)
LIST_ROW = font("arialbd.ttf", 17)
LIST_SMALL = font("arialbd.ttf", 12)
LIST_FUSION = font("arialbd.ttf", 14)

RARITY_ORDER = ("COMMON", "RARE", "EPIC", "LEGENDARY", "MYTHIC")
QUALITY_SHORT = {
    "BASE": "BASE",
    "GOLD": "GOLD",
    "DIAMOND": "DIAMOND",
    "RAINBOW": "RAINBOW",
    "BESKAR": "BESKAR",
    "GALACTIC": "GALACTIC",
    "STELLAR": "STELLAR",
    "KYBER": "KYBER",
    "KYBER_GREEN": "K GREEN+",
    "KYBER_BLUE": "K BLUE+",
    "KYBER_PURPLE": "K PURPLE+",
    "KYBER_YELLOW": "K YELLOW",
    "SCOURGE": "SCOURGE",
}
LIST_WIDTH = 2200
LIST_HEIGHT = 700


def starfield(size: tuple[int, int], seed: int) -> Image.Image:
    image = Image.new("RGB", size, BG)
    draw = ImageDraw.Draw(image)
    width, height = size
    rng = random.Random(seed)  # nosec B311: decorative and deterministic
    for _ in range(max(90, width * height // 13000)):
        x = rng.randrange(width)
        y = rng.randrange(height)
        radius = 1 if rng.random() < 0.9 else 2
        color = rng.choice(("#112943", "#173553", "#1d4266", "#214d75"))
        draw.ellipse((x, y, x + radius, y + radius), fill=color)
    return image


def fitted_logo(max_size: tuple[int, int]) -> Image.Image:
    source = Image.open(BRANDING / "droid-advisor-logo-v1.png").convert("RGBA")
    alpha = source.getchannel("A")
    bounds = alpha.getbbox()
    if bounds:
        source = source.crop(bounds)
    source.thumbnail(max_size, Image.Resampling.LANCZOS)
    return source


def draw_centered(draw: ImageDraw.ImageDraw, y: int, text: str, font_obj: ImageFont.ImageFont, fill: str, width: int) -> None:
    box = draw.textbbox((0, 0), text, font=font_obj)
    draw.text(((width - (box[2] - box[0])) / 2, y), text, font=font_obj, fill=fill)


def prep_records(cycle: int) -> dict[str, list[dict[str, object]]]:
    """Summarize each droid at every rank that changes its keep/sell advice."""
    first_target = {}
    for rank, droids in enumerate(CYCLES[cycle], start=1):
        for name in droids:
            first_target.setdefault(name, rank)

    ingredient_names = {name for recipe in FUSION_RECIPES for name in recipe["ingredients"]}
    grouped = {rarity: [] for rarity in RARITY_ORDER}
    for name in ingredient_names | first_target.keys():
        history = []
        quality = "BASE"
        fusion_last = None
        direct_last = None
        for rank, uses in groupby(rebirth_uses(cycle, name), key=itemgetter(0)):
            for _, needed_quality, recipe in uses:
                if recipe:
                    fusion_last = rank
                else:
                    direct_last = rank
                    if QUALITY_ORDER[needed_quality] > QUALITY_ORDER[quality]:
                        quality = needed_quality
            if fusion_last or rank >= first_target.get(name, MAX_REBIRTH + 1):
                history.append({"last": rank, "quality": quality, "fusion_last": fusion_last,
                                "direct_last": direct_last})
        if history:
            rarity = rarity_for(name)
            grouped[rarity].append({
                "name": name, "rarity": rarity, "first": first_target.get(name, history[0]["last"]),
                **history[-1], "earlier": history[:-1],
            })
    for rarity in RARITY_ORDER:
        grouped[rarity].sort(key=lambda item: (int(item["last"]), int(item["first"]), str(item["name"])))
    return grouped


def prep_list_landscape(cycle: int) -> Image.Image:
    """Render all five rarity lists side by side for one path."""
    grouped = prep_records(cycle)
    substitutes = {
        row["name"]: [use for use in coverage_uses(cycle, row["name"]) if use.rank > row["first"]]
        for rows in grouped.values() for row in rows
    }
    list_height = max(LIST_HEIGHT, 268 + max(
        sum(30 + 20 * (len(fusion_uses(cycle, row["name"])) + len(substitutes[row["name"]])) for row in rows)
        for rows in grouped.values()
    ))
    image = starfield((LIST_WIDTH, list_height), 8000 + cycle)
    draw = ImageDraw.Draw(image)

    logo = fitted_logo((82, 82))
    image.paste(logo, (28, 18), logo)
    draw.text((128, 21), "KEEP / SELL QUICK LIST", font=LIST_TITLE, fill=INK)
    draw.text((131, 76), f"PATH {cycle}  •  RB1 TO RB{MAX_REBIRTH}", font=LIST_META, fill=CYAN)
    legend = "NAME COLOR = REBIRTH VARIANT  •  RB = LAST TARGET OR RECIPE  •  AMBER = INGREDIENT  •  MINT = OPTIONAL SUBSTITUTE"
    legend_width = draw.textlength(legend, font=LIST_META)
    draw.text((LIST_WIDTH - 28 - legend_width, 76), legend, font=LIST_META, fill=MUTED)
    draw.line((24, 116, LIST_WIDTH - 24, 116), fill=ORANGE, width=4)

    padding = 24
    gap = 12
    card_top = 134
    card_bottom = list_height - 50
    card_width = (LIST_WIDTH - padding * 2 - gap * (len(RARITY_ORDER) - 1)) // len(RARITY_ORDER)
    for index, rarity in enumerate(RARITY_ORDER):
        records = grouped[rarity]
        tier_last = max(int(record["last"]) for record in records)
        rarity_color = RARITY_COLORS[rarity]
        left = padding + index * (card_width + gap)
        right = left + card_width
        draw.rounded_rectangle(
            (left, card_top, right, card_bottom),
            radius=20,
            fill="#050b14",
            outline=rarity_color,
            width=3,
        )
        draw.rounded_rectangle((left + 2, card_top + 2, right - 2, card_top + 52), radius=17, fill=PANEL)
        draw.text((left + 16, card_top + 14), f"{rarity}  •  {len(records)}", font=LIST_GROUP, fill=rarity_color)
        clear_text = f"LAST USE RB{tier_last}"
        clear_width = draw.textlength(clear_text, font=LIST_SMALL)
        draw.text((right - 15 - clear_width, card_top + 21), clear_text, font=LIST_SMALL, fill=INK)

        row_y = card_top + 66
        for record in records:
            quality = str(record["quality"])
            name = str(record["name"])
            last = int(record["last"])
            row_color = QUALITY_COLORS[quality]
            draw.ellipse((left + 15, row_y + 6, left + 25, row_y + 16), fill=row_color)
            draw.text((left + 33, row_y + 1), name, font=LIST_ROW, fill=row_color)
            quality_text = QUALITY_SHORT[quality] if record["direct_last"] else "INPUT ONLY"
            if record["direct_last"] and record["direct_last"] < last:
                quality_text += f" TO RB{record['direct_last']}"
            quality_width = draw.textlength(quality_text, font=LIST_SMALL)
            draw.text((right - 68 - quality_width, row_y + 5), quality_text, font=LIST_SMALL, fill=MUTED)
            last_text = f"RB{last}"
            last_width = draw.textlength(last_text, font=LIST_ROW)
            draw.text((right - 14 - last_width, row_y + 1), last_text, font=LIST_ROW, fill=INK)
            row_y += 23
            for use in fusion_uses(cycle, name):
                note = f"Fusion RB{use.rank}  •  {use.quantity}× for {use.output}  •  {QUALITY_SHORT[use.quality]} output"
                draw.text((left + 33, row_y), note, font=LIST_FUSION, fill=FUSION_AMBER)
                row_y += 20
            for use in substitutes[name]:
                note = f"Optional RB{use.rank}  •  {use.name}  •  {QUALITY_SHORT[use.quality]}"
                draw.text((left + 33, row_y), note, font=LIST_FUSION, fill=COVERAGE_MINT)
                row_y += 20
            row_y += 7

    footer = "SAVE THE LISTED COPIES IF YOU STILL NEED TO CRAFT THE OUTPUT. CHECK THE MACHINE PREVIEW AND YOUR NEXT PATH BEFORE SELLING."
    draw_centered(draw, list_height - 34, footer, LIST_FUSION, FUSION_AMBER, LIST_WIDTH)
    return image


def prep_json() -> dict[str, dict[str, list[dict[str, object]]]]:
    payload: dict[str, dict[str, list[dict[str, object]]]] = {}
    for cycle in CYCLES:
        payload[str(cycle)] = {}
        for rarity, records in prep_records(cycle).items():
            payload[str(cycle)][rarity] = [
                {
                    "name": str(record["name"]),
                    "quality": str(record["quality"]),
                    "last": int(record["last"]),
                    "fusion_last": record.get("fusion_last"),
                    "direct_last": record["direct_last"],
                    "earlier": record["earlier"],
                }
                for record in records
            ]
    return payload


def rank_json() -> dict[str, list[dict[str, object]]]:
    """Export the requirements and rewards shown on each downloadable card."""
    payload: dict[str, list[dict[str, object]]] = {}
    recipes = {canonical(r["output"]): dict(Counter(r["ingredients"])) for r in FUSION_RECIPES}
    for cycle, rows in CYCLES.items():
        requirements = quality_table()[str(cycle)]
        payload[str(cycle)] = []
        for rank, names in enumerate(rows, start=1):
            rewards = SUPER_REBIRTH_REWARDS.get(rank)
            payload[str(cycle)].append({
                "rank": rank,
                "cost": CREDIT_COSTS[rank],
                "nova": REGULAR_REBIRTH_NOVA.get(rank, 0),
                "srb": None if not rewards else {
                    "nova": rewards[0],
                    "credit_percent": rewards[1],
                    "xp_percent": rewards[2],
                },
                "droids": [
                    {
                        "name": name,
                        "quality": quality,
                        "rarity": rarity_for(name),
                        "next_use": next_use(cycle, rank, name),
                        "next_rebirth": next_rebirth(cycle, rank, name),
                        **({
                            "ingredients": recipes[canonical(name)],
                            "coverage": [
                                {"rank": use.rank, "name": use.name, "quality": use.quality}
                                for use in coverage_uses(cycle, name) if use.rank > rank
                            ],
                        } if canonical(name) in recipes else {}),
                    }
                    for name, quality in zip(names, requirements[str(rank)], strict=True)
                ],
            })
    return payload


def card_stack(cycle: int) -> Image.Image:
    gap = 8
    cards = [render_card(cycle, rank) for rank in range(1, MAX_REBIRTH + 1)]
    height = sum(card.height for card in cards) + gap * (len(cards) - 1)
    stack = Image.new("RGB", (CARD_WIDTH, height), BG)
    y = 0
    for card in cards:
        stack.paste(card, (0, y))
        y += card.height + gap
    return stack


def cycle_chart(cycle: int, stack: Image.Image) -> Image.Image:
    padding = 22
    header = 104
    width = CARD_WIDTH + padding * 2
    height = header + stack.height + padding
    image = starfield((width, height), 4000 + cycle)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((padding, 18, width - padding, 84), radius=18, fill=PANEL, outline=ORANGE, width=3)
    draw_centered(draw, 25, f"REBIRTH PATH {cycle}", CYCLE_TITLE, INK, width)
    draw_centered(draw, 59, f"RB1-{MAX_REBIRTH} | AMBER = FUTURE FUSION INPUT", CYCLE_META, CYAN, width)
    image.paste(stack, (padding, header))
    return image


def master_chart(stacks: dict[int, Image.Image]) -> Image.Image:
    padding = 30
    gap = 12
    masthead = 212
    column_header = 82
    stack_height = next(iter(stacks.values())).height
    width = padding * 2 + NUM_CYCLES * CARD_WIDTH + (NUM_CYCLES - 1) * gap
    height = masthead + column_header + stack_height + padding
    image = starfield((width, height), 12635)
    draw = ImageDraw.Draw(image)

    logo = fitted_logo((154, 154))
    image.alpha_composite(logo, (padding + 2, 26)) if image.mode == "RGBA" else image.paste(logo, (padding + 2, 26), logo)
    draw.text((206, 36), "DROID ADVISOR", font=TITLE, fill=INK)
    draw.text((209, 116), "COMPLETE REBIRTH PATH CHART", font=SUBTITLE, fill=CYAN)
    draw.text((209, 153), f"UPDATE {GAME_UPDATE}  •  PATHS 1-{NUM_CYCLES}  •  RB1-RB{MAX_REBIRTH}  •  AMBER = FUTURE FUSION INPUT", font=SUBTITLE, fill=MUTED)
    draw.line((padding, masthead - 10, width - padding, masthead - 10), fill=ORANGE, width=4)

    for index, cycle in enumerate(range(1, NUM_CYCLES + 1)):
        x = padding + index * (CARD_WIDTH + gap)
        draw.rounded_rectangle((x, masthead + 2, x + CARD_WIDTH, masthead + 66), radius=18, fill=PANEL, outline=ORANGE, width=3)
        draw_centered_in_box(draw, (x, masthead + 11, x + CARD_WIDTH, masthead + 48), f"REBIRTH PATH {cycle}", CYCLE_TITLE, INK)
        draw_centered_in_box(draw, (x, masthead + 45, x + CARD_WIDTH, masthead + 64), f"{MAX_REBIRTH} REBIRTHS", CYCLE_META, CYAN)
        image.paste(stacks[cycle], (x, masthead + column_header))
    return image


def draw_centered_in_box(
    draw: ImageDraw.ImageDraw,
    box: tuple[int, int, int, int],
    text: str,
    font_obj: ImageFont.ImageFont,
    fill: str,
) -> None:
    left, top, right, bottom = box
    bounds = draw.textbbox((0, 0), text, font=font_obj)
    text_width = bounds[2] - bounds[0]
    text_height = bounds[3] - bounds[1]
    draw.text(
        (left + (right - left - text_width) / 2, top + (bottom - top - text_height) / 2 - bounds[1]),
        text,
        font=font_obj,
        fill=fill,
    )


def og_preview(stacks: dict[int, Image.Image]) -> Image.Image:
    width, height = 1200, 630
    image = starfield((width, height), 12636)
    draw = ImageDraw.Draw(image)
    logo = fitted_logo((190, 190))
    image.paste(logo, (55, 52), logo)
    draw.text((285, 63), "DROID ADVISOR", font=OG_TITLE, fill=INK)
    draw.text((289, 137), "COMPLETE REBIRTH PATH CHART", font=OG_SUBTITLE, fill=CYAN)
    draw.text((289, 178), f"UPDATE {GAME_UPDATE}  •  PATHS 1–{NUM_CYCLES}  •  RB1–RB{MAX_REBIRTH}", font=OG_SUBTITLE, fill=MUTED)

    stats = ((str(len(CYCLES)), "PATHS"), (str(MAX_REBIRTH), "REBIRTHS EACH"), (str(len(CYCLES) * MAX_REBIRTH), "TARGET CARDS"))
    for index, (value, label) in enumerate(stats):
        left = 285 + index * 270
        draw.rounded_rectangle((left, 236, left + 238, 326), radius=18, fill=PANEL, outline=ORANGE, width=3)
        draw.text((left + 20, 249), value, font=OG_STAT, fill=INK)
        draw.text((left + 20, 293), label, font=OG_LABEL, fill=ORANGE)

    draw.rounded_rectangle((285, 337, 1063, 367), radius=15, fill=PANEL, outline=CYAN, width=2)
    draw_centered_in_box(draw, (285, 337, 1063, 367), "AMBER MARKS INGREDIENTS FOR LATER FUSIONS", OG_LABEL, CYAN)

    crop_y = 0
    crop_height = 224
    gap = 16
    thumb_width = (width - 110 - (NUM_CYCLES - 1) * gap) // NUM_CYCLES
    for index, cycle in enumerate(range(1, NUM_CYCLES + 1)):
        stack = stacks[cycle]
        sample = stack.crop((0, crop_y, CARD_WIDTH, min(stack.height, crop_y + 4 * 125 + 3 * 8)))
        sample.thumbnail((thumb_width, crop_height), Image.Resampling.LANCZOS)
        x = 55 + index * (thumb_width + gap)
        draw.rounded_rectangle((x - 4, 397, x + thumb_width + 4, 622), radius=14, fill=PANEL, outline=ORANGE, width=2)
        image.paste(sample, (x, 406))
        draw_centered_in_box(draw, (x, 368, x + thumb_width, 396), f"PATH {cycle}", OG_LABEL, CYAN)
    return image


def build() -> None:
    if set(CYCLES) != set(range(1, NUM_CYCLES + 1)):
        raise ValueError("Path numbers are incomplete")
    if any(len(rows) != MAX_REBIRTH for rows in CYCLES.values()):
        raise ValueError(f"Every path must include RB1 through RB{MAX_REBIRTH}")

    ASSETS.mkdir(parents=True, exist_ok=True)
    (ASSETS / "rebirth-ranks.json").write_text(
        json.dumps(rank_json(), indent=2),
        encoding="utf-8",
    )
    quick_data = prep_json()
    (ASSETS / "rebirth-quick-lists.json").write_text(
        json.dumps(quick_data, indent=2),
        encoding="utf-8",
    )
    for cycle in CYCLES:
        quick = prep_list_landscape(cycle)
        quick.save(ASSETS / f"rebirth-quick-list-cycle-{cycle}.png", optimize=True)
        quick.thumbnail((1680, 1080), Image.Resampling.LANCZOS)
        quick.save(ASSETS / f"rebirth-quick-list-cycle-{cycle}-web.webp", "WEBP", quality=76, method=6)

    stacks = {cycle: card_stack(cycle) for cycle in CYCLES}
    for cycle, stack in stacks.items():
        chart = cycle_chart(cycle, stack)
        chart.save(ASSETS / f"rebirth-cycle-{cycle}.png", optimize=True)
        web_chart = chart.copy()
        web_chart.thumbnail((320, 6000), Image.Resampling.LANCZOS)
        web_chart.save(ASSETS / f"rebirth-cycle-{cycle}-web.webp", "WEBP", quality=48, method=6)

    master = master_chart(stacks)
    master.save(ASSETS / "droid-advisor-all-rebirth-cycles.png", optimize=True)
    web_master = master.copy()
    web_master.thumbnail((650, 1900), Image.Resampling.LANCZOS)
    web_master.save(ASSETS / "droid-advisor-all-rebirth-cycles-web.webp", "WEBP", quality=40, method=6)

    preview = og_preview(stacks)
    preview.save(ASSETS / "droid-advisor-rebirth-chart-preview.jpg", quality=88, optimize=True, progressive=True)
    fitted_logo((256, 256)).save(ASSETS / "droid-advisor-logo.png", optimize=True)

    print(f"Built {NUM_CYCLES} path charts with {MAX_REBIRTH} rebirths each")
    for path in sorted(ASSETS.glob("*")):
        print(f"{path.name}: {path.stat().st_size:,} bytes")


if __name__ == "__main__":
    build()
