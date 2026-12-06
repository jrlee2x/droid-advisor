# Fusion and rebirth update, December 6, 2026

Game reference: **v1.42**. Windows package: **1.5.0**.

The website is live at https://droid-advisor-rebirth-chart.vercel.app/ and its existing `/fusion` and `/droids` pages. Vercel deployment `dpl_3KXaPw5tPYooxf6KU5RFYjuH2rA6` is Ready and carries the existing production alias.

## Changes

- All six paths now cover RB1-50, with 300 overlay/chart cards. RB1-40 names and finishes were compared with the current source and remain unchanged. All 60 new rows were independently compared across Droid Archives and Droid Tycoon Helper, including every finish and Kyber color.
- All 28 named fusion recipes are included, adding 11 outputs from v1.40. The complete shopping list has 38 distinct ingredients and 84 total units, preserving duplicate quantities. Common and Protocol outputs appear in recipes, income tables and charts.
- Blue, Purple and Yellow Kyber requirements require that active color or higher. Scourge does not cover a color requirement. Inventory coverage examines individual copies, so a Scourge entry cannot hide an eligible colored copy. Yellow inventory income and OCR labels are supported.
- Owned fusion droids cover their recipe components at the fusion droid's current variant. Keep guidance and card next-use markers account for that coverage. Ingredients required to make later rebirth fusions receive KEEP FOR FUSION guidance. These ingredient reserves are conservative: the advisor does not infer that an unrecorded required fusion has already been crafted.
- Quick-list final-use ranks include future required fusion recipes. F marks an ingredient reserve; variant colors describe rebirth requirements, including component coverage by an owned fusion. Mixed-input recipe variants and quantities still require checking the machine preview.
- Normal rebirth rewards and separate Super Rebirth rewards extend through RB50. RB50 awards 500 normal Nova, or 904 Nova for a subsequent Super Rebirth. Costs reach 2.1Qi at RB50.
- The income reference includes all 114 catalog entries, including the two Winter Iconics. B1 Mercenary is labeled as a Winter Calendar day-20 reward. R2-D2 and C-3PO percentage references are refreshed. Raw income excludes Hive Mind and regional Protocol effects.
- Existing artwork, fonts, colors and public URLs are retained. All website asset references use a new version key.

## Evidence

- [v1.42 patch notes](https://www.reddit.com/r/StarWarsDroidTycoon/comments/1ycqypp/star_wars_droid_tycoon_patch_notes_v1420/): RB41-50, fusion/Protocol/color requirements and random fusion outputs.
- [Droid Archives droid data](https://droidarchives.co.uk/data/droids.json), [fusion data](https://droidarchives.co.uk/data/fusion.json), [rewards](https://droidarchives.co.uk/data/nova-shop.json), and `data/rebirth-cycles/cycle-{1..6}.json`, fetched December 6.
- [Droid Tycoon Helper](https://droidtycoon.net/): independent comparison of the 60 new rows and all 28 ingredient multisets. Its LOW-MO role differs from Droid Archives; retained the established Worker role, supported by Droid Archives.
- [Droid Archives shared rules](https://droidarchives.co.uk/droid-rules.js): active Kyber color ordering and Scourge's color restriction.

Original responses, source URLs and hashes are saved in `artifacts/update-2026-12-06/source/` and `source-manifest.json`. Relevant rebirth, recipe, reward and fusion-income facts are retained in `tests/fixtures/update-v1.42.json`.

## Validation and delivery

- **1,010 tests pass.** After the final income-label adjustment, all 76 affected income, hosted-data and v1.42 checks pass again. Three JavaScript syntax checks and Python compilation pass.
- A further 515 affected advice/OCR/Scourge/Kyber checks pass after clarifying that Scourge needs a separate eligible colored copy, while lower ordinary tiers need upgrading before a color roll.
- Headless desktop (1440) and phone (390) checks pass locally and on production: all six chart/list download pairs, 300 cards, 114 income rows, search, Protocol filtering, 28 recipe cards and the fusion chart zoom viewer. No page errors, failed resources or page overflow.
- All 46 public HTML/JS/CSS/image/JSON files return HTTP 200 and match local SHA-256 hashes. The live website checks use the existing production alias.
- Generated chart originals, optimized web variants and browser reports are copied into `artifacts/update-2026-12-06/`. Web variants are under 250 KB.
- Windows 1.5.0 was installed locally after Josh explicitly approved installation. Installer and installed runtime health checks exit 0; executable and registry versions are 1.5.0; the installed EXE hash matches the verified package. The restarted process is responsive. Settings and inventory stayed byte-identical during installation, with private backups retained. Public GitHub automatic updates and the website's Windows download continue to point to 1.4.0 until a separate publication.
- Background filesystem, build and isolated headless-browser work only. No live desktop control or live screen capture.

Final installer: 89031607 bytes; SHA-256 `a43eea4068fc5529226f94f7525452746b29b3c2647fea535d27ef5359cc5afc`. Packaged runtime health exit 0, file version 1.5.0; all 300 bundled card hashes match the source cards, the bundled requirement JSON matches, and the archive contains the final Scourge/color advice.

Installation approval: Josh said "yes you can install 1.5.0". Closed only the process verified at the installed DroidAdvisor.exe path, ran the hash-verified installer silently, checked the installed runtime, and restarted Droid Advisor. Verification: `artifacts/update-2026-12-06/installation-verification.json`; private profile backup and installer log: `install-20261206-155943/`. No live screen access or UI automation.
