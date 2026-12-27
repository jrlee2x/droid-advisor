"""Path-specific ingredient options, distinct from direct rebirth needs."""

from collections import Counter

import pytest

from droid_advisor.engine import (
    ALL_DROIDS, CoverageUse, FusionUse, advise, canonical, coverage_candidates, coverage_uses,
    fusion_candidates, fusion_uses, rebirth_uses, safe_to_sell_droids,
)
from droid_advisor.inventory import InventoryLedger


def test_scrp_r_is_used_at_rb44_and_can_optionally_cover_r6_at_rb46(tmp_path):
    assert rebirth_uses(4, "SCRP-R") == ((44, "KYBER", None),)
    assert rebirth_uses(4, "SCRP-R", False) == ((44, "KYBER", None),)
    assert coverage_uses(4, "SCRP R")[-1] == CoverageUse(46, "R6", "KYBER_BLUE")
    before = advise(4, 43, "SCRP-R")
    assert before.next_direct == 44 and not before.coverage_only
    assert "KEEP: NEEDED AT RB44" in before.message
    assert "Optional substitute for R6 at RB46" in before.message
    after = advise(4, 44, "SCRP-R", "KYBER")
    assert after.next_direct is after.next_needed is after.next_required_quality is None
    assert after.last_needed == 44 and after.coverage_only and not after.safe_to_sell
    assert "Blue Kyber or higher" in after.message and "falls short" in after.message
    assert not any(word in after.message for word in ["KEEP", "SELL", "NEEDED", "UPGRADE", "ROLL"])
    assert ("SCRP-R", CoverageUse(46, "R6", "KYBER_BLUE")) in coverage_candidates(4, 44)
    assert "SCRP-R" not in {a.droid for a in safe_to_sell_droids(4, 45)}
    assert "SCRP-R" in {a.droid for a in safe_to_sell_droids(4, 46)}
    assert "SCRP-R" not in {name for name, _ in coverage_candidates(4, 46)}
    assert not advise(4, 46, "SCRP-R", "SCOURGE").safe_to_sell
    ledger = InventoryLedger(tmp_path / "inventory.json")
    ledger.set("SCRP-R", 1, "SCOURGE")
    assert not ledger.assess(4, 44, "R6").covered
    ledger.add_unit("SCRP-R", "KYBER_BLUE")
    assert ledger.assess(4, 44, "R6").covered
    assert "Optional substitute for R6" in ledger.assess(4, 44, "SCRP-R").message


@pytest.mark.parametrize("finish, eligible", [
    ("STELLAR", False), ("KYBER", False), ("KYBER_GREEN", False), ("SCOURGE", False),
    ("KYBER_BLUE", True), ("KYBER_PURPLE", True), ("KYBER_YELLOW", True), ("KYBER_RED", True),
])
def test_optional_substitution_checks_the_held_variant(finish, eligible):
    advice = advise(4, 44, "SCRP-R", finish)
    assert ("this copy qualifies" if eligible else "this copy falls short") in advice.message
    assert advice.coverage_only and not advice.safe_to_sell


def test_multiple_optional_components_expire_independently():
    choices = advise(6, 43, "RIV-3T", "KYBER_BLUE")
    assert choices.coverage == (
        CoverageUse(45, "KX", "KYBER_PURPLE"), CoverageUse(46, "RIC", "KYBER_BLUE"),
        CoverageUse(54, "IG", "KYBER_RED"),
    )
    assert choices.next_needed is None and choices.last_needed == 43
    assert "falls short" in choices.message and "qualifies" in choices.message
    assert advise(6, 45, "RIV-3T").coverage == choices.coverage[1:]
    assert not advise(6, 46, "RIV-3T").safe_to_sell
    assert advise(6, 46, "RIV-3T").coverage == choices.coverage[2:]
    assert advise(6, 54, "RIV-3T").safe_to_sell


def test_b2_heavy_needed_again_in_red_on_path_five_but_only_for_fusion_on_two():
    before = advise(5, 14, "B2 HEAVY", "GOLD")
    assert before.next_direct == 15 and not before.fusion_only
    assert before.next_required_quality == "DIAMOND"
    assert "ARM-CORE (RB47)" in before.message
    after = advise(5, 15, "B2 HEAVY", "GOLD")
    assert after.next_direct == 53 and not after.fusion_only and not after.safe_to_sell
    assert after.fusions == (FusionUse(47, "ARM-CORE", 1, "KYBER_BLUE"),)
    assert after.next_required_quality == "KYBER_RED"
    assert not advise(5, 47, "B2 HEAVY").safe_to_sell
    assert advise(5, 53, "B2 HEAVY").safe_to_sell
    assert "SCOURGEDEX" in advise(5, 53, "B2 HEAVY", "SCOURGE").message
    ingredient = advise(2, 38, "B2 HEAVY", "GOLD")
    assert ingredient.fusion_only and not ingredient.safe_to_sell
    assert ingredient.fusions == (FusionUse(52, "ARM-CORE", 1, "KYBER_YELLOW"),)
    assert ingredient.next_required_quality is None
    assert "ROLL" not in ingredient.message and "UPGRADE" not in ingredient.message
    assert advise(2, 52, "B2 HEAVY").safe_to_sell


def test_same_rank_direct_target_and_fusion_require_different_finishes():
    advice = advise(2, 47, "IG", "KYBER_BLUE")
    assert advice.next_direct == 48 and not advice.fusion_only
    assert advice.fusions == (
        FusionUse(48, "AX-L", 2, "KYBER_BLUE"), FusionUse(55, "RIV-3T", 1, "KYBER_YELLOW"),
    )
    assert "ROLL TO KYBER_YELLOW FOR RB48" in advice.message
    assert "2× IG → AX-L (RB48)" in advice.message


def test_multiple_outputs_survive_alias_matching_and_expire_independently(tmp_path):
    ledger = InventoryLedger(tmp_path / "inventory.json")
    ledger.set("GROUNDMECH", 1, "KYBER")
    before = ledger.assess(5, 40, "GROUND MEC")
    assert before.fusions == (
        FusionUse(45, "SCRP-R", 1, "STELLAR"),
        FusionUse(46, "QIK-BIT", 2, "KYBER"),
    )
    assert "NOT NEEDED" not in before.message and "DUPLICATE" not in before.message
    assert advise(5, 45, "GROUND MEK").fusions == before.fusions[1:]
    assert ledger.assess(5, 46, "GROUNDMECH").message == "NOT NEEDED AGAIN ON THIS PATH"


@pytest.mark.parametrize("path", range(1, 7))
def test_every_ingredient_and_sell_list_matches_independent_path_data(path, rebirth_reference):
    data = rebirth_reference
    recipes = {r["name"]: Counter(map(canonical, r["inputs"])) for r in data["recipes"]}
    targets = [(row["to"], slot["droidName"], slot["variant"].replace("DEFAULT", "BASE"))
               for row in data["cycles"][str(path)] for slot in row["requiredDroids"]]
    expected = {}
    for name in ALL_DROIDS:
        key = canonical(name)
        uses = tuple(
            FusionUse(rank, output, recipes[output][key], quality)
            for rank, output, quality in targets if key in recipes.get(output, {})
        )
        assert fusion_uses(path, name) == uses
        direct = [rank for rank, target, _ in targets if canonical(target) == key]
        if direct and uses:
            expected[name] = (max(direct), uses)
    for completed in range(len(data["cycles"][str(path)]) + 1):
        options = fusion_candidates(path, completed)
        assert Counter(options) == Counter(
            (name, use) for name, (last, uses) in expected.items()
            for use in uses if last <= completed < use.rank
        )
        sold = {advice.droid for advice in safe_to_sell_droids(path, completed)}
        assert not sold.intersection(name for name, _ in options)
