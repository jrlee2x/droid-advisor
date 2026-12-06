"""Deterministic rebirth-cycle matching and sell/keep decisions."""

import re
from dataclasses import dataclass
from difflib import SequenceMatcher
from functools import lru_cache

from .cycles import CYCLES
from .qualities import QUALITY_ORDER, quality_covers, quality_table
from .fusion_recipes import FUSION_RECIPES

ALIASES = {
    "GROUNDMEC": "GROUNDMECH",
    "GROUNDMEK": "GROUNDMECH",
    "MONOWALKER": "MONOWLKR",
    "OPTISTRIKE": "OPTISTRK",
    "UTILTECULTITECH": "UTILTEC",
    "PROTOROLL": "PROTOROLLER",
    "PROTOROLLER": "PROTOROLLER",
    "MONOWLKR": "MONOWLKR",
    "SENATEHOVERCAM": "SENATEHOVERCAM",
}


def canonical(name: str) -> str:
    value = re.sub(r"[^A-Z0-9]", "", name.upper())
    return ALIASES.get(value, value)


ALL_DROIDS = sorted({name for rows in CYCLES.values() for row in rows for name in row}
                    | {r["output"] for r in FUSION_RECIPES})


@lru_cache(maxsize=2048)
def rebirth_uses(cycle: int, droid: str, include_ingredients: bool = True) -> tuple[tuple[int, str, str | None], ...]:
    """Direct uses, component coverage by owned fusions, and future recipe stock."""
    target = canonical(droid)
    owned_recipe = next((r for r in FUSION_RECIPES if canonical(r["output"]) == target), None)
    covers = {target} | ({canonical(n) for n in owned_recipe["ingredients"]} if owned_recipe else set())
    recipes = {canonical(r["output"]): r for r in FUSION_RECIPES}
    requirements = quality_table()[str(cycle)]
    uses = []
    for rb, names in enumerate(CYCLES[cycle], 1):
        for name, quality in zip(names, requirements[str(rb)]):
            if canonical(name) in covers:
                uses.append((rb, quality, None))
            elif include_ingredients:
                recipe = recipes.get(canonical(name))
                if recipe and target in {canonical(n) for n in recipe["ingredients"]}:
                    uses.append((rb, quality, recipe["output"]))
    return tuple(sorted(uses, key=lambda use: (use[0], use[2] is not None)))


@dataclass(frozen=True)
class Advice:
    droid: str
    safe_to_sell: bool
    completed_rebirth: int
    next_needed: int | None
    last_needed: int | None
    quality: str | None = None
    next_required_quality: str | None = None
    fusion_for: str | None = None

    @property
    def message(self) -> str:
        if self.quality == "SCOURGE" and self.next_needed is None:
            return "CHECK SCOURGEDEX / FUSION BEFORE SELLING: NO MORE REBIRTH USE THIS CYCLE"
        if self.safe_to_sell:
            suffix = f"LAST NEEDED AT RB{self.last_needed}" if self.last_needed else "NOT USED IN THIS CYCLE"
            return f"SAFE TO SELL: {suffix}"
        if self.fusion_for:
            return f"KEEP FOR FUSION: {self.fusion_for} FOR RB{self.next_needed}; CHECK INPUT VARIANTS AND QUANTITIES"
        if (
            self.quality
            and self.next_required_quality
            and not quality_covers(self.quality, self.next_required_quality)
        ):
            if self.next_required_quality.startswith("KYBER_") and self.quality == "SCOURGE":
                return f"KEEP: NEED {self.next_required_quality} OR HIGHER FOR RB{self.next_needed}; SCOURGE DOES NOT COVER KYBER COLOURS"
            action = "ROLL" if self.next_required_quality.startswith("KYBER_") else "UPGRADE"
            if action == "ROLL" and not self.quality.startswith("KYBER"):
                return f"KEEP: UPGRADE TO KYBER, THEN ROLL {self.next_required_quality} FOR RB{self.next_needed}"
            return f"KEEP: {action} TO {self.next_required_quality} FOR RB{self.next_needed}"
        return f"KEEP: NEEDED AT RB{self.next_needed}"


def advise(cycle: int, completed_rebirth: int, droid: str, quality: str | None = None) -> Advice:
    normalized_quality = quality.upper() if quality and quality.upper() in QUALITY_ORDER else None
    appearances = rebirth_uses(cycle, droid)
    future = [use for use in appearances if use[0] > completed_rebirth]
    next_future = min(future, default=None, key=lambda item: item[0])
    return Advice(
        droid=droid,
        safe_to_sell=not future and normalized_quality != "SCOURGE",
        completed_rebirth=completed_rebirth,
        next_needed=next_future[0] if next_future else None,
        last_needed=max((use[0] for use in appearances), default=None),
        quality=normalized_quality,
        next_required_quality=next_future[1] if next_future else None,
        fusion_for=next_future[2] if next_future else None,
    )


def safe_to_sell_droids(cycle: int, completed_rebirth: int) -> list[Advice]:
    """Return previously required droids with no remaining use in this cycle."""
    return [
        result
        for name in ALL_DROIDS
        if (
            (result := advise(cycle, completed_rebirth, name)).safe_to_sell
            and result.last_needed is not None
            and result.last_needed <= completed_rebirth
        )
    ]


def match_droid(text: str, threshold: float = 0.72) -> tuple[str | None, float]:
    normalized = canonical(text)
    exact = [name for name in ALL_DROIDS if canonical(name) == normalized]
    if exact:
        return max(exact, key=len), 1.0
    contained = [name for name in ALL_DROIDS if canonical(name) and canonical(name) in normalized]
    if contained:
        return max(contained, key=lambda name: len(canonical(name))), 1.0
    best_name, best_score = None, 0.0
    for name in ALL_DROIDS:
        token = canonical(name)
        score = SequenceMatcher(None, token, normalized).ratio()
        if score > best_score:
            best_name, best_score = name, score
    return (best_name, best_score) if best_score >= threshold else (None, best_score)


def detect_cycle(visible_droids: set[str]) -> tuple[int, int] | None:
    """Return (cycle, required_rb) only when the visible triple is unique."""
    wanted = {canonical(name) for name in visible_droids}
    if len(wanted) < 3:
        return None
    matches = []
    for cycle, rows in CYCLES.items():
        for rb, required in enumerate(rows, start=1):
            if {canonical(name) for name in required}.issubset(wanted):
                matches.append((cycle, rb))
    return matches[0] if len(matches) == 1 else None


def detect_rebirth_progress(visible_droids: set[str], rank: int, path: int | None = None) -> tuple[int, int] | None:
    """Resolve shared triples only with an explicit, matching menu path."""
    if path is None:
        match = detect_cycle(visible_droids)
        return match if match and match[1] == rank else None
    if path not in CYCLES or not 1 <= rank <= len(CYCLES[path]):
        return None
    wanted = {canonical(name) for name in visible_droids}
    required = {canonical(name) for name in CYCLES[path][rank - 1]}
    return (path, rank) if len(wanted) >= 3 and required.issubset(wanted) else None
