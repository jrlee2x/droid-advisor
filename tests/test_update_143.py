"""Compare the v1.43 path extension to the archived Droid Archives tables."""

import json
from decimal import Decimal
from pathlib import Path

import pytest

from droid_advisor.cycles import CYCLES, MAX_REBIRTH, active_rebirth
from droid_advisor.engine import advise, detect_cycle
from droid_advisor.qualities import quality_covers, quality_table
from droid_advisor.rebirth_metadata import (
    CREDIT_COSTS,
    REGULAR_REBIRTH_NOVA,
    SUPER_REBIRTH_REWARDS,
)

REFERENCE = json.loads(
    (Path(__file__).parent / "fixtures/update-v1.43.json").read_text(encoding="utf-8")
)
ARCHIVE_NAMES = {"MONO-WALKER": "MONO-WLKR", "OPTI-STRIKE": "OPTI-STRK"}


@pytest.mark.parametrize("path", range(1, 7))
def test_red_kyber_ranks_match_each_archived_slot(path):
    assert len(CYCLES[path]) == MAX_REBIRTH == 55
    rows = REFERENCE["cycles"][str(path)]
    assert [row["to"] for row in rows] == [51, 52, 53, 54, 55]
    for row in rows:
        rank = row["to"]
        assert active_rebirth(path, rank - 1) == (path, rank)
        targets = row["requiredDroids"]
        names = [slot["droidName"] for slot in targets]
        assert detect_cycle(set(names)) == (path, rank)
        assert CYCLES[path][rank - 1] == tuple(ARCHIVE_NAMES.get(n, n) for n in names)
        assert quality_table()[str(path)][str(rank)] == [slot["variant"] for slot in targets]
        for slot in targets:
            advice = advise(path, rank - 1, slot["droidName"])
            assert not advice.safe_to_sell
            assert advice.next_direct == rank
            assert advice.next_required_quality == slot["variant"]
        cost = CREDIT_COSTS[rank]
        assert cost.endswith("Qi")
        assert Decimal(cost[:-2]) * 10**18 == row["creditsCost"]
    assert active_rebirth(path, 55) == (path % 6 + 1, 1)


def test_regular_and_super_rebirth_rewards_are_separate():
    assert [row["rebirth"] for row in REFERENCE["rewards"]] == [51, 52, 53, 54, 55]
    for row in REFERENCE["rewards"]:
        rank = row["rebirth"]
        assert REGULAR_REBIRTH_NOVA[rank] == row["regularNovaCrystals"]
        assert SUPER_REBIRTH_REWARDS[rank] == (
            row["novaCrystals"], row["creditMultPercent"], row["xpMultPercent"]
        )


def test_only_red_covers_red_and_it_also_covers_lower_kyber_colors():
    lower_colors = ("KYBER_GREEN", "KYBER_BLUE", "KYBER_PURPLE", "KYBER_YELLOW")
    for minimum in (*lower_colors, "KYBER_RED"):
        assert quality_covers("KYBER_RED", minimum)
    for owned in (*lower_colors, "KYBER", "SCOURGE"):
        assert not quality_covers(owned, "KYBER_RED")
