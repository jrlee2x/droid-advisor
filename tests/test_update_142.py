"""Independent saved-source checks for v1.42 and safe rebirth guidance."""
import json
from collections import Counter
from pathlib import Path

import pytest

from droid_advisor.cycles import CYCLES, active_rebirth
from droid_advisor.droid_catalog import income_per_second
from droid_advisor.engine import advise, canonical
from droid_advisor.fusion_recipes import FUSION_RECIPES
from droid_advisor.inventory import InventoryLedger
from droid_advisor.qualities import ACTIVE_KYBER, quality_covers, quality_table
from droid_advisor.rebirth_metadata import REGULAR_REBIRTH_NOVA, SUPER_REBIRTH_REWARDS
from droid_advisor.vision import OcrToken, blueprint_details

REFERENCE = json.loads((Path(__file__).parent / 'fixtures/update-v1.42.json').read_text())


@pytest.mark.parametrize('cycle', range(1, 7))
def test_every_rebirth_slot_matches_saved_reference(cycle):
    assert len(REFERENCE["cycles"][str(cycle)]) == 50
    for row in REFERENCE['cycles'][str(cycle)]:
        rank = row['to']
        expected = sorted((canonical(d['droidName']), d['variant'].replace('DEFAULT', 'BASE')) for d in row['requiredDroids'])
        actual = sorted((canonical(name), finish) for name, finish in zip(CYCLES[cycle][rank-1], quality_table()[str(cycle)][str(rank)]))
        assert actual == expected
    assert active_rebirth(cycle, 40) == (cycle, 41)
    assert active_rebirth(cycle, 49) == (cycle, 50)
    assert active_rebirth(cycle, 50) == (cycle, 51)


def test_all_recipes_preserve_ingredient_multiplicity():
    actual = {r['output']: Counter(r['ingredients']) for r in FUSION_RECIPES}
    expected = {r['name']: Counter(r['inputs']) for r in REFERENCE['recipes']}
    assert actual == expected
    assert len(actual) == 28


@pytest.mark.parametrize('name', REFERENCE['fusion_income'])
def test_fusion_income_matches_saved_source(name):
    for finish, value in REFERENCE['fusion_income'][name].items():
        assert income_per_second(name, finish) == pytest.approx(value)


@pytest.mark.parametrize('required', ACTIVE_KYBER)
@pytest.mark.parametrize('owned', ('BASE', 'STELLAR', 'KYBER', 'SCOURGE') + ACTIVE_KYBER)
def test_kyber_colors_only_accept_same_or_higher_active_color(owned, required):
    expected = owned in ACTIVE_KYBER and ACTIVE_KYBER.index(owned) >= ACTIVE_KYBER.index(required)
    assert quality_covers(owned, required) == expected


def test_scourge_is_not_reported_as_covering_rb43_blue_requirement(tmp_path):
    ledger = InventoryLedger(tmp_path / 'inventory.json')
    ledger.set('ECG', 1, 'SCOURGE')
    assert not ledger.assess(1, 42, 'ECG').covered
    assert 'SCOURGE DOES NOT COVER KYBER COLOURS' in advise(1, 42, 'ECG', 'SCOURGE').message
    assert 'UPGRADE TO KYBER, THEN ROLL' in advise(1, 42, 'ECG', 'STELLAR').message
    assert 'ROLL TO KYBER_BLUE' in advise(1, 42, 'ECG', 'KYBER_GREEN').message
    ledger.set('ECG', 1, 'KYBER_PURPLE')
    assert ledger.assess(1, 42, 'ECG').covered
    ledger.add_unit('ECG', 'SCOURGE')
    assert ledger.assess(1, 42, 'ECG').covered  # Aggregate preference must not hide the colored copy.


def test_owned_fusion_covers_its_components_with_color_checks(tmp_path):
    ledger = InventoryLedger(tmp_path / 'inventory.json')
    ledger.set('X-ONK', 1, 'KYBER_YELLOW')
    assert ledger.assess(3, 48, 'KX').covered
    ledger.set('X-ONK', 1, 'SCOURGE')
    assert not ledger.assess(3, 48, 'KX').covered
    result = advise(3, 48, 'X-ONK')
    assert result.next_needed is None and result.next_direct is None
    assert result.coverage_only and not result.safe_to_sell
    assert "Optional substitute for KX at RB50" in result.message


def test_groundmech_is_reserved_for_required_scrp_r():
    result = advise(4, 38, 'GROUNDMECH')
    assert not result.safe_to_sell
    assert result.next_needed == 44
    assert result.fusion_for == 'SCRP-R'
    assert 'KEEP FOR FUSION' in result.message


def test_yellow_label_and_new_rewards():
    token = OcrToken('KYBER YELLOW', .99, ((0, 0), (200, 0), (200, 20), (0, 20)))
    assert blueprint_details([token])[0] == 'KYBER_YELLOW'
    for row in REFERENCE['rewards']:
        rank = row['rebirth']
        assert REGULAR_REBIRTH_NOVA.get(rank, 0) == row['regularNovaCrystals']
        assert SUPER_REBIRTH_REWARDS[rank] == (row['novaCrystals'], row['creditMultPercent'], row['xpMultPercent'])
