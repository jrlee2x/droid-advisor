# Droid Advisor

An offline, passive Windows companion for **Droid Tycoon**. It watches the game window, reads an open droid panel, and overlays a sell/keep recommendation based on the selected rebirth path and completed rebirth level. It never clicks or sends input to the game.

## Install

From PowerShell in the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File .\droid_advisor\setup.ps1
```

The first setup downloads the offline OCR model dependencies into `droid_advisor/.venv`.

## Run

Double-click `droid_advisor\run.cmd`, or run:

```powershell
.\droid_advisor\run.cmd
```

Choose Path 1 through Path 6 and enter the number of rebirths already completed. For example, completed `22` means you are working on RB23. The settings persist in `%APPDATA%\DroidAdvisor\config.json`. Only a verified View Rebirth match can update progress automatically.

When a droid panel is open, the advisor checks the remaining ranks on your path. Press **Ctrl+Shift+Z** to see separate lists for fusion ingredients, optional substitutes and droids with no remaining use.

- **Keep** appears in red when a later rank can use the droid directly. The banner also lists any future recipes that use it.
- **Keep for fusion if needed** appears in amber when only recipes remain. On Path 5, B2 Heavy has its final direct use at RB15. One B2 Heavy and two ARG can make ARM-CORE for RB47. If you already have the required ARM-CORE, you can skip that craft. Quantities are per recipe. Check the machine preview for the output variant and color.
- **Optional substitute** appears in mint when a fusion could fill a later slot for one of its ingredients. On Path 4, SCRP-R is a target at RB44. A Blue Kyber or higher SCRP-R can stand in for R6 at RB46. If R6 already qualifies, you can skip the substitution.
- **Safe to sell** appears in green when the advisor sees a known, non-Scourge variant and finds no later use on this path. Check other plans before selling.

When a held blueprint pickup screen displays `TOSS BLUEPRINT ON CRAFTING STATION`, the app separately reads the blueprint droid and any legible finish/rarity label. It shows the same future-rebirth decision only while that pickup screen is visible; ordinary world droid labels cannot trigger it.

Press **Ctrl+Shift+D** to pause or resume. Tray controls also expose pause, settings, and exit.

Press **Ctrl+Shift+C** to show or hide the Update 1.37 upgrade-chip cost reference.

Press **Ctrl+Shift+I**, choose **Open base inventory** from the tray, or use the
button in Settings to open the interactive Base Inventory map. Add droids to the
unassigned dock, then drag them onto the physical v1.28.0 base positions:

- Eight worker stations around the circular floor, three worker-row stations,
  and the separate Upgrade Chip Station slot.
- Nine astromech positions around the Shipyard.
- Five first-floor and six second-floor Battle Shipping positions in a cross.
- Thirteen Lounge positions, three Fusion platforms, and two Companion slots.

Each physical droid is stored separately, including finish, rarity, type,
income per second, location, source, and confidence. Dropping onto an occupied
position swaps the droids. Manual add, edit, unassign, remove, and undo controls
support initial setup and correction after a missed game event. Opening a
recognized owned-droid card safely confirms at least one matching droid, but
does not invent duplicate quantities when the same card is seen repeatedly.

Press **Ctrl+Shift+Home** or choose **Reset overlay positions** from the tray menu to move every overlay back onto the primary display. The advisor also detects monitor connection changes and automatically recovers a saved overlay when its monitor is disconnected.

The draggable top-right **Rebirth Targets** overlay shows the current and following rebirth, including required droids, finish, rarity, credit cost, crystals, credit multiplier, and XP multiplier when provided by the guide. Press **Ctrl+Shift+R** or use the tray menu to show or hide it. Its screen position and visibility persist. At RB55, the second row previews RB1 of the next path. Inventory tracks inactive, green, blue, purple, yellow and red Kyber separately for income. Only Red covers a Red requirement. Red also meets all lower Kyber color minimums. Check the in-game requirement checkmarks before using an inactive Kyber droid.

The optional **Sandcrawler alerts + sound** setting watches the left-side spawn notification only. Choose a minimum variant from Default through Scourge and a minimum rarity from Common through Mythic. A notification must meet or exceed both selected minimums before the large visual alert and non-blocking sound appear. Choose Droid Chime, Scanner Ping, Urgent Pulse, the Windows tone, or a custom WAV in Settings and use Preview to hear it. Custom WAV files must be 16-bit mono or stereo PCM, no larger than 10 MB, and no longer than 30 seconds. Droid Advisor copies the chosen file into its AppData folder so it remains available if the original moves and through application updates. The saved 0-100% slider controls bundled and custom sounds; Windows Tone follows the Windows system volume. Identical text is deduplicated until the original notification disappears.

## Automatic path detection

When the View Rebirth menu is visible, the watcher reads its target rank, PATH label and three required droid names. All must agree with one of the six paths before progress changes. A readable PATH label resolves shared triples. When that label is unavailable, the three-droid match must be globally unique and agree with the target rank. Slow OCR remains valid only while the exact menu lettering is still visible in fresh captures. Path 6 uses the revised v1.35 requirements from October 17, 2026.

OCR accuracy depends on resolution, UI scale, motion blur, and contrast. Keep the target menu unobstructed for a moment. The first iteration uses general screen regions based on the supplied 1920×1277 screenshot; calibration controls can be added after testing against live captures.

## Privacy and safety

- OCR runs locally; screenshots are not uploaded or retained.
- Base inventory is stored locally in `%APPDATA%\DroidAdvisor\inventory.json`.
- The app only captures a visible game window whose title contains `Fortnite` or `Droid Tycoon`.
- It provides advice only and never performs a sale or sends game input.

## Installable release

Build the Windows installer with:

```powershell
powershell -ExecutionPolicy Bypass -File .\droid_advisor\build_release.ps1
```

The output is `dist-installer\DroidAdvisor-Setup-<version>.exe` with a neighboring SHA-256 checksum file. The installer is per-user, supports uninstall from Windows Settings, and uses a stable application ID so a newer release upgrades the existing installation. User settings remain in `%APPDATA%\DroidAdvisor` across upgrades.

The build intentionally uses PyInstaller's inspectable `onedir` layout internally, disables UPX, and wraps it in a conventional Inno Setup installer. The release is currently unsigned, so Windows may display **Unknown publisher** and reputation-based SmartScreen or antivirus warnings remain possible. A reputable Authenticode code-signing certificate is required to materially improve publisher trust; `sign_release.ps1` signs and timestamps a release once such a certificate is installed.

For updates, distribute a newer installer and run it normally over the existing version. Do not ask users to replace individual files inside the installation directory. The built-in updater consumes only a matching versioned installer from the repository's published GitHub Releases, requires GitHub's SHA-256 asset digest, verifies it after download and immediately before launch, and asks the user before installation. Authenticode signing remains necessary to give the installer a publisher identity outside the GitHub trust boundary.

Copyright © 2026 Swag Studios.

Scourge is supported in recognition, alerts and inventory. It covers ordinary variant requirements, including plain Kyber. A specific Kyber color still requires that active color or higher. Check Scourgedex and fusion plans before selling Scourge, even after its last rebirth use. Raw income excludes Hive Mind. Scourge Prime is a separate Default-only Iconic Protocol droid. See `../docs/scourge-update-2026-11-01.md`.
