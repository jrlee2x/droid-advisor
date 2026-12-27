"""Protect the v1.43 trait reference against missing droids and mixed-up roll pools."""

import json
from pathlib import Path

from PIL import Image

from droid_advisor.droid_income import ICONIC_DROIDS
from droid_advisor.engine import canonical

ASSETS = Path(__file__).resolve().parents[1] / "rebirth-chart-site" / "assets"
GUIDE = json.loads((ASSETS / "droid-traits.json").read_text(encoding="utf-8"))


def test_iconic_traits_match_current_roster_and_active_slots():
    cards = GUIDE["iconics"]
    by_droid = {canonical(row["name"]): (row["trait"], row["slot"]) for row in cards}
    assert len(cards) == len(by_droid) == len({row["trait"] for row in cards})
    assert set(by_droid) == {canonical(row["name"]) for row in ICONIC_DROIDS}
    # Reviewed against Droidex and Droid Tycoon Helper, 2026-12-23.
    assert by_droid == {
        "B1MERCENARY": ("On Retainer", "work"),
        "B2EMO": ("Salvage Burst", "companion"),
        "BB8": ("Upgrade Chip Master", "work"),
        "BOSSB9": ("Family Business", "work"),
        "C3PO": ("Droid Sell Master", "work"),
        "CB23": ("Hyperdrive", "mission"),
        "CHOPPER": ("Crit Expert", "companion"),
        "DO": ("Fusion Master", "work"),
        "DJR3X": ("World Mission Master", "work"),
        "IG11MARSHAL": ("Blueprint Protector", "companion"),
        "MISTERBONES": ("Lifesteal", "companion"),
        "R2D2": ("Double Crate Chance", "mission"),
        "SCOURGEPRIME": ("Hive Mind Master", "work"),
        "WG22": ("Flawless Duplicator", "companion"),
    }


def test_each_iconic_has_a_portrait_and_separate_base_perk():
    for card in GUIDE["iconics"]:
        assert card["perk"] and card["effect"] and card["perk"] != card["effect"]
        assert card["portrait"] == "iconic-" + card["name"].lower().replace(" ", "-") + ".webp"
        with Image.open(ASSETS / "portraits" / card["portrait"]) as portrait:
            assert portrait.format == "WEBP"
            assert portrait.width == portrait.height >= 256
            portrait.verify()


def test_general_trait_tiers_and_iconic_exclusions():
    tiered, rainbow = GUIDE["tiered"], GUIDE["rainbow"]
    assert len(tiered) == 11 and len(rainbow) == 5
    assert len({row["trait"] for rows in GUIDE.values() for row in rows}) == 30
    assert {row["trait"] for row in tiered + rainbow if not row["iconic"]} == {
        "Credit Per Second Multiplier", "Upgrade Chip Bonus", "Mission Efficiency",
        "Passive Credits", "Overclocked", "Fusion Preservation",
    }
    assert {row["trait"] for row in rainbow if row["iconic"]} == {"Chip Finder", "Golden Splash Refill"}
    for row in tiered:
        numbers = [int(value.strip("+%")) for value in row["values"]]
        assert len(numbers) == 4 and numbers == sorted(set(numbers))
