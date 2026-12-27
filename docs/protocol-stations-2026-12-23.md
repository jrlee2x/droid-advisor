# Protocol stations, December 23, 2026

For the current 14 variants, companion perks and Red Kyber station values, see the [December 27 credit chart](protocol-credits-2026-12-27.md).

The [Rebirth Chart](https://droid-advisor-rebirth-chart.vercel.app/#protocol-stations) and the income page link to one collapsible comparison. Five regular Protocol droids each have 13 variants through Yellow Kyber. C-3PO and Scourge Prime have only Default. Check the catalog for new variants before extending this list.

## Calculations and sources

- [Droid Archives catalog](https://droidarchives.co.uk/data/droids.json) supplies the credit and crafting percentages. Divide the credit bonus by 100 and add 1 for the bay multiplier. Divide the crafting bonus by 100 for the progress added each second.
- The table starts at 1/s. Each [Nova Crafting Speed level](https://droidindex.com/guides/nova-shop) adds 0.1/s. The displayed total includes that speed and one Protocol droid. The matching bay discount applies to build duration. Temporary bonuses, traits, pickaxe hits, companions and fusion are outside this calculation.
- [FOAD v1.41](https://communities.epicgames.com/thread/new-kyber-color-v1-41-0/61mG) and [Droid Archives rules](https://droidarchives.co.uk/droid-rules.js) describe the Iconic credit boost. With Yellow Kyber KL-NK active in a credits slot, the other Iconic credits slots get 225% times 1.2, or +270% (×3.70). The crafting bonus stays at +40/s.
- [Droidex](https://www.dubtrackr.win/droidex/guides/droid-tycoon-protocol-event/) and [Droid Archives](https://droidarchives.co.uk/app.js) list the unlocks. The latter marks RB14 for Production crafting as tentative. Retain the note until confirmed in game.

## Verification

Deployment `dpl_iPfTCAkfsuXNEHN7kTHWVXqpMs8i` changed five files in `rebirth-chart-site/`. All five matched the published files. Browser checks covered 13 widths, all 67 combinations at Nova levels 0, 7 and 12, the Iconic toggle, six unlocks, navigation, invalid inputs and sticky disclosures. Test scripts, source snapshots and previews are in `artifacts/protocol-2026-12-23/`.
