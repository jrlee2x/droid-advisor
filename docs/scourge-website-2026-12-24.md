# Scourgedex on Droid Advisor

The [Scourge checklist](https://droid-advisor-rebirth-chart.vercel.app/scourge) runs on the existing Vercel project. Links are in Rebirth charts, Fusion recipes and Droid income. The shared header shortens the link to Scourge on compact screens.

## Progress

- Have counts a droid already submitted or reserved for its own Scourgedex entry. One regular entry consumes one Scourge copy. An unfinished fusion consumes three eligible copies, one of which must be Scourge on the left. Individual blueprint reservations belong to a specific recipe slot or direct entry.
- The Extras tab shows names marked Have that have no remaining fusion use. Rebirths, base assignments and the reserved turn-in copy still need to be protected.
- The website saves progress in browser storage under `DroidAdvisor.Scourgedex.v2`. Changes propagate to other open tabs on the same origin. Browser profiles and devices stay separate. Use Save backup, then Load backup to transfer a JSON file from the offline checklist or another browser. Importing replaces the local checklist after confirmation. The file stays in the browser.

## Maintenance

The live files are `rebirth-chart-site/scourge.html`, `scourge.css` and `scourge.js`. The page reuses the existing logo, shared chart header and 101 WebP portraits. The inline roster follows [the five book pages](https://droidindex.com/guides/scourgedex). Named recipes matched the existing fusion page on import. Recheck ingredients, order and rarity when updating the roster.

Deployment `dpl_DEdcLa2sWk9h8FCkVRKb8EmRTeXu` follows `dpl_iPfTCAkfsuXNEHN7kTHWVXqpMs8i`. Publish only the static site subfolder. Browser tests are in `artifacts/scourge-index-2026-12-24/` and accept the checklist URL as an argument. Navigation tests, deployment evidence and comparison reports are in `artifacts/scourge-website-2026-12-24/`. The adaptation script there records the one-time migration. Make future edits in the live source files.
