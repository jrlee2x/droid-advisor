from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen, Request
import hashlib, json, time
out = Path(__file__).resolve().parent
site = out.parents[1] / "rebirth-chart-site"
base = "https://droid-advisor-rebirth-chart.vercel.app"
def check(name):
    url = "/" if name == "index.html" else "/" + name.removesuffix(".html")
    if not name.endswith(".html"):
        url += "?v=protocol-20261223"
    body = (site/name).read_bytes()
    for i in range(3):
        try:
            with urlopen(Request(base+url, headers={"User-Agent":"DroidAdvisor-Website-Verification"}),timeout=20) as response:
                got = response.read()
                return {"file":name, "match":got==body, "sha256":hashlib.sha256(got).hexdigest(), "status":response.status}
        except Exception as exc:
            if i == 2:
                return {"file":name, "match":False, "error":str(exc)}
            time.sleep(.5)
with ThreadPoolExecutor(8) as pool:
    report=list(pool.map(check,json.loads((out/"changed-files.json").read_text())))
(out/"production-assets.json").write_text(json.dumps(report,indent=2))
failures=[row for row in report if not row["match"]]
print(len(report),"checked,",len(failures),"failed",failures[:3])
assert not failures
