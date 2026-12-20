# Fusion chart update, December 20, 2026

The [Droid Advisor fusion page](https://droid-advisor-rebirth-chart.vercel.app/fusion) and [downloadable chart](https://droid-advisor-rebirth-chart.vercel.app/assets/droid-advisor-fusion-chart.png?v=fusion-20261220) were updated on the existing Vercel project. Deployment `dpl_AERZYJo5mS1UQiMetFVoLn66maab` replaces `dpl_3KXaPw5tPYooxf6KU5RFYjuH2rA6`. This is a website and chart change only. The Windows application and its updater are unchanged.

## Sources and scope

All 28 named recipes and 84 ingredient slots agree with the [Droidex fusion guide](https://www.dubtrackr.win/droidex/guides/droid-fusion/), including repeated inputs. The 38 distinct ingredients and 28 outputs have standard portraits from the DEFAULT entries in the project's [Droid Archives catalog](https://droidarchives.co.uk/data/droids.json). Artwork belongs to its respective owners and is outside the source code license. The portraits are stored locally on the website as transparent WebP files. Original PNGs, source URLs and hashes are in `artifacts/fusion-2026-12-20/`.

Income uses unboosted credits. The chart starts at each droid's inactive Kyber amount. Green multiplies that by 3, Blue by 3.25, Purple by 3.6 and Yellow by 4.2. The [RIV-3T profile](https://www.dubtrackr.win/droidex/droids/riv-3t/) is one example. [Droidex's v1.43 update](https://www.dubtrackr.win/droidex/updates/droid-tycoon-v1-43/) reports a 380% bonus for Red starting December 26 at 21:00 UTC. Its 4.8× rate is labeled as projected. Recheck in-game availability and earnings before removing the projection label in the website, generator, tests and data.

The main chart shows exact output income per second or hour. The gain or loss table can compare three inputs of the same Kyber color to the output. No regional effects, Hive Mind, slot boosts or event bonuses are included. The variant comparison download continues to cover the original nine variants.

## Rebuilding and verification

Run `python -m droid_advisor.build_fusion_chart` from the project root to regenerate the chart, compact WebP, social preview and base recipe JSON. Both rendering paths read `rebirth-chart-site/assets/fusion-kyber.json` for multipliers and portrait filenames.

The 99 related tests passed, including portrait coverage, ingredient counts and 264 live color comparisons against the desktop income data. Isolated browser tests passed at 11 local widths from 320 to 1920 pixels and at 390 and 1440 pixels on production. Checks included all 168 Kyber values for each income period, hover, tap, keyboard previews, filtering, shopping list copy, gain or loss views, the existing zoom dialog and the downloaded PNG. Evidence and previous chart files are in `artifacts/fusion-2026-12-20/`.
