# Rebirth paths and fusion ingredients, December 21, 2026

**December 22 correction.** The live chart and the Windows 1.5.2 build now distinguish optional substitutes from required droids. The delivery details below describe the December 21 release.

The [rebirth chart](https://droid-advisor-rebirth-chart.vercel.app/) and Windows 1.5.1 use Path 1 through Path 6. Existing configuration keys, tile folders and public image URLs keep their original names for compatibility. Downloaded filenames use "path".

## Reading the chart

- **Next** shows the next rank on this path that explicitly names the droid. Only those ranks determine its last required use and minimum variant.
- **Optional substitute** shows which component an owned fusion can replace, at which rank and at what minimum variant. On [Path 4 at RB44](https://droid-advisor-rebirth-chart.vercel.app/?path=4&search=RB44), SCRP-R needs plain Kyber. A Blue Kyber or better SCRP-R can fill the R6 slot at [RB46](https://droid-advisor-rebirth-chart.vercel.app/?path=4&search=RB46). If you already have a qualifying R6, there is no reason to keep SCRP-R for that slot.
- **Fusion** shows every later rank on this path that requires a named output made with the droid. An amber **Fusion only** label replaces Sell when the last direct use is over. Open the label to see the recipe, copies per craft and the required output variant. The game preview determines what the actual inputs produce.
- **Sell** appears when no later requirement, ingredient use or substitute opportunity remains on this path. Check collection goals, other paths and optional recipes separately.
- **Max rank** limits list membership, last use and variant calculations. Already listed droids can still show a **Later fusion** beyond that limit. **Fusion ingredients only** filters the current list, including the PNG.

On [Path 5](https://droid-advisor-rebirth-chart.vercel.app/?path=5&search=B2+Heavy), B2 Heavy ends its direct uses at RB15. ARM-CORE at RB47 takes one B2 Heavy and two ARG. The Blue Kyber minimum applies to ARM-CORE. Skip that craft if you already have a suitable output. [Path 5 through RB38](https://droid-advisor-rebirth-chart.vercel.app/?path=5&max=38&ingredients=1#quick-lists) illustrates the warning across a rank limit. Path 2 has no ARM-CORE target. Its RB48 requires Yellow Kyber IG and Blue Kyber or better AX-L, whose recipe takes two IG.

## December 21 delivery

The December 21 Vercel deployment was `dpl_A9Y4shTyPQj7F5vzaJdDnNqoR5Ue`. Rebuild with `python -m droid_advisor.build_rebirth_tiles --replace-all` and `python -m droid_advisor.build_rebirth_chart`. The checked requirements are the project's [v1.42 reference](../tests/fixtures/update-v1.42.json), covering RB1 through RB50. This change does not add speculative later ranks.

Windows 1.5.1 shows amber ingredient options separately from the sell list under Ctrl+Shift+Z. The local installer and SHA-256 file are in `artifacts/paths-2026-12-21/`. The packaged runtime health check returned 0 and all 300 bundled cards match the generated files. No installation or GitHub release was performed. The website's Windows link continues to point at the existing public release.

The same artifact folder contains the 1,028-test log, browser reports, original charts, filtered downloads, mobile and desktop captures, and package verification. The browser checks compare all 900 target slots and 10,920 quick-list rows with the saved reference, including repeated ingredients, overlapping uses and every rank limit.

## December 22 delivery

Vercel deployment `dpl_B93TycLCyJ7qi7apf1WJorNyg8wj` corrects 16 misleading Next badges and 34 quick-list minimums across six paths. The production checks covered 300 cards, 900 target slots, 10,920 quick-list rows and 11 viewport widths. All 1,041 Python tests passed. The Windows 1.5.2 build passed its runtime check and all 300 bundled cards matched the generated files. The installer, checksum, charts and verification reports are in `artifacts/direct-uses-2026-12-22/`. The installer remains local and the public Windows download is unchanged.
