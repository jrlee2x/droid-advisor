"""Deterministic rebirth path matching and sell/keep decisions."""

import re
from collections import Counter
from dataclasses import dataclass
from difflib import SequenceMatcher
from functools import lru_cache

from .cycles import CYCLES
from .qualities import ACTIVE_KYBER, QUALITY_ORDER, quality_covers, quality_table, variant_label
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
_RECIPES = {canonical(r["output"]): r for r in FUSION_RECIPES}
_INPUT_COUNTS = {
    recipe["output"]: Counter(map(canonical, recipe["ingredients"])) for recipe in FUSION_RECIPES
}


@lru_cache(maxsize=2048)
def rebirth_uses(cycle: int, droid: str, include_ingredients: bool = True) -> tuple[tuple[int, str, str | None], ...]:
    """Named targets and, optionally, inputs to a required fusion recipe."""
    target = canonical(droid)
    requirements = quality_table()[str(cycle)]
    uses = []
    for rb, names in enumerate(CYCLES[cycle], 1):
        for name, quality in zip(names, requirements[str(rb)]):
            if canonical(name) == target:
                uses.append((rb, quality, None))
            elif include_ingredients:
                recipe = _RECIPES.get(canonical(name))
                if recipe and target in _INPUT_COUNTS[recipe["output"]]:
                    uses.append((rb, quality, recipe["output"]))
    return tuple(sorted(uses, key=lambda use: (use[0], use[2] is not None)))


@dataclass(frozen=True)
class CoverageUse:
    """A named component an owned fusion can substitute for at this minimum."""

    rank: int
    name: str
    quality: str

    def label(self, finish: str | None = None) -> str:
        if self.quality == "BASE":
            minimum = "any variant"
        elif self.quality in ACTIVE_KYBER:
            minimum = variant_label(self.quality)
            if self.quality != ACTIVE_KYBER[-1]:
                minimum += " or higher"
        else:
            minimum = f"{self.quality.title()} or higher"
        status = ""
        if finish:
            status = " · this copy qualifies" if quality_covers(finish, self.quality) else " · this copy falls short"
        return f"{self.name} at RB{self.rank} · {minimum}{status}"


@lru_cache(maxsize=2048)
def coverage_uses(cycle: int, droid: str) -> tuple[CoverageUse, ...]:
    """Optional substitutions, ordered by rank and then by target slot."""
    recipe = _RECIPES.get(canonical(droid))
    if not recipe:
        return ()
    components = _INPUT_COUNTS[recipe["output"]]
    requirements = quality_table()[str(cycle)]
    return tuple(
        CoverageUse(rank, name, quality)
        for rank, names in enumerate(CYCLES[cycle], 1)
        for name, quality in zip(names, requirements[str(rank)])
        if canonical(name) in components
    )


@dataclass(frozen=True)
class FusionUse:
    """A required output, its variant, and copies of this input per craft."""

    rank: int
    output: str
    quantity: int
    quality: str

    def label(self, ingredient: str) -> str:
        return f"{self.quantity}× {ingredient} → {self.output} (RB{self.rank})"


@lru_cache(maxsize=2048)
def fusion_uses(cycle: int, droid: str) -> tuple[FusionUse, ...]:
    """Return only recipes whose outputs appear on the selected path."""
    target = canonical(droid)
    return tuple(
        FusionUse(rank, output, _INPUT_COUNTS[output][target], quality)
        for rank, quality, output in rebirth_uses(cycle, droid)
        if output is not None
    )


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
    next_direct: int | None = None
    fusions: tuple[FusionUse, ...] = ()
    coverage: tuple[CoverageUse, ...] = ()

    @property
    def fusion_only(self) -> bool:
        return bool(self.fusions) and self.next_direct is None

    @property
    def coverage_only(self) -> bool:
        return bool(self.coverage) and self.next_needed is None

    @property
    def message(self) -> str:
        if self.quality == "SCOURGE" and self.next_needed is None and not self.coverage:
            return "CHECK SCOURGEDEX / FUSION BEFORE SELLING: NO MORE REBIRTH USE ON THIS PATH"
        if self.safe_to_sell:
            suffix = f"LAST NEEDED AT RB{self.last_needed}" if self.last_needed else "NOT USED ON THIS PATH"
            return f"SAFE TO SELL: {suffix}"
        lines = []
        if self.next_direct is not None:
            lines.append(self._direct_message())
        elif self.fusion_only:
            lines.append("KEEP FOR FUSION IF NEEDED")
        lines.extend(f"Fusion option: {use.label(self.droid)}" for use in self.fusions)
        # An early owned fusion can match many components. Keep the banner
        # brief while preserving all future substitutions in the data.
        lines.extend(f"Optional substitute for {use.label(self.quality)}" for use in self.coverage[:2])
        if len(self.coverage) > 2:
            lines.append(f"+{len(self.coverage) - 2} more optional substitutions")
        if self.coverage_only and self.quality == "SCOURGE":
            lines.append("CHECK SCOURGEDEX / FUSION BEFORE SELLING")
        return "\n".join(lines)

    def _direct_message(self) -> str:
        if (
            self.quality
            and self.next_required_quality
            and not quality_covers(self.quality, self.next_required_quality)
        ):
            if self.next_required_quality.startswith("KYBER_") and self.quality == "SCOURGE":
                minimum = self.next_required_quality
                if minimum != ACTIVE_KYBER[-1]:
                    minimum += " OR HIGHER"
                return f"KEEP: NEED {minimum} FOR RB{self.next_direct}. SCOURGE DOES NOT COVER KYBER COLOURS"
            action = "ROLL" if self.next_required_quality.startswith("KYBER_") else "UPGRADE"
            if action == "ROLL" and not self.quality.startswith("KYBER"):
                return f"KEEP: UPGRADE TO KYBER, THEN ROLL {self.next_required_quality} FOR RB{self.next_direct}"
            return f"KEEP: {action} TO {self.next_required_quality} FOR RB{self.next_direct}"
        return f"KEEP: NEEDED AT RB{self.next_direct}"


def advise(cycle: int, completed_rebirth: int, droid: str, quality: str | None = None) -> Advice:
    normalized_quality = quality.upper() if quality and quality.upper() in QUALITY_ORDER else None
    appearances = rebirth_uses(cycle, droid)
    future = [use for use in appearances if use[0] > completed_rebirth]
    coverage = tuple(use for use in coverage_uses(cycle, droid) if use.rank > completed_rebirth)
    next_future = future[0] if future else None
    # A recipe's required finish belongs to the output. Don't tell players
    # to upgrade an ingredient to it or hide a separate, later direct use.
    next_direct = next((use for use in future if use[2] is None), None)
    return Advice(
        droid=droid,
        safe_to_sell=not future and not coverage and normalized_quality != "SCOURGE",
        completed_rebirth=completed_rebirth,
        next_needed=next_future[0] if next_future else None,
        last_needed=max((use[0] for use in appearances), default=None),
        quality=normalized_quality,
        next_required_quality=next_direct[1] if next_direct else None,
        fusion_for=next_future[2] if next_future else None,
        next_direct=next_direct[0] if next_direct else None,
        fusions=tuple(use for use in fusion_uses(cycle, droid) if use.rank > completed_rebirth),
        coverage=coverage,
    )


def safe_to_sell_droids(cycle: int, completed_rebirth: int) -> list[Advice]:
    """Return previously required droids with no remaining use on this path."""
    return [
        result
        for name in ALL_DROIDS
        if (
            (result := advise(cycle, completed_rebirth, name)).safe_to_sell
            and result.last_needed is not None
            and result.last_needed <= completed_rebirth
        )
    ]


def fusion_candidates(cycle: int, completed_rebirth: int) -> list[tuple[str, FusionUse]]:
    """Show past targets now useful only as ingredients, one row per craft."""
    return sorted(
        (
            (name, use)
            for name in ALL_DROIDS
            if (direct := rebirth_uses(cycle, name, include_ingredients=False))
            and direct[-1][0] <= completed_rebirth
            for use in fusion_uses(cycle, name)
            if use.rank > completed_rebirth
        ),
        key=lambda item: (item[1].rank, item[1].output, item[0]),
    )


def coverage_candidates(cycle: int, completed_rebirth: int) -> list[tuple[str, CoverageUse]]:
    """Past targets that could still stand in for a named component."""
    options = []
    for recipe in FUSION_RECIPES:
        name = recipe["output"]
        targets = rebirth_uses(cycle, name, include_ingredients=False)
        if targets and targets[-1][0] <= completed_rebirth:
            options.extend((name, use) for use in coverage_uses(cycle, name) if use.rank > completed_rebirth)
    return sorted(options, key=lambda item: (item[1].rank, item[1].name, item[0]))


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
