"""Combine archived rank tables without rewriting the original snapshots."""

import json
from pathlib import Path

import pytest


@pytest.fixture(scope="session")
def rebirth_reference():
    fixtures = Path(__file__).parent / "fixtures"
    base = json.loads((fixtures / "update-v1.42.json").read_text(encoding="utf-8"))
    extension = json.loads((fixtures / "update-v1.43.json").read_text(encoding="utf-8"))
    for path, ranks in base["cycles"].items():
        ranks.extend(extension["cycles"][path])
        assert [r["to"] for r in ranks] == list(range(1, 56))
    base["rewards"].extend(extension["rewards"])
    return base
