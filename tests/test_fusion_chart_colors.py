"""Check the website, the shared recipe export, and the live Kyber income source together."""
from collections import Counter
from decimal import Decimal
import json
from pathlib import Path
import re

from PIL import Image

from droid_advisor.build_fusion_chart import recipe_payload
from droid_advisor.kyber import KYBER_INCOME

ASSETS = Path(__file__).resolve().parents[1] / "rebirth-chart-site" / "assets"


def read(filename):
    return json.loads((ASSETS / filename).read_text(encoding="utf-8"))


def key(name):
    return re.sub("[^A-Z0-9]", "", name.upper())


def test_chart_credits_and_projection():
    data = read("fusion-kyber.json")
    rates = data["multipliers"]
    assert list(rates) == ["Inactive", "Green", "Blue", "Purple", "Yellow", "Red"]
    assert rates["Inactive"] == 1 and rates["Red"] == 4.8
    assert data["projected"] == {"Red": "2026-12-26"}
    recipes = read("fusion-recipes.json")
    assert recipes == recipe_payload()
    comparisons = {r["output"]: r for r in read("fusion-profitability.json")["comparisons"]}
    assert len(recipes["recipes"]) == len(comparisons) == 28
    for name in data["portraits"]:
        recorded = KYBER_INCOME[key(name)]
        for color in ("Green", "Blue", "Purple", "Yellow"):
            expected = Decimal(str(recorded["KYBER"])) * Decimal(str(rates[color]))
            assert expected == Decimal(str(recorded["KYBER_" + color.upper()])), (name, color)
    for recipe in recipes["recipes"]:
        name = recipe["output"]
        result = comparisons[name]["variants"]["KYBER"]
        output = KYBER_INCOME[key(name)]["KYBER"]
        inputs = sum(KYBER_INCOME[key(item)]["KYBER"] for item in recipe["ingredients"])
        assert output == recipe["income_per_second"]["KYBER"] == result["output_income_per_second"]
        assert round(inputs, 2) == round(result["input_income_per_second"], 2)
        assert round(output - inputs, 2) == round(result["net_income_per_second"], 2)


def test_portrait_and_download_coverage():
    data = read("fusion-kyber.json")
    recipes = read("fusion-recipes.json")
    needed = Counter(item for r in recipes["recipes"] for item in r["ingredients"])
    assert len(needed) == 38 and sum(needed.values()) == 84
    assert needed == {item["name"]: item["quantity"] for item in recipes["shopping"]}
    names = set(needed) | {r["output"] for r in recipes["recipes"]}
    assert names == set(data["portraits"])
    assert len(set(data["portraits"].values())) == 66
    for name, filename in data["portraits"].items():
        assert filename == name.lower().replace(" ", "-") + ".webp"
        with Image.open(ASSETS / "portraits" / filename) as picture:
            assert min(picture.size) >= 198
            picture.verify()
    with Image.open(ASSETS / "droid-advisor-fusion-chart.png") as download:
        assert download.size == (2800, 3030)
        download.verify()
    assert (ASSETS / "droid-advisor-fusion-chart-web.webp").stat().st_size < 250_000
    with Image.open(ASSETS / "droid-advisor-fusion-preview.jpg") as preview:
        assert preview.size == (1200, 630)
        preview.verify()
