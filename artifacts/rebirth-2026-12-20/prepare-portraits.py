from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
from subprocess import check_output
import sys
import time

from PIL import Image
import requests

stage = Path(__file__).resolve().parent
root = stage.parents[1]
sys.path.insert(0, str(root))
from droid_advisor.cycles import CYCLES

assets = root / "rebirth-chart-site/assets"
portraits = assets / "portraits"
originals = stage / "original-portraits"
originals.mkdir(exist_ok=True)
fusion = root / "artifacts/fusion-2026-12-20"
catalog_url = "https://droidarchives.co.uk/data/droids.json"
headers = {"User-Agent": "Droid Advisor community reference / portrait check"}
aliases = {"MONO-WLKR": "MONO-WALKER", "OPTI-STRK": "OPTI-STRIKE"}


def read(path):
    return json.loads(path.read_text(encoding="utf8"))


def fetch(url):
    for attempt in range(3):
        try:
            response = requests.get(url, headers=headers, timeout=15)
            response.raise_for_status()
            return response.content
        except requests.RequestException:
            if attempt == 2:
                raise
            time.sleep(attempt + 1)


catalog = {item["name"]: item for item in json.loads(fetch(catalog_url))}
quick = read(assets / "rebirth-quick-lists.json")
names = {name for rows in CYCLES.values() for row in rows for name in row}
assert names == {item["name"] for cycle in quick.values() for group in cycle.values() for item in group}
existing = read(assets / "fusion-kyber.json")["portraits"]
sources = {item["name"]: item for item in read(fusion / "portrait-sources.json")}


def prepare(name):
    source_name = aliases.get(name, name)
    item = catalog[source_name]
    url = "https://droidarchives.co.uk/" + item["portraits"]["DEFAULT"]
    assert url.startswith("https://droidarchives.co.uk/assets/droids/")
    stem = name.lower().replace(" ", "-")
    target = portraits / (stem + ".webp")
    original = originals / (stem + ".png")
    if name in existing:
        assert existing[name] == target.name and sources[name]["source"] == url
        content = (fusion / "original-portraits" / original.name).read_bytes()
        assert sha256(content).hexdigest() == sources[name]["hash"]
    else:
        content = original.read_bytes() if original.exists() else fetch(url)
    with Image.open(BytesIO(content)) as image:
        assert image.format == "PNG"
        image.verify()
    if not original.exists():
        original.write_bytes(content)
    assert content == original.read_bytes()
    if name not in existing and not target.exists():
        result = check_output(["ffmpeg", "-loglevel", "error", "-nostdin", "-i", str(original),
                               "-c:v", "libwebp", "-pix_fmt", "bgra", "-quality", "91",
                               "-compression_level", "5", "-f", "webp", "pipe:1"])
        with Image.open(BytesIO(result)) as converted:
            assert converted.format == "WEBP"
            converted.verify()
        with target.open("xb") as output:
            output.write(result)
    with Image.open(original) as image, Image.open(target) as converted:
        assert image.size == converted.size and min(image.size) >= 198
        assert image.convert("RGBA").getchannel("A").tobytes() == converted.getchannel("A").tobytes()
        assert converted.getchannel("A").getextrema() == (0, 255)
        dimensions = image.size
    return dict(name=name, source_name=source_name, file=original.name, source=url,
                size=len(content), dimensions=dimensions, hash=sha256(content).hexdigest(),
                webp=target.name, webp_size=target.stat().st_size,
                webp_hash=sha256(target.read_bytes()).hexdigest(), reused=name in existing)


with ThreadPoolExecutor(max_workers=6) as pool:
    records = list(pool.map(prepare, sorted(names)))
assert len(records) == len({record["hash"] for record in records}) == len({record["webp"] for record in records})
mapping = {record["name"]: record["webp"] for record in records}
for dest, data in [(stage / "portrait-sources.json", records), (stage / "rebirth-portraits.json", mapping),
                   (assets / "rebirth-portraits.json", mapping)]:
    rendered = json.dumps(data, indent=2) + "\n"
    if dest.exists():
        assert dest.read_text(encoding="utf8") == rendered
    else:
        dest.write_text(rendered, encoding="utf8", newline="\n")
print(len(records), "portraits verified:", sum(record["reused"] for record in records), "reused,",
      sum(record["webp_size"] for record in records if not record["reused"]), "bytes added")
