"""Shared display metadata for Droid Tycoon rebirth cards."""

from __future__ import annotations

import re

CREDIT_COSTS = {
    1: "10K", 2: "150K", 3: "975K", 4: "2.95M", 5: "5.35M",
    6: "9.85M", 7: "14.5M", 8: "36M", 9: "89M", 10: "220M",
    11: "550M", 12: "1.36B", 13: "3.4B", 14: "8.45B", 15: "21B",
    16: "52B", 17: "130B", 18: "325B", 19: "810B", 20: "2T",
    21: "3T", 22: "4.5T", 23: "6T", 24: "9T", 25: "13.5T",
    26: "21T", 27: "32T", 28: "45T", 29: "68T", 30: "100T",
    31: "150T", 32: "230T", 33: "345T", 34: "520T", 35: "778T",
    36: "1.2Qa", 37: "2.5Qa", 38: "4.5Qa", 39: "8Qa", 40: "15Qa",
}


# Paid once when reaching the rank, without a Super Rebirth reset.
# Cross-checked 2026-09-30: Reddit 1vtgnoy (RB20-35), Droidex v1.32
# update review (RB36-40), and Droid Archives data/nova-shop.json.
REGULAR_REBIRTH_NOVA = {
    20: 5, 21: 10, 22: 15, 23: 20, 24: 25, 25: 40,
    26: 50, 27: 60, 28: 70, 29: 80, 30: 120,
    31: 140, 32: 160, 33: 180, 34: 200,
    35: 300, 36: 300, 37: 300, 38: 300, 39: 300, 40: 300,
}

# COMPLETED rank: (separate SRB Nova payout, credit multiplier %, XP %).
# Not the ordinary rebirth award and not a cumulative full-run total.
SUPER_REBIRTH_REWARDS = {
    12: (11, 22, 110), 13: (16, 32, 160), 14: (22, 44, 220),
    15: (29, 58, 290), 16: (37, 74, 370), 17: (46, 92, 460),
    18: (56, 112, 560), 19: (67, 134, 670), 20: (79, 158, 790),
    21: (92, 184, 920), 22: (106, 212, 1060), 23: (121, 242, 1210),
    24: (137, 274, 1370), 25: (154, 308, 1540), 26: (172, 344, 1720),
    27: (191, 382, 1910), 28: (211, 422, 2110), 29: (232, 464, 2320),
    30: (254, 508, 2540), 31: (277, 554, 2770), 32: (301, 602, 3010),
    33: (326, 652, 3260), 34: (352, 704, 3520), 35: (379, 758, 3790),
    36: (407, 814, 4070), 37: (436, 872, 4360), 38: (466, 932, 4660),
    39: (497, 994, 4970), 40: (529, 1058, 5290),
}


DROID_RARITIES = {
    "EG-58": "RARE", "EGL": "EPIC", "KT": "EPIC", "MPH": "EPIC",
    "JO9-4MN": "LEGENDARY", "PLNK": "LEGENDARY", "ECG": "MYTHIC",
    "2BB": "RARE", "A-LT": "RARE", "AMP WALKER": "EPIC", "ARG": "RARE",
    "B1 BATTLE": "COMMON", "B1 HEAVY": "EPIC", "B1 SECURITY": "RARE",
    "B2 HEAVY": "EPIC", "B2 SUPER": "EPIC", "B2-RP": "LEGENDARY",
    "BAL-CORE": "RARE", "BB": "EPIC", "BB9": "LEGENDARY",
    "BDX EXPLORER": "RARE", "B-U4D": "RARE", "CB": "COMMON",
    "CYCLENS": "MYTHIC", "CYCLO-GRAV": "LEGENDARY", "DRFT-R": "MYTHIC",
    "DRK-1 PROBE": "COMMON", "GONK": "COMMON", "GROUNDMECH": "EPIC",
    "GUNRUNNER": "EPIC", "HAUL-R": "EPIC", "HOV-R": "RARE",
    "ID10": "COMMON", "IG": "MYTHIC", "IMPERIAL PROBE": "COMMON",
    "KX": "MYTHIC", "LEP": "MYTHIC", "LNG-SHOT": "EPIC", "LO": "EPIC",
    "LOADLIFTER": "MYTHIC", "MECHA-DROID": "LEGENDARY", "MO-TRAK": "MYTHIC",
    "MONO-WLKR": "LEGENDARY", "MOUSE": "COMMON", "NAV-EX": "RARE",
    "OPTI-POD": "EPIC", "OPTI-STRK": "LEGENDARY", "ORB-WALKER": "EPIC",
    "PIT": "COMMON", "PROTO-ROLLER": "LEGENDARY", "R2": "EPIC", "R3": "COMMON",
    "R4": "RARE", "R5": "COMMON", "R6": "EPIC", "R7": "LEGENDARY",
    "R8": "COMMON", "R9": "RARE", "RIC": "MYTHIC", "RIC-1200": "MYTHIC",
    "ROLL-R": "RARE", "SEN-TRI": "EPIC", "SENATE HOVERCAM": "RARE",
    "SNOW MOUSE": "MYTHIC", "STRIKE-ORB": "EPIC", "TRAK-R": "EPIC",
    "TRI-TEK": "MYTHIC", "UTIL-TEC": "EPIC", "VECT-ARM": "RARE",
}


def rarity_for(droid: str) -> str:
    """Return the rarity label while tolerating punctuation variants."""
    normalized = re.sub(r"[^A-Z0-9]", "", droid.upper())
    for name, rarity in DROID_RARITIES.items():
        if re.sub(r"[^A-Z0-9]", "", name) == normalized:
            return rarity
    raise KeyError(f"No rarity is registered for {droid!r}")

# v1.42 requirements, recipes and payouts, checked 2026-12-06.
CREDIT_COSTS.update({41: '25Qa', 42: '42Qa', 43: '70Qa', 44: '115Qa', 45: '190Qa', 46: '310Qa', 47: '500Qa', 48: '800Qa', 49: '1.3Qi', 50: '2.1Qi'})
REGULAR_REBIRTH_NOVA.update({41: 350, 42: 350, 43: 350, 44: 350, 45: 400, 46: 400, 47: 400, 48: 400, 49: 450, 50: 500})
SUPER_REBIRTH_REWARDS.update({41: (562, 1124, 5620), 42: (596, 1192, 5960), 43: (631, 1262, 6310), 44: (667, 1334, 6670), 45: (704, 1408, 7040), 46: (742, 1484, 7420), 47: (781, 1562, 7810), 48: (821, 1642, 8210), 49: (862, 1724, 8620), 50: (904, 1808, 9040)})

# v1.43, December 26. Keep Qi for quintillions as on RB49 and RB50.
CREDIT_COSTS.update({51: "3.5Qi", 52: "5.8Qi", 53: "9.5Qi", 54: "15.5Qi", 55: "26Qi"})
REGULAR_REBIRTH_NOVA.update({51: 500, 52: 500, 53: 550, 54: 550, 55: 600})
SUPER_REBIRTH_REWARDS.update({
    51: (947, 1894, 9470), 52: (991, 1982, 9910), 53: (1036, 2072, 10360),
    54: (1082, 2164, 10820), 55: (1129, 2258, 11290),
})

DROID_RARITIES.update({'2BB': 'RARE',
 'A-LT': 'RARE',
 'AMP WALKER': 'EPIC',
 'ARG': 'RARE',
 'ARM-CORE': 'EPIC',
 'AX-L': 'MYTHIC',
 'AXI-POD': 'MYTHIC',
 'B-U4D': 'RARE',
 'B1 BATTLE': 'COMMON',
 'B1 HEAVY': 'EPIC',
 'B1 SECURITY': 'RARE',
 'B2 HEAVY': 'EPIC',
 'B2 SUPER': 'EPIC',
 'B2-RP': 'LEGENDARY',
 'BAL-CORE': 'RARE',
 'BB': 'EPIC',
 'BB9': 'LEGENDARY',
 'BDX EXPLORER': 'RARE',
 'BI-BIT': 'EPIC',
 'BTL-R': 'RARE',
 'CB': 'COMMON',
 'CYCLENS': 'MYTHIC',
 'CYCLO-GRAV': 'LEGENDARY',
 'DRFT-R': 'MYTHIC',
 'DRK-1 PROBE': 'COMMON',
 'ECG': 'MYTHIC',
 'EG-58': 'RARE',
 'EGL': 'EPIC',
 'FUS-3': 'LEGENDARY',
 'GONK': 'COMMON',
 'GROUNDMECH': 'EPIC',
 'GUNRUNNER': 'EPIC',
 'HAUL-R': 'EPIC',
 'HOV-R': 'RARE',
 'HV-EE': 'LEGENDARY',
 'ID10': 'COMMON',
 'IG': 'MYTHIC',
 'IMPERIAL PROBE': 'COMMON',
 'ION PROBE': 'COMMON',
 'JO9-4MN': 'LEGENDARY',
 'KL-NK': 'MYTHIC',
 'KT': 'EPIC',
 'KX': 'MYTHIC',
 'LEP': 'MYTHIC',
 'LFT-3R': 'COMMON',
 'LNG-SHOT': 'EPIC',
 'LO': 'EPIC',
 'LOADLIFTER': 'MYTHIC',
 'LOM': 'EPIC',
 'LOW-MO': 'MYTHIC',
 'LUG-G': 'MYTHIC',
 'MECHA-DROID': 'LEGENDARY',
 'MO-TRAK': 'MYTHIC',
 'MO-TRO': 'MYTHIC',
 'MONO-WALKER': 'LEGENDARY',
 'MOUSE': 'COMMON',
 'MPH': 'EPIC',
 'N-UL': 'EPIC',
 'NAV-EX': 'RARE',
 'OPT-AR': 'EPIC',
 'OPTI-POD': 'EPIC',
 'OPTI-STRIKE': 'LEGENDARY',
 'ORB-WALKER': 'EPIC',
 'ORB-XL': 'LEGENDARY',
 'PIT': 'COMMON',
 'PLNK': 'LEGENDARY',
 'PROTO-ROLLER': 'LEGENDARY',
 'PZ': 'LEGENDARY',
 'QIK-BIT': 'LEGENDARY',
 'QUAD SENTRY': 'COMMON',
 'R2': 'EPIC',
 'R3': 'COMMON',
 'R4': 'RARE',
 'R5': 'COMMON',
 'R6': 'EPIC',
 'R7': 'LEGENDARY',
 'R8': 'COMMON',
 'R9': 'RARE',
 'RIC': 'MYTHIC',
 'RIC-1200': 'MYTHIC',
 'RIV-3T': 'MYTHIC',
 'RO-TOR': 'LEGENDARY',
 'ROLL-R': 'RARE',
 'SA-5': 'RARE',
 'SCRP-R': 'EPIC',
 'SEN-TRI': 'EPIC',
 'SENATE HOVERCAM': 'RARE',
 'SKM-MR': 'MYTHIC',
 'SNOW MOUSE': 'MYTHIC',
 'SRV-O': 'MYTHIC',
 'STRD-3': 'EPIC',
 'STRIKE-ORB': 'EPIC',
 'TDA': 'MYTHIC',
 'TOR-Q': 'LEGENDARY',
 'TRAK-R': 'EPIC',
 'TRI-TEK': 'MYTHIC',
 'UTIL-TEC': 'EPIC',
 'VECT-ARM': 'RARE',
 'WHL-EX': 'RARE',
 'X-ONK': 'MYTHIC',
 'ZRO-TEC': 'RARE'})
