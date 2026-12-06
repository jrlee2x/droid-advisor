"""Fusion recipes supplied for Droid Tycoon's new fusion droids."""

from __future__ import annotations

from collections import Counter


FUSION_RECIPES = ({'ingredients': ('KX', 'IG', 'RIC'), 'output': 'RIV-3T', 'rarity': 'MYTHIC', 'role': 'WORKER'},
 {'ingredients': ('LOADLIFTER', 'ID10', 'R5'), 'output': 'LUG-G', 'rarity': 'MYTHIC', 'role': 'WORKER'},
 {'ingredients': ('KX', 'KX', 'GONK'), 'output': 'X-ONK', 'rarity': 'MYTHIC', 'role': 'BATTLE'},
 {'ingredients': ('RIC-1200', 'B1 HEAVY', 'B1 HEAVY'),
  'output': 'SRV-O',
  'rarity': 'MYTHIC',
  'role': 'BATTLE'},
 {'ingredients': ('RIC', 'BDX EXPLORER', 'R7'), 'output': 'AXI-POD', 'rarity': 'MYTHIC', 'role': 'ASTRO'},
 {'ingredients': ('A-LT', 'A-LT', 'LOADLIFTER'), 'output': 'LOW-MO', 'rarity': 'MYTHIC', 'role': 'WORKER'},
 {'ingredients': ('BB9', 'PIT', 'B1 BATTLE'), 'output': 'RO-TOR', 'rarity': 'LEGENDARY', 'role': 'WORKER'},
 {'ingredients': ('R7', 'B-U4D', 'B-U4D'), 'output': 'FUS-3', 'rarity': 'LEGENDARY', 'role': 'WORKER'},
 {'ingredients': ('CB', 'GUNRUNNER', 'B2-RP'), 'output': 'ORB-XL', 'rarity': 'LEGENDARY', 'role': 'BATTLE'},
 {'ingredients': ('GROUNDMECH', 'GROUNDMECH', 'BB9'),
  'output': 'QIK-BIT',
  'rarity': 'LEGENDARY',
  'role': 'ASTRO'},
 {'ingredients': ('B1 HEAVY', 'GUNRUNNER', 'BB'), 'output': 'N-UL', 'rarity': 'EPIC', 'role': 'WORKER'},
 {'ingredients': ('GONK', 'GROUNDMECH', 'R6'), 'output': 'SCRP-R', 'rarity': 'EPIC', 'role': 'ASTRO'},
 {'ingredients': ('ARG', 'ARG', 'B2 HEAVY'), 'output': 'ARM-CORE', 'rarity': 'EPIC', 'role': 'BATTLE'},
 {'ingredients': ('R2', 'R2', 'B2 SUPER'), 'output': 'OPT-AR', 'rarity': 'EPIC', 'role': 'BATTLE'},
 {'ingredients': ('ARG', 'MOUSE', 'MOUSE'), 'output': 'WHL-EX', 'rarity': 'RARE', 'role': 'WORKER'},
 {'ingredients': ('R9', 'BDX EXPLORER', 'B1 BATTLE'), 'output': 'BTL-R', 'rarity': 'RARE', 'role': 'BATTLE'},
 {'ingredients': ('ID10', 'ID10', '2BB'), 'output': 'ZRO-TEC', 'rarity': 'RARE', 'role': 'ASTRO'},
 {'ingredients': ('IG', 'IG', 'MPH'), 'output': 'AX-L', 'rarity': 'MYTHIC', 'role': 'BATTLE'},
 {'ingredients': ('EGL', 'R9', 'R9'), 'output': 'BI-BIT', 'rarity': 'EPIC', 'role': 'ASTRO'},
 {'ingredients': ('JO9-4MN', 'BB9', 'BB9'), 'output': 'HV-EE', 'rarity': 'LEGENDARY', 'role': 'ASTRO'},
 {'ingredients': ('ECG', 'A-LT', 'A-LT'), 'output': 'MO-TRO', 'rarity': 'MYTHIC', 'role': 'ASTRO'},
 {'ingredients': ('RIC', 'PZ', 'PZ'), 'output': 'KL-NK', 'rarity': 'MYTHIC', 'role': 'PROTOCOL'},
 {'ingredients': ('SNOW MOUSE', 'A-LT', 'A-LT'), 'output': 'SKM-MR', 'rarity': 'MYTHIC', 'role': 'ASTRO'},
 {'ingredients': ('B2-RP', 'KT', 'KT'), 'output': 'TOR-Q', 'rarity': 'LEGENDARY', 'role': 'BATTLE'},
 {'ingredients': ('MPH', 'SENATE HOVERCAM', 'SENATE HOVERCAM'),
  'output': 'STRD-3',
  'rarity': 'EPIC',
  'role': 'WORKER'},
 {'ingredients': ('GONK', 'IMPERIAL PROBE', 'IMPERIAL PROBE'),
  'output': 'LFT-3R',
  'rarity': 'COMMON',
  'role': 'BATTLE'},
 {'ingredients': ('MOUSE', 'MOUSE', 'ID10'), 'output': 'ION PROBE', 'rarity': 'COMMON', 'role': 'WORKER'},
 {'ingredients': ('R5', 'R5', 'ID10'), 'output': 'QUAD SENTRY', 'rarity': 'COMMON', 'role': 'ASTRO'})

FUSION_RARITY_ORDER = ("MYTHIC", "LEGENDARY", "EPIC", "RARE", "COMMON")
FUSION_ROLE_ORDER = ("WORKER", "BATTLE", "ASTRO", "PROTOCOL")
FUSION_VARIANTS = ('DEFAULT', 'GOLD', 'DIAMOND', 'RAINBOW', 'BESKAR', 'GALACTIC', 'STELLAR', 'KYBER', 'SCOURGE')

SCOURGE_FUSION_RULE = (
    "For a named recipe, place one Scourge ingredient in the LEFT-MOST slot. "
    "The other two must be Stellar, Kyber or Scourge. Check the machine preview. "
    "Lower inputs reduce the output; three Kybers do not create Scourge."
)


def recipe_fusion_variant(finishes: tuple[str, str, str]) -> str | None:
    """Variant for an already matched named recipe, in machine slot order.

    This does not predict random fusions or Kyber activation colours.
    """
    if len(finishes) != 3:
        return None
    normalized = tuple(
        "DEFAULT" if value.upper() in {"BASE", "BASIC"} else
        "KYBER" if value.upper() in {"KYBER_GREEN", "KYBER_BLUE", "KYBER_PURPLE", "KYBER_YELLOW"} else value.upper()
        for value in finishes
    )
    if any(value not in FUSION_VARIANTS for value in normalized):
        return None
    if normalized[0] == "SCOURGE" and all(value in {"STELLAR", "KYBER", "SCOURGE"} for value in normalized):
        return "SCOURGE"
    return min(normalized, key=FUSION_VARIANTS.index)

# Base credits per second before slot, Droidex, rebirth, event, or other multipliers.
# Cross-checked against the public community reference sheet and Droid Tycoon Tracker
# after the v1.27 fusion update. Rates refreshed from Droid Archives 2026-11-01;
# Scourge is raw income before Hive Mind.
FUSION_INCOME_PER_SECOND = {'ARM-CORE': (1035.0, 2070.0, 4140.0, 8280.0, 35190.0, 53820.0, 82800.0, 91080.0, 74520),
 'AX-L': (12000.0, 24000.0, 48000.0, 96000.0, 192000.0, 528000.0, 1500000.0, 1650000.0, 1344000.0),
 'AXI-POD': (12000.0, 24000.0, 48000.0, 96000.0, 192000.0, 528000.0, 1500000.0, 1650000.0, 1344000),
 'BI-BIT': (960.0, 1920.0, 3840.0, 7680.0, 32640.0, 49920.0, 76800.0, 84480.0, 69120.0),
 'BTL-R': (72.0, 144.0, 288.0, 576.0, 864.0, 1728.0, 2304.0, 2534.4, 2073.6),
 'FUS-3': (2400.0, 4800.0, 9600.0, 19200.0, 57600.0, 144000.0, 360000.0, 396000.0, 324000),
 'HV-EE': (2250.0, 4500.0, 9000.0, 18000.0, 54000.0, 135000.0, 337500.0, 371250.0, 303750.0),
 'ION PROBE': (16.0, 32.0, 64.0, 128.0, 192.0, 384.0, 512.0, 563.2, 460.8),
 'KL-NK': (7000.0, 14000.0, 28000.0, 56000.0, 112000.0, 308000.0, 875000.0, 962500.0, 784000.0),
 'LFT-3R': (18.0, 36.0, 72.0, 144.0, 216.0, 432.0, 576.0, 633.6, 518.4),
 'LOW-MO': (11700.0, 23400.0, 46800.0, 93600.0, 187200.0, 514800.0, 1462500.0, 1608750.0, 1310400),
 'LUG-G': (11400.0, 22800.0, 45600.0, 91200.0, 182400.0, 501600.0, 1425000.0, 1567500.0, 1276800),
 'MO-TRO': (11700.0, 23400.0, 46800.0, 93600.0, 187200.0, 514800.0, 1462500.0, 1608750.0, 1310400.0),
 'N-UL': (1080.0, 2160.0, 4320.0, 8640.0, 36720.0, 56160.0, 86400.0, 95040.0, 77760),
 'OPT-AR': (1080.0, 2160.0, 4320.0, 8640.0, 36720.0, 56160.0, 86400.0, 95040.0, 77760),
 'ORB-XL': (2400.0, 4800.0, 9600.0, 19200.0, 57600.0, 144000.0, 360000.0, 396000.0, 324000),
 'QIK-BIT': (2400.0, 4800.0, 9600.0, 19200.0, 57600.0, 144000.0, 360000.0, 396000.0, 324000),
 'QUAD SENTRY': (17.0, 34.0, 68.0, 136.0, 204.0, 408.0, 544.0, 598.4, 489.6),
 'RIV-3T': (12600.0, 25200.0, 50400.0, 100800.0, 201600.0, 554400.0, 1575000.0, 1732500.0, 1411200),
 'RO-TOR': (2250.0, 4500.0, 9000.0, 18000.0, 54000.0, 135000.0, 337500.0, 371250.0, 303750),
 'SCRP-R': (1080.0, 2160.0, 4320.0, 8640.0, 36720.0, 56160.0, 86400.0, 95040.0, 77760),
 'SKM-MR': (11100.0, 22200.0, 44400.0, 88800.0, 177600.0, 488400.0, 1387500.0, 1526250.0, 1243200.0),
 'SRV-O': (11400.0, 22800.0, 45600.0, 91200.0, 182400.0, 501600.0, 1425000.0, 1567500.0, 1276800),
 'STRD-3': (1000.0, 2000.0, 4000.0, 8000.0, 34000.0, 52000.0, 80000.0, 88000.0, 72000.0),
 'TOR-Q': (2160.0, 4320.0, 8640.0, 17280.0, 51840.0, 129600.0, 324000.0, 356400.0, 291600.0),
 'WHL-EX': (72.0, 144.0, 288.0, 576.0, 864.0, 1728.0, 2304.0, 2534.4, 2073.6),
 'X-ONK': (12000.0, 24000.0, 48000.0, 96000.0, 192000.0, 528000.0, 1500000.0, 1650000.0, 1344000),
 'ZRO-TEC': (72.0, 144.0, 288.0, 576.0, 864.0, 1728.0, 2304.0, 2534.4, 2073.6)}


def shopping_list(outputs: set[str] | None = None) -> Counter[str]:
    """Return ingredient counts for all recipes or the requested output set."""
    selected = outputs if outputs is not None else {recipe["output"] for recipe in FUSION_RECIPES}
    ingredients: Counter[str] = Counter()
    for recipe in FUSION_RECIPES:
        if recipe["output"] in selected:
            ingredients.update(recipe["ingredients"])
    return ingredients
