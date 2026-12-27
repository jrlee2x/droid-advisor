"""Keep the published reference data aligned with reviewed game requirements."""

import json
from collections import Counter
from pathlib import Path

from droid_advisor.droid_catalog import CATALOG, income_per_second
from droid_advisor.engine import advise, canonical
from droid_advisor.qualities import QUALITY_ORDER
from droid_advisor.rebirth_metadata import CREDIT_COSTS

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "rebirth-chart-site" / "assets"


def test_hosted_rebirth_ranks_match_reviewed_requirements_and_advisor(rebirth_reference):
    reference = rebirth_reference
    rewards = {row["rebirth"]: row for row in reference["rewards"]}
    recipes = {r["name"]: dict(Counter(r["inputs"])) for r in reference["recipes"]}
    cycles = json.loads((ASSETS / "rebirth-ranks.json").read_text())
    assert cycles.keys() == reference["cycles"].keys()
    for cycle, cards in cycles.items():
        targets = [
            (row["to"], slot["droidName"], slot["variant"].replace("DEFAULT", "BASE"))
            for row in reference["cycles"][cycle] for slot in row["requiredDroids"]
        ]
        for card, source in zip(cards, reference["cycles"][cycle], strict=True):
            rank = source["to"]
            assert card["rank"] == rank
            assert card["cost"] == CREDIT_COSTS[rank]
            reward = rewards.get(rank, {})
            assert card["nova"] == reward.get("regularNovaCrystals", 0)
            assert card["srb"] == (None if not reward else {
                "nova": reward["novaCrystals"],
                "credit_percent": reward["creditMultPercent"],
                "xp_percent": reward["xpMultPercent"],
            })
            expected = sorted(
                (canonical(slot["droidName"]), slot["variant"].replace("DEFAULT", "BASE"))
                for slot in source["requiredDroids"]
            )
            assert sorted((canonical(slot["name"]), slot["quality"]) for slot in card["droids"]) == expected
            for slot in card["droids"]:
                assert slot["rarity"] == CATALOG[canonical(slot["name"])].rarity
                advice = advise(int(cycle), rank, slot["name"])
                assert slot["next_use"] == advice.next_needed
                assert slot["next_rebirth"] == advice.next_direct
                assert slot.get("ingredients") == recipes.get(slot["name"])
                # Never use component eligibility as evidence of another named requirement.
                assert slot["next_rebirth"] == next((
                    rb for rb, name, _ in targets
                    if rb > rank and canonical(name) == canonical(slot["name"])
                ), None)
                assert slot.get("coverage", []) == [
                    {"rank": rb, "name": name, "quality": quality}
                    for rb, name, quality in targets
                    if rb > rank and name in recipes.get(slot["name"], {})
                ]


def test_path_four_scrp_r_is_optional_for_r6_without_raising_its_own_minimum():
    cards = json.loads((ASSETS / "rebirth-ranks.json").read_text())["4"]
    row = next(slot for slot in cards[43]["droids"] if slot["name"] == "SCRP-R")
    assert row["next_rebirth"] is row["next_use"] is None
    assert row["coverage"] == [{"name": "R6", "rank": 46, "quality": "KYBER_BLUE"}]
    assert {d["name"] for d in cards[45]["droids"]} == {"MO-TRO", "R6", "AMP WALKER"}
    lists = json.loads((ASSETS / "rebirth-quick-lists.json").read_text())["4"]
    scrp = next(r for r in lists["EPIC"] if r["name"] == "SCRP-R")
    assert scrp["last"] == scrp["direct_last"] == 44
    assert scrp["quality"] == "KYBER" and not scrp["earlier"]


def test_fusion_outputs_use_only_their_own_ranks_and_variants_in_the_quick_list(rebirth_reference):
    reference = rebirth_reference
    lists = json.loads((ASSETS / "rebirth-quick-lists.json").read_text())
    outputs = {r["name"] for r in reference["recipes"]}
    for path, rows in reference["cycles"].items():
        records = {r["name"]: r for group in lists[path].values() for r in group}
        for name in outputs:
            matches = [(row["to"], d["variant"]) for row in rows for d in row["requiredDroids"]
                       if d["droidName"] == name]
            if not matches:
                assert name not in records
                continue
            record = records[name]
            assert record["last"] == record["direct_last"] == matches[-1][0]
            assert record["quality"] == max((q for _, q in matches), key=QUALITY_ORDER.__getitem__)


def test_ingredient_only_history_never_implies_a_direct_variant():
    payload = json.loads((ASSETS / "rebirth-quick-lists.json").read_text())
    records = {r["name"]: r for group in payload["5"].values() for r in group}
    heavy = records["B2 HEAVY"]
    assert heavy["direct_last"] == heavy["last"] == 53 and heavy["fusion_last"] == 47
    assert heavy["quality"] == "KYBER_RED"
    assert heavy["earlier"][-1] == {"quality": "DIAMOND", "direct_last": 15, "last": 47, "fusion_last": 47}
    assert heavy["earlier"][-2] == {"quality": "DIAMOND", "direct_last": 15, "last": 15, "fusion_last": None}
    assert records["ARG"]["direct_last"] is None and records["ARG"]["fusion_last"] == 47
    for path, groups in payload.items():
        for group in groups.values():
            for record in group:
                for snapshot in [*record["earlier"], record]:
                    assert max(snapshot["direct_last"] or 0, snapshot["fusion_last"] or 0) == snapshot["last"]
                    if snapshot["direct_last"] is None:
                        assert snapshot["fusion_last"] and not advise(int(path), 0, record["name"]).safe_to_sell


def test_quick_list_history_distinguishes_repeated_targets_and_future_ingredients():
    payload = json.loads((ASSETS / "rebirth-quick-lists.json").read_text())

    def through(cycle, rank):
        selected = {}
        for records in payload[cycle].values():
            for record in records:
                for use in [*record["earlier"], record]:
                    if use["last"] <= rank:
                        selected[record["name"]] = (use["quality"], use["last"], use["fusion_last"])
        return selected

    assert set(through("1", 1)) == {"CB", "DRK-1 PROBE", "PIT"}
    assert through("1", 38)["SNOW MOUSE"] == ("STELLAR", 35, None)
    assert through("1", 40)["SNOW MOUSE"] == ("KYBER", 40, None)
    assert through("6", 38)["KT"] == ("KYBER", 38, None)
    assert through("6", 46)["KT"] == ("KYBER", 46, 46)
    assert "A-LT" not in through("6", 40)
    assert through("6", 41)["A-LT"] == ("BASE", 41, 41)


def test_hosted_path_six_last_use_and_finishes_match_reviewed_reference():
    reference = json.loads((ROOT / "tests/fixtures/path6-v1.35.json").read_text())["requirements"]
    payload = json.loads((ASSETS / "rebirth-quick-lists.json").read_text())
    assert set(payload) == {str(i) for i in range(1, 7)}
    records = {r["name"]: r for group in payload["6"].values() for r in group}
    expected = {}
    for rank, slots in reference.items():
        for slot in slots:
            old = expected.setdefault(slot["droid"], {"last": 0, "quality": "BASE"})
            old["last"] = max(old["last"], int(rank))
            if QUALITY_ORDER[slot["quality"]] > QUALITY_ORDER[old["quality"]]:
                old["quality"] = slot["quality"]
    assert set(records) >= set(expected)
    for name, values in expected.items():
        assert records[name]["last"] >= values["last"], name
        assert QUALITY_ORDER[records[name]["quality"]] >= QUALITY_ORDER[values["quality"]], name


def test_hosted_income_roster_is_complete_and_matches_desktop_rates():
    payload = json.loads((ASSETS / "all-droid-income.json").read_text())
    assert {canonical(row["name"]) for row in payload["droids"]} == set(CATALOG)
    assert payload["totals"]["all"] == len(CATALOG) == 115
    assert sum(row["kind"] == "STANDARD" for row in payload["droids"]) == payload["totals"]["standard"] == 73
    assert sum(row["kind"] == "ICONIC" for row in payload["droids"]) == payload["totals"]["iconic"] == 14
    for row in payload["droids"]:
        if row["kind"] == "ICONIC":
            item = CATALOG[canonical(row["name"])]
            assert (row["role"], row["perk"]) == (item.role, item.perk)
        else:
            for finish, value in row["income_per_second"].items():
                assert value == income_per_second(row["name"], finish), (row["name"], finish)
