# Droid Advisor

Droid Advisor is a free, community-built Windows companion for Fortnite Droid Tycoon. It uses local screen capture and offline OCR to display Super Rebirth guidance while the game is running.

## Current status

This project is community software under active development. Version 1.6.0 includes:

- All six [v1.43 paths through RB55](docs/rebirth-55-2026-12-26.md), including four Red Kyber requirements per path. RB51 through RB55 unlock on December 26, 2026 at 3 PM Central.
- Next refers to the next rank that names the droid. Mint notes show optional substitutes and their required variant, separately from any recipe reminders.
- Amber fusion reminders show the output, rank and copies per recipe on your path. Check whether you still need to craft it before you sell or use an ingredient.
- Scourge OCR, Sandcrawler alerts and inventory support. Scourge covers ordinary tiers, but not a Kyber color minimum.
- Scourge collection/fusion reminders after a droid's last rebirth use, plus cautious guidance when its finish is unreadable.
- Income for all nine base variants and the five active Kyber colors, all 28 fusion recipes and the Iconic Scourge Prime.

- Automatic path and rebirth-rank detection from the View Rebirth menu.
- Explicit PATH label recognition for shared requirements and visual validation of slow rebirth OCR.
- A draggable current and next rebirth overlay using consistent screen-safe rank cards.
- Keep or sell guidance for opened droid cards, with visual validation that tolerates slow OCR.
- Periodic card scans when lounge controls miss the legacy color gates, with unchanged identity and button-layout checks.
- Faster repeat card reads using validated panel geometry; the droid name and badge are read anew on every capture.
- Stable advice when optional finish labels are missed, with separate confirmation before inventory updates.
- A 115-droid catalog including Power Droids, WG-22 and Protocol droids.
- Held-blueprint recognition.
- Optional Sandcrawler spawn alerts with configurable minimum variant and rarity, bundled or user-selected WAV sounds, and volume control.
- A `Ctrl+Shift+Z` overlay listing previously required droids with no remaining use in the current path.
- A `Ctrl+Shift+C` reference for the Update 1.32 upgrade-chip costs.
- A redesigned Swag Studios interface with direct links to the Droid Tycoon community and the DepSwag profile.
- An interactive v1.28.0 base inventory map with per-droid records, physical drag-and-drop slots, manual reconciliation, undo, legacy-data migration, and safe owned-card confirmation.

## Diagnostics

The system-tray menu includes **Copy diagnostic report**. The same command is available with `Ctrl+Shift+L`. The report is generated from a bounded in-memory buffer and can be pasted into Discord or a GitHub issue. It includes runtime state, visual-gate results, OCR timing, and trapped exception details. It does not include screenshots and is not uploaded automatically.

For recognition problems, choose **Enable detailed diagnostics (2 minutes)**, reproduce the problem, then choose **Copy diagnostic report** before the two minutes expire. Detailed mode temporarily includes OCR text from the advisor's target regions. The samples are removed from memory when detailed mode expires. No diagnostic file is written to disk.

## Privacy and behavior

Starting with version 0.5.0, Droid Advisor checks published GitHub Releases at startup. It asks before updating, verifies GitHub's SHA-256 asset digest, installs the update silently, and restarts itself. Raw commits, drafts, and prereleases are not installed automatically.

Droid Advisor:

- Captures only a visible Fortnite or Droid Tycoon window.
- Processes screenshots locally in memory.
- Does not save or upload captured game frames.
- Does not inject into the game or read game-process memory.
- Does not send keyboard, mouse, or controller input.
- Does not require an account, API key, or network connection at runtime.

Press `Ctrl+Shift+C` to show or hide the Update 1.32 upgrade-chip cost reference.

Press `Ctrl+Shift+I` to open the Base Inventory map. Inventory stays on the
computer in `%APPDATA%\DroidAdvisor\inventory.json`.

Review the source and tests before running community software. Release installers are currently unsigned, so Windows may show an Unknown publisher warning.

## Development setup

Requirements:

- Windows 10 or Windows 11, 64-bit
- Python 3.12
- PowerShell
- Inno Setup 6 for installer builds

```powershell
powershell -ExecutionPolicy Bypass -File .\droid_advisor\setup.ps1
powershell -ExecutionPolicy Bypass -File .\droid_advisor\download_guide_assets.ps1
powershell -ExecutionPolicy Bypass -File .\droid_advisor\download_rebirth_tiles.ps1
.\droid_advisor\run.cmd
```

Run tests:

```powershell
python -m pytest tests\test_droid_advisor.py -q
```

Build the installer:

```powershell
powershell -ExecutionPolicy Bypass -File .\droid_advisor\build_release.ps1
```

## Guide artwork

Guide artwork is not stored in this source repository. `download_guide_assets.ps1` downloads the original thumbnail charts for visual reference. `download_rebirth_tiles.ps1` retains the credited legacy charts as reference sources, then generates all 330 overlay cards in one consistent, screen-safe Droid Advisor layout from the verified requirement data. See `droid_advisor/assets/ATTRIBUTION.txt`.

Before mirroring or redistributing the guide-derived thumbnails outside release binaries, obtain permission from the guide creator and follow the applicable platform and game-art terms.

## Contributing

Bug reports and focused pull requests are welcome. Please include the Windows version, game resolution, relevant advisor version, and a full-screen screenshot for OCR or layout problems. Never submit private account data or credentials.

## License

Copyright © 2026 Swag Studios.

The source code is licensed under the MIT License. Third-party guide and game artwork is not covered by the MIT License.

## Kyber update (1.3.0)

Adds Kyber recognition, Sandcrawler alerts, inventory forms and income, and all five rebirth paths through RB40. Groundmech titles with a missing final letter are recognized, and owned-panel guidance stays visible while the card is open. [Sources and verification notes](docs/kyber-update-2026-09-27.md).

## Scourge update (1.4.0)

Scourge satisfies any rebirth variant for the same droid. Named recipes need a Scourge ingredient in the left-most slot and Stellar/Kyber/Scourge for the other two. Upgrade Chips cannot produce Scourge. Base income excludes Hive Mind. [Sources and verification](docs/scourge-update-2026-11-01.md).
