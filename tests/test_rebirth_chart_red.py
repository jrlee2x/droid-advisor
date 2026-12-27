"""Regression checks for the extended endgame charts and overlay labels."""

from PIL import ImageColor, ImageDraw

from droid_advisor.build_rebirth_chart import QUALITY_SHORT
from droid_advisor.build_rebirth_tiles import COVERAGE_MINT, QUALITY_COLORS, render_card


def test_rb55_card_and_quick_list_distinguish_red_from_yellow_or_better():
    assert QUALITY_SHORT["KYBER_YELLOW"] == "K YELLOW+"
    assert QUALITY_SHORT["KYBER_RED"] == "K RED"
    card = render_card(1, 55)
    for slot, color in enumerate(("KYBER_YELLOW", "KYBER_RED", "KYBER_RED")):
        assert card.getpixel((117, 26 + 37 * slot)) == ImageColor.getrgb(QUALITY_COLORS[color])


def test_path_six_riv_3t_shows_all_three_substitutions_in_its_own_row(monkeypatch):
    draw_text = ImageDraw.ImageDraw.text
    labels = []

    def capture(draw, xy, text, *args, **kwargs):
        if kwargs.get("fill") == COVERAGE_MINT and text.startswith("RB"):
            labels.append((text, xy[1]))
        return draw_text(draw, xy, text, *args, **kwargs)

    monkeypatch.setattr(ImageDraw.ImageDraw, "text", capture)
    render_card(6, 43)
    assert [text for text, _ in labels] == [
        "RB45 · KX · Purple+", "RB46 · RIC · Blue+", "RB54 · IG · Red",
    ]
    first, second, third = (y for _, y in labels)
    assert 9 < first < second < third < 42
    assert min(second - first, third - second) >= 8
