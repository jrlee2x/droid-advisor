"""Generate an independent browser test oracle from the desktop Advisor."""

import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from droid_advisor.cycles import CYCLES
from droid_advisor.engine import rebirth_uses
from droid_advisor.fusion_recipes import FUSION_RECIPES
from droid_advisor.qualities import QUALITY_ORDER


def expected(cycle, eligible, limit):
    result = {}
    for name in sorted(eligible):
        uses = [use for use in rebirth_uses(cycle, name) if use[0] <= limit]
        highest = max(
            (quality for _, quality, reason in uses if reason is None),
            key=QUALITY_ORDER.__getitem__,
            default="BASE",
        )
        last_input = max((rank for rank, _, reason in uses if reason), default=None)
        result[name] = [highest, uses[-1][0], last_input]
    return result


def main():
    recipes = {row["output"]: row["ingredients"] for row in FUSION_RECIPES}
    baseline = json.loads((ROOT / "rebirth-chart-site/assets/rebirth-quick-lists.json").read_text())
    output = {}
    for cycle, requirements in CYCLES.items():
        eligible = set()
        capped = output[str(cycle)] = {}
        for rank, names in enumerate(requirements, 1):
            eligible.update(names)
            for name in names:
                eligible.update(recipes.get(name, ()))
            capped[str(rank)] = expected(cycle, eligible, rank)
        full = {
            record["name"]: [record["quality"], record["last"], record["fusion_last"]]
            for records in baseline[str(cycle)].values() for record in records
        }
        assert full == capped["50"], cycle
        print(cycle, {target: len(capped[target]) for target in ("1", "20", "38", "40", "41", "50")})
    Path(__file__).with_suffix(".json").write_text(json.dumps(output, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
