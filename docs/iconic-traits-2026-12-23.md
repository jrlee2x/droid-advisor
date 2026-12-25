# Iconic droid traits, December 23, 2026

The [Iconic droids tab](https://droid-advisor-rebirth-chart.vercel.app/#iconic-traits) lists the exclusive Rainbow trait, active slot and effect for each of the 14 Iconics. Each card also has a separate base perk. The [trait guide](https://droid-advisor-rebirth-chart.vercel.app/#trait-guide) covers 11 tiered traits and five general Rainbow-only traits. Its eligibility filter leaves eight tiered and two Rainbow-only traits. Both tabs share a collapsible scanner guide.

## Sources

- [FOAD v1.43](https://communities.epicgames.com/thread/star-wars-droid-tycoon-v1-43-0-the-reputation-system-is-here/efc0) confirms Boss B9 at Reputation 40 and B1 Mercenary’s switch to Kyber Crystals. [FOAD v1.36](https://communities.epicgames.com/thread/patch-notes-v1-36-0/OAFy) confirms the 60-roll guarantee.
- [Droidex traits](https://www.dubtrackr.win/droidex/guides/droid-tycoon-droid-traits/), [Helper traits](https://droidtycoonhelper.com/traits/) and [Helper Iconics](https://droidtycoonhelper.com/iconic-droids/) supply trait names, slots, values, perk descriptions and scan mechanics. They disagree about the odds of a specific exclusive per roll. The guide gives the agreed 25% tier chance, 200 Nova fee and 60-roll guarantee. Whether the Protocol slot activates Scourge Prime’s extra five remains uncertain.
- [Droidex Scourge](https://www.dubtrackr.win/droidex/guides/droid-tycoon-scourge/), [DJ R-3X](https://www.dubtrackr.win/droidex/droids/dj-space-r-3x/) and [B2EMO](https://www.dubtrackr.win/droidex/guides/droid-tycoon-b2emo-winter/) clarify placement, crate rewards and scrap repairs.
- [Droid Archives](https://droidarchives.co.uk/data/droids.json) supplied the Iconic roster, roles, percentage rates and original portraits. Artwork belongs to its respective owners. The 14 WebP files are local encodings of the original images. Source URLs and SHA-256 hashes accompany the originals in `artifacts/traits-2026-12-23/`.

## Maintenance

Edit `rebirth-chart-site/assets/droid-traits.json` for trait changes. Keep the shared income roster in `droid_advisor/droid_income.py` aligned and rebuild the income chart with `python -m droid_advisor.build_all_droids_chart` when the roster changes. The website caches its assets, so update the version keys with any data changes. The deployed chart includes all 115 droids, with the same 909 standard and fusion income values.

Production deployment `dpl_4Tur79pxzBesutXDv9BdCSHjzUMv` serves the existing Vercel alias. The Python test suite passed 1,050 tests. Browser checks, screenshots, download verification and source images live in `artifacts/traits-2026-12-23/`. The Windows installer remains unchanged.
