"""Shared rebirth quality hierarchy and requirement data."""

import json
import sys
from functools import lru_cache
from pathlib import Path

QUALITY_ORDER = {
    "BASE": 0,
    "GOLD": 1,
    "DIAMOND": 2,
    "RAINBOW": 3,
    "BESKAR": 4,
    "GALACTIC": 5,
    "STELLAR": 6,
    "KYBER": 7,
    # Display order only. Use quality_covers for rebirth eligibility.
    "KYBER_GREEN": 7,
    "KYBER_BLUE": 7.1,
    "KYBER_PURPLE": 7.2,
    "KYBER_YELLOW": 7.3,
    "SCOURGE": 8,
}

SPAWN_VARIANT_ORDER = {
    "DEFAULT": 0,
    "GOLD": 1,
    "DIAMOND": 2,
    "RAINBOW": 3,
    "BESKAR": 4,
    "GALACTIC": 5,
    "STELLAR": 6,
    "KYBER": 7,
    "SCOURGE": 8,
}
RARITY_ORDER = {
    "COMMON": 0,
    "RARE": 1,
    "EPIC": 2,
    "LEGENDARY": 3,
    "MYTHIC": 4,
}
SPAWN_VARIANTS = tuple(SPAWN_VARIANT_ORDER)
RARITIES = tuple(RARITY_ORDER)
INVENTORY_RARITIES = RARITIES + ("ICONIC",)

ACTIVE_KYBER = ("KYBER_GREEN", "KYBER_BLUE", "KYBER_PURPLE", "KYBER_YELLOW")


def quality_covers(owned: str, required: str) -> bool:
    """Scourge substitutes for tiers, but never a required Kyber colour."""
    if required in ACTIVE_KYBER:
        return owned in ACTIVE_KYBER and ACTIVE_KYBER.index(owned) >= ACTIVE_KYBER.index(required)
    return QUALITY_ORDER.get(owned, -1) >= QUALITY_ORDER.get(required, 99)


@lru_cache(maxsize=1)
def quality_table() -> dict:
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
    return json.loads((base / "assets" / "quality_requirements.json").read_text(encoding="utf-8"))
