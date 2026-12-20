"""Build the hosted fusion recipe chart, preview, and JSON data."""

from __future__ import annotations

import json
from collections import Counter
from datetime import date
from decimal import Decimal
from pathlib import Path

from PIL import Image, ImageDraw

from .build_rebirth_chart import CYAN, INK, MUTED, ORANGE, PANEL, fitted_logo, font, starfield
from .build_rebirth_tiles import QUALITY_COLORS, RARITY_COLORS
from .fusion_recipes import (
    FUSION_INCOME_PER_SECOND,
    FUSION_RARITY_ORDER,
    FUSION_RECIPES,
    FUSION_VARIANTS,
    SCOURGE_FUSION_RULE,
    shopping_list,
)
from .rebirth_metadata import rarity_for

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "rebirth-chart-site" / "assets"
WIDTH, HEIGHT = 2800, 3030
MARGIN, TOP = 42, 180
ROW_HEIGHT, GROUP_HEIGHT, GAP = 82, 72, 12
TABLE_RIGHT = WIDTH - MARGIN - 444 - 26
INK_SOFT = "#d6e5f2"
LINE = "#19334d"
ACCENTS = {
    "Inactive": "#bdcde0",
    "Green": QUALITY_COLORS["KYBER_GREEN"],
    "Blue": QUALITY_COLORS["KYBER_BLUE"],
    "Purple": QUALITY_COLORS["KYBER_PURPLE"],
    "Yellow": QUALITY_COLORS["KYBER_YELLOW"],
    "Red": "#ff757f",
}

TITLE = font("ariblk.ttf", 72)
HEAD = font("ariblk.ttf", 31)
NAME = font("ariblk.ttf", 26)
LABEL = font("arialbd.ttf", 22)
META = font("arialbd.ttf", 18)
VALUE = font("arialbd.ttf", 26)
INGREDIENT = font("arialbd.ttf", 24)


def recipe_payload() -> dict[str, object]:
    purchases = shopping_list()
    return {
        "scourge_rule": SCOURGE_FUSION_RULE,
        "income_note": "Raw base income; Scourge excludes Hive Mind; Kyber is inactive.",
        "recipes": [
            {
                "output": recipe["output"],
                "rarity": recipe["rarity"],
                "role": recipe["role"],
                "ingredients": list(recipe["ingredients"]),
                "income_per_second": {
                    variant: income
                    for variant, income in zip(FUSION_VARIANTS, FUSION_INCOME_PER_SECOND[recipe["output"]])
                },
                "income_per_hour": {
                    variant: income * 3_600
                    for variant, income in zip(FUSION_VARIANTS, FUSION_INCOME_PER_SECOND[recipe["output"]])
                },
            }
            for recipe in FUSION_RECIPES
        ],
        "shopping": [
            {"name": name, "quantity": quantity, "rarity": rarity_for(name)}
            for name, quantity in sorted(purchases.items(), key=lambda item: (-item[1], item[0]))
        ],
        "totals": {
            "recipes": len(FUSION_RECIPES),
            "unique_droids": len(purchases),
            "droid_units": sum(purchases.values()),
        },
    }


def _credits(value: Decimal | float) -> str:
    return f"{value:,.2f}".rstrip("0").rstrip(".")


def _portrait(image, data, name, x, y, size):
    """Center the entire supplied portrait, retaining its proportions and transparency."""
    with Image.open(ASSETS / "portraits" / data["portraits"][name]) as source:
        tile = source.convert("RGBA")
    tile.thumbnail((size, size), Image.Resampling.LANCZOS)
    image.paste(tile, (x - tile.width // 2, y - tile.height // 2), tile)


def _columns(data):
    # Each label and value shares its right edge. The same headers repeat for every rarity.
    columns = [
        ("Default", INK_SOFT, 0, 140),
        ("Scourge", QUALITY_COLORS["SCOURGE"], 0, 168),
        *((label, color, data["multipliers"][label], 183) for label, color in ACCENTS.items()),
    ]
    left = MARGIN + 840
    for label, color, multiplier, width in columns:
        yield left, left + width - 15, label, color, multiplier
        left += width


def _recipe_row(image, draw, recipe, data, y, index):
    center = y + ROW_HEIGHT // 2
    draw.rectangle((MARGIN, y, TABLE_RIGHT - 1, y + ROW_HEIGHT - 1),
                   fill=("#0a192b", "#0d2035")[index % 2])
    _portrait(image, data, recipe["output"], MARGIN + 49, center, 70)
    draw.text((MARGIN + 100, center - 12), recipe["output"], font=NAME, fill=INK, anchor="lm")
    draw.text((MARGIN + 101, center + 18), recipe["role"], font=META, fill=MUTED, anchor="lm")

    # Keep the first occurrence order while making duplicate ingredients explicit.
    parts = Counter(recipe["ingredients"])
    x = MARGIN + 342
    for number, (name, count) in enumerate(parts.items()):
        if number:
            draw.text((x, center), " + ", font=INGREDIENT, fill=CYAN, anchor="lm")
            x += draw.textlength(" + ", font=INGREDIENT)
        draw.text((x, center), name, font=INGREDIENT, fill=INK_SOFT, anchor="lm")
        x += draw.textlength(name, font=INGREDIENT)
        if count > 1:
            draw.text((x, center), f" ×{count}", font=INGREDIENT, fill=ORANGE, anchor="lm")
            x += draw.textlength(f" ×{count}", font=INGREDIENT)

    incomes = recipe["income_per_second"]
    base = Decimal(str(incomes["KYBER"]))
    for left, right, label, color, multiplier in _columns(data):
        value = base * Decimal(str(multiplier)) if multiplier else incomes[label.upper()]
        draw.line((left, y, left, y + ROW_HEIGHT - 1), fill=LINE)
        draw.text((right, center), _credits(value), font=VALUE, fill=color, anchor="rm")


def _shopping_list(image, draw, payload, data, bottom):
    left, right = TABLE_RIGHT + 26, WIDTH - MARGIN
    draw.rectangle((left, TOP, right, bottom - 1), fill=PANEL)
    draw.rectangle((left, TOP, right, TOP + GROUP_HEIGHT - 1), fill="#153552")
    draw.text((left + 18, TOP + 36), "SHOPPING LIST", font=HEAD, fill=INK, anchor="lm")
    draw.text((right - 18, TOP + 36), f"×{payload['totals']['droid_units']}", font=HEAD, fill=ORANGE, anchor="rm")
    draw.text((left + 18, TOP + 102), "For one of each fusion", font=LABEL, fill=CYAN, anchor="lm")
    top = TOP + 133
    step = (bottom - top) / len(payload["shopping"])
    for index, item in enumerate(payload["shopping"]):
        y = round(top + index * step)
        center = round(y + step / 2)
        draw.line((left + 16, y, right - 16, y), fill=LINE)
        _portrait(image, data, item["name"], left + 42, center, 54)
        draw.text((left + 84, center), item["name"], font=LABEL, fill=INK_SOFT, anchor="lm")
        draw.text((right - 19, center), f"×{item['quantity']}", font=NAME, fill=ORANGE, anchor="rm")


def _projection_note(data):
    release = date.fromisoformat(data["projected"]["Red"])
    return f"* Red Kyber is projected for {release:%b %d, %Y}."


def render_chart(payload: dict[str, object]) -> Image.Image:
    data = json.loads((ASSETS / "fusion-kyber.json").read_text(encoding="utf-8"))
    image = starfield((WIDTH, HEIGHT), 240826)
    draw = ImageDraw.Draw(image)
    logo = fitted_logo((142, 142))
    image.paste(logo, (MARGIN, 15), logo)
    totals = payload["totals"]
    draw.text((207, 47), "DROID ADVISOR", font=NAME, fill=CYAN, anchor="lm")
    draw.text((204, 106), "FUSION RECIPES", font=TITLE, fill=INK, anchor="lm")
    draw.text((1030, 61), "CREDITS PER SECOND", font=HEAD, fill=INK, anchor="lm")
    draw.text((1030, 111), "Base rates before boosts. Kyber multipliers use inactive income.",
              font=INGREDIENT, fill=INK_SOFT, anchor="lm")
    draw.text((WIDTH - MARGIN, 61), f"{totals['recipes']} RECIPES   /   {totals['unique_droids']} INGREDIENTS",
              font=HEAD, fill=CYAN, anchor="rm")
    draw.text((WIDTH - MARGIN, 111), _projection_note(data), font=INGREDIENT, fill=ACCENTS["Red"], anchor="rm")
    draw.line((MARGIN, 160, WIDTH - MARGIN, 160), fill=ORANGE, width=4)

    y = TOP
    for rarity in FUSION_RARITY_ORDER:
        group = [row for row in payload["recipes"] if row["rarity"] == rarity]
        color = RARITY_COLORS[rarity]
        draw.rectangle((MARGIN, y, TABLE_RIGHT - 1, y + GROUP_HEIGHT - 1), fill="#122f4a")
        draw.rectangle((MARGIN, y, MARGIN + 8, y + GROUP_HEIGHT - 1), fill=color)
        draw.text((MARGIN + 24, y + 35), rarity, font=HEAD, fill=INK, anchor="lm")
        draw.text((MARGIN + 342, y + 35), "INGREDIENTS", font=LABEL, fill=INK_SOFT, anchor="lm")
        for left, right, label, accent, multiplier in _columns(data):
            if label in data["projected"]:
                label += "*"
            draw.text((right, y + 22), label.upper(), font=LABEL, fill=accent, anchor="rm")
            detail = f"Kyber  {multiplier}×" if multiplier else "Raw" if label == "Scourge" else "Base"
            draw.text((right, y + 49), detail, font=META, fill=INK_SOFT, anchor="rm")
            draw.line((left + 1, y + GROUP_HEIGHT - 2, right + 13, y + GROUP_HEIGHT - 2), fill=accent, width=2)
        y += GROUP_HEIGHT
        for index, recipe in enumerate(group):
            _recipe_row(image, draw, recipe, data, y, index)
            y += ROW_HEIGHT
        y += GAP
    bottom = y - GAP
    _shopping_list(image, draw, payload, data, bottom)
    draw.line((MARGIN, bottom + 20, WIDTH - MARGIN, bottom + 20), fill=LINE, width=3)
    draw.text((MARGIN, bottom + 55), "KYBER", font=LABEL, fill=CYAN, anchor="lm")
    draw.text((MARGIN, bottom + 97), "SCOURGE", font=LABEL, fill=QUALITY_COLORS["SCOURGE"], anchor="lm")
    draw.text((MARGIN + 147, bottom + 55),
              "With three Kyber ingredients, average their color ranks and round down. Inactive counts as zero.",
              font=LABEL, fill=INK_SOFT, anchor="lm")
    draw.text((MARGIN + 147, bottom + 97),
              "Put Scourge on the left. Use Stellar, Kyber or Scourge in the other slots. Check the machine preview.",
              font=LABEL, fill=INK_SOFT, anchor="lm")
    draw.text((WIDTH - MARGIN, bottom + 55), "droid-advisor-rebirth-chart.vercel.app/fusion",
              font=LABEL, fill=CYAN, anchor="rm")
    draw.text((WIDTH - MARGIN, bottom + 97), "Droid Tycoon 1.43   /   Dec 20, 2026",
              font=LABEL, fill=MUTED, anchor="rm")
    return image


def _social_preview(payload):
    """Show one readable example rather than squeezing the entire chart into a link card."""
    data = json.loads((ASSETS / "fusion-kyber.json").read_text(encoding="utf-8"))
    image = starfield((1200, 630), 240826)
    draw = ImageDraw.Draw(image)
    recipe = payload["recipes"][0]
    logo = fitted_logo((128, 128))
    image.paste(logo, (42, 26), logo)
    draw.text((190, 49), "DROID ADVISOR", font=NAME, fill=CYAN, anchor="lm")
    draw.text((186, 108), "FUSION RECIPES", font=TITLE, fill=INK, anchor="lm")
    draw.text((1156, 106), f"{len(payload['recipes'])} RECIPES", font=NAME, fill=ORANGE, anchor="rm")
    draw.line((44, 168, 1156, 168), fill=ORANGE, width=3)
    for index, name in enumerate([*recipe["ingredients"], recipe["output"]]):
        x = [149, 434, 719, 1042][index]
        _portrait(image, data, name, x, 316, 222 if index == 3 else 190)
        draw.text((x, 455), name, font=HEAD, fill=CYAN if index == 3 else INK, anchor="mm")
    for x, symbol in ((291, "+"), (577, "+"), (874, "=")):
        draw.text((x, 309), symbol, font=TITLE, fill=ORANGE if symbol == "=" else MUTED, anchor="mm")
    draw.rectangle((0, 506, 1199, 629), fill=PANEL)
    draw.text((44, 548), f"{recipe['output']} KYBER", font=LABEL, fill=CYAN, anchor="lm")
    draw.text((44, 585), "Credits per second", font=META, fill=MUTED, anchor="lm")
    for index, (label, accent) in enumerate(ACCENTS.items()):
        if label in data["projected"]:
            continue
        x = 380 + index * 181
        base = Decimal(str(recipe["income_per_second"]["KYBER"]))
        value = base * Decimal(str(data["multipliers"][label]))
        draw.text((x, 548), label.upper(), font=LABEL, fill=accent, anchor="mm")
        draw.text((x, 586), _credits(value), font=VALUE, fill=INK, anchor="mm")
    return image


def build() -> None:
    ASSETS.mkdir(parents=True, exist_ok=True)
    payload = recipe_payload()
    chart = render_chart(payload)
    (ASSETS / "fusion-recipes.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
    chart.save(ASSETS / "droid-advisor-fusion-chart.png", optimize=True)
    web = chart.copy()
    web.thumbnail((1600, 1760), Image.Resampling.LANCZOS)
    web_path = ASSETS / "droid-advisor-fusion-chart-web.webp"
    for quality in (76, 70, 64, 58, 52, 46):
        web.save(web_path, "WEBP", quality=quality, method=6)
        if web_path.stat().st_size < 250_000:
            break
    _social_preview(payload).save(
        ASSETS / "droid-advisor-fusion-preview.jpg", quality=91, optimize=True, progressive=True,
    )
    print(f"Built fusion chart with {payload['totals']}")
    for path in sorted(ASSETS.glob("*fusion*")):
        print(f"{path.name}: {path.stat().st_size:,} bytes")


if __name__ == "__main__":
    build()
