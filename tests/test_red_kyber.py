"""Desktop regressions for the red finish introduced with RB51 through RB55."""

from decimal import Decimal
import json

import pytest

from droid_advisor import config
from droid_advisor.app import SPAWN_BY_LABEL
from droid_advisor.droid_catalog import CATALOG, income_per_second
from droid_advisor.engine import advise
from droid_advisor.fusion_recipes import recipe_fusion_variant
from droid_advisor.inventory import InventoryLedger
from droid_advisor.inventory_map import DISPLAY_FINISH, FINISH_BY_LABEL, FINISH_COLORS
from droid_advisor.qualities import ACTIVE_KYBER, variant_label
from droid_advisor.vision import OcrToken, blueprint_details, focused_identity, high_value_spawn


def token(text, y=300, confidence=.99):
    return OcrToken(text, confidence, ((350, y), (540, y), (540, y + 25), (350, y + 25)))


@pytest.mark.parametrize("text", ("Red Kyber", "KYBER RED", "KYBER_RED", "Kyber-Red"))
def test_red_kyber_card_and_sandcrawler_ocr(text):
    card = [token("KX"), token(text, 360), token("MYTHIC", 420)]
    assert focused_identity(card) == ("KX", .99, "KYBER_RED", "MYTHIC")
    spawn = [token(f"{text} Droid (Mythic) spawned at the Sandcrawler")]
    for minimum in ("KYBER", "KYBER_YELLOW", "KYBER_RED"):
        assert high_value_spawn(spawn, 1000, 1000, minimum) == ("KYBER_RED", "MYTHIC")
    assert high_value_spawn(spawn, 1000, 1000, "SCOURGE") is None


def test_conflicting_or_unrelated_words_do_not_create_a_red_entry():
    assert blueprint_details([token("KYBER"), token("RED")])[0] == "KYBER_RED"
    assert blueprint_details([token("REQUIRED KYBER BLUEPRINT")])[0] == "KYBER"
    assert blueprint_details([token("RED KYBER", confidence=.4)])[0] is None
    assert blueprint_details([token("YELLOW KYBER RED")])[0] is None
    assert blueprint_details([token("SCOURGE"), token("RED KYBER")])[0] is None
    for label in ("Required Kyber", "Yellow Kyber", "Kyber"):
        spawn = [token(f"{label} Droid (Mythic) spawned at the Sandcrawler")]
        assert high_value_spawn(spawn, 1000, 1000, "KYBER_RED") is None


def test_all_activated_finishes_are_selectable_and_preserved(tmp_path, monkeypatch):
    config_file = tmp_path / "config.json"
    monkeypatch.setattr(config, "CONFIG_PATH", config_file)
    for finish in ACTIVE_KYBER:
        label = variant_label(finish)
        assert DISPLAY_FINISH[finish] == label
        assert SPAWN_BY_LABEL[label] == FINISH_BY_LABEL[label] == finish
        assert finish in FINISH_COLORS
        config_file.write_text(json.dumps({"spawn_alert_min_variant": finish}))
        assert config.load_config()["spawn_alert_min_variant"] == finish


def test_red_income_is_the_inactive_rate_plus_380_percent():
    for droid in CATALOG.values():
        red = income_per_second(droid.name, "KYBER_RED")
        if droid.kind == "ICONIC":
            assert red is None
            continue
        inactive = income_per_second(droid.name, "KYBER")
        assert Decimal(str(red)) == Decimal(str(inactive)) * Decimal("4.8"), droid.name


def test_path_one_rb55_needs_red_even_with_yellow_and_scourge_copies(tmp_path):
    path = tmp_path / "inventory.json"
    ledger = InventoryLedger(path)
    ledger.add_unit("KX", "KYBER_YELLOW")
    ledger.add_unit("KX", "SCOURGE")
    assert not ledger.assess(1, 54, "KX").covered
    assert "ROLL TO KYBER_RED FOR RB55" in advise(1, 54, "KX", "KYBER_YELLOW").message
    assert "SCOURGE DOES NOT COVER" in advise(1, 54, "KX", "SCOURGE").message
    assert "OR HIGHER" not in advise(1, 54, "KX", "SCOURGE").message
    assert "KEEP: NEEDED AT RB55" in advise(1, 54, "KX", "KYBER_RED").message
    ledger.ensure_seen("KX", "KYBER_RED")
    ledger.ensure_seen("KX", "KYBER_RED")
    restored = InventoryLedger(path)
    assessment = restored.assess(1, 54, "KX")
    assert assessment.covered and assessment.owned_quality == "KYBER_RED"
    assert "SCOURGE" not in assessment.message
    assert restored.get("KX").quantity == 3


def test_red_owned_fusion_covers_red_components_and_stays_kyber_in_recipes(tmp_path):
    ledger = InventoryLedger(tmp_path / "inventory.json")
    ledger.set("RIV-3T", 1, "KYBER_YELLOW")
    assert not ledger.assess(1, 54, "RIC").covered
    ledger.set("RIV-3T", 1, "KYBER_RED")
    assert ledger.assess(1, 54, "RIC").covered
    ledger.add_unit("RIC", "SCOURGE")
    assert ledger.assess(1, 54, "RIC").message == "COVERED BY OWNED FUSION FOR RB55"
    advice = advise(1, 54, "RIV-3T", "KYBER_RED")
    assert "RIC at RB55 · Red Kyber · this copy qualifies" in advice.message
    assert not advice.safe_to_sell
    assert recipe_fusion_variant(("KYBER_RED", "KYBER_RED", "KYBER_YELLOW")) == "KYBER"
    assert recipe_fusion_variant(("SCOURGE", "KYBER_RED", "STELLAR")) == "SCOURGE"
