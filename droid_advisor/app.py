"""Always-on Windows tray application for passive sell/keep advice."""

# Background and UI boundaries must trap unexpected third-party OCR, capture,
# network, and Tk failures so one bad frame or event cannot stop monitoring.
# ruff: noqa: BLE001

from __future__ import annotations

import ctypes
import queue
import sys
import threading
import time
import tkinter as tk
import traceback
import webbrowser
from ctypes import wintypes
from datetime import datetime
from dataclasses import replace
from pathlib import Path
from tkinter import filedialog, messagebox, ttk

import pystray
from PIL import Image, ImageDraw, ImageTk
from pynput import keyboard

from . import __version__
from .advice_state import AdviceTicket, FrameEvidence, MAX_ADVICE_AGE, MAX_VERIFIED_ADVICE_AGE, evidence_is_current
from .chip_costs import CHIP_COSTS
from .config import APP_DIR, CUSTOM_SOUND_PATH, load_config, save_config
from .cycles import CYCLES, MAX_REBIRTH, active_rebirth, next_cycle
from .diagnostics import DiagnosticBuffer, copy_text_to_clipboard
from .droid_catalog import droid_metadata, income_per_second
from .engine import (
    ALL_DROIDS, advise, canonical, coverage_candidates, detect_rebirth_progress, fusion_candidates, safe_to_sell_droids,
)
from .inventory import InventoryLedger
from .inventory_map import InventoryMapWindow
from .notifications import (
    SOUND_IDS,
    SOUND_LABELS,
    install_custom_sound,
    play_spawn_notification,
    update_spawn_presence,
)
from .qualities import ACTIVE_KYBER, RARITIES, SPAWN_VARIANTS, quality_table, variant_label
from .updater import check_for_update, download_update, launch_installer
from .vision import (
    CardScanRegion,
    GameCapture,
    OfflineOcr,
    focused_identity,
    identity_visual_evidence,
    is_card_button_text,
    card_header_rect,
    card_controls_visual_evidence,
    classify_interaction,
    game_ui_viewports,
    game_window_rect,
    high_value_spawn,
    read_region,
    rebirth_header_is_open,
    rebirth_rank,
    rebirth_path,
    rebirth_visual_evidence,
    scan_priorities,
    visible_droids,
    visual_gates,
)
from .windowing import (
    clamp_window_position,
    exclude_from_capture,
    geometry_position,
    monitor_topology_signature,
    monitor_work_areas,
    primary_work_area,
    top_right_position,
    unobscured_overlay_y,
)

COMMUNITY_URL = "https://www.reddit.com/r/StarWarsDroidTycoon/"
SWAG_STUDIOS_URL = "https://www.reddit.com/user/DepSwag/"
SPAWN_BY_LABEL = {variant_label(value): value for value in SPAWN_VARIANTS}

COLORS = {
    "window": "#040b1c",
    "panel": "#071a38",
    "panel_alt": "#0c2a53",
    "border": "#277fd0",
    "cyan": "#32b7ff",
    "green": "#72f2a0",
    "amber": "#ffc361",
    "mint": "#72e7ce",
    "text": "#f4f8fb",
    "muted": "#91acd0",
    "danger": "#e21d43",
}

def resource_path(*parts: str) -> Path:
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
    return base.joinpath(*parts)

class DroidAdvisorApp:
    def __init__(self) -> None:
        try:
            ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(
                "SwagStudios.DroidAdvisor"
            )
        except (AttributeError, OSError):
            pass
        self.config = load_config()
        self.inventory = InventoryLedger()
        self.diagnostics = DiagnosticBuffer()
        self.diagnostics.record(f"Droid Advisor v{__version__} started")
        self.events: queue.Queue[tuple[str, object]] = queue.Queue()
        self.stop_event = threading.Event()
        self.frame_lock = threading.Lock()
        self.latest_frame = None
        self.frame_number = 0
        self.frame_captured_at = 0.0
        self.pending_frame_number = None
        self.displayed_advice = None
        self.root = tk.Tk()
        self.root.title("Droid Advisor")
        self.root.geometry("620x750")
        self.root.minsize(580, 730)
        self.root.configure(bg=COLORS["window"])
        self.brand_logo = self._branding_photo(72)
        self.window_icon = self._branding_photo(48)
        self.settings_backdrop = self._branding_photo_asset(
            "droid-advisor-settings-backdrop.png", (572, 534)
        )
        self.settings_header = self._branding_photo_asset(
            "droid-advisor-settings-header.png", (572, 82)
        )
        try:
            self.root.iconbitmap(str(resource_path("assets", "branding", "droid-advisor.ico")))
        except tk.TclError:
            pass
        if self.window_icon:
            self.root.iconphoto(True, self.window_icon)
        self.root.protocol("WM_DELETE_WINDOW", self.hide_settings)
        self._build_settings()
        self._build_overlay()
        self._build_requirements_overlay()
        self._build_sell_list_overlay()
        self._build_chip_cost_overlay()
        self._build_spawn_alert()
        self.inventory_map = InventoryMapWindow(
            self.root,
            self.inventory,
            on_change=lambda: self.diagnostics.record("Base inventory updated"),
        )
        self.capture_exclusions_ok = True
        self.capture_window_status = {}
        for window in (self.root, self.overlay, self.requirements_overlay, self.sell_list_overlay,
                       self.chip_cost_overlay, self.spawn_alert, self.inventory_map.window):
            window.update_idletasks()
            self._exclude_advisor_window(window)
            window.bind("<Map>", lambda event, target=window: self._exclude_advisor_window(target)
                        if event.widget == target else None, add="+")
        self.diagnostics.set(advisor_capture_excluded=self.capture_exclusions_ok)
        if not self.capture_exclusions_ok:
            self.diagnostics.record("Advice disabled: Windows could not exclude all advisor windows from capture")
        self.display_signature = monitor_topology_signature(monitor_work_areas())
        self.display_watch_after = self.root.after(1000, self._watch_display_topology)
        self.tray = pystray.Icon("droid-advisor", self._tray_image(), "Droid Advisor", self._tray_menu())
        self.listener = keyboard.GlobalHotKeys({
            "<ctrl>+<shift>+d": self.toggle_pause,
            "<ctrl>+<shift>+r": lambda: self.events.put(("requirements_toggle", None)),
            "<ctrl>+<shift>+z": lambda: self.events.put(("sell_list_toggle", None)),
            "<ctrl>+<shift>+c": lambda: self.events.put(("chip_cost_toggle", None)),
            "<ctrl>+<shift>+i": lambda: self.events.put(("inventory_show", None)),
            "<ctrl>+<shift>+l": lambda: self.events.put(("diagnostics_copy", None)),
            "<ctrl>+<shift>+<home>": lambda: self.events.put(("overlay_reset", None)),
        })
        self.worker = threading.Thread(target=self._monitor, name="droid-monitor", daemon=True)
        self.frame_worker = threading.Thread(target=self._capture_frames, name="game-frame-capture", daemon=True)
        self.last_signature = None
        self.pending_signature = None
        self.pending_count = 0
        self.pending_inventory_signature = None
        self.pending_inventory_count = 0
        self.last_spawn_signature = None
        self.spawn_absent_scans = 0
        self.last_spawn_scan_at = 0.0
        self.spawn_scan_count = 0
        self.preferred_ui_region = None
        self.ui_fallback_index = 0
        self.interaction_fallback_index = 0
        self.last_interaction_probe_at = 0.0
        self.interaction_probe_active = False
        self.card_scan_region = None

    def _branding_photo(self, size: int) -> ImageTk.PhotoImage | None:
        try:
            asset = "droid-advisor-windows-icon.png" if size <= 48 else "droid-advisor-logo-v1.png"
            image = Image.open(resource_path("assets", "branding", asset)).convert("RGBA")
            image.thumbnail((size, size), Image.Resampling.LANCZOS)
            return ImageTk.PhotoImage(image)
        except (OSError, tk.TclError):
            return None

    def _branding_photo_asset(
        self, filename: str, size: tuple[int, int]
    ) -> ImageTk.PhotoImage | None:
        try:
            image = Image.open(resource_path("assets", "branding", filename)).convert("RGB")
            image = image.resize(size, Image.Resampling.LANCZOS)
            return ImageTk.PhotoImage(image)
        except (OSError, tk.TclError):
            return None

    def _build_settings(self) -> None:
        style = ttk.Style(self.root)
        try:
            style.theme_use("clam")
        except tk.TclError:
            pass
        for style_name in ("Advisor.TCombobox", "Advisor.TSpinbox"):
            style.configure(
                style_name,
                fieldbackground=COLORS["panel_alt"],
                background=COLORS["panel_alt"],
                foreground=COLORS["text"],
                arrowcolor=COLORS["cyan"],
                bordercolor=COLORS["border"],
                lightcolor=COLORS["border"],
                darkcolor=COLORS["border"],
                padding=6,
            )
        style.map(
            "Advisor.TCombobox",
            fieldbackground=[("readonly", COLORS["panel_alt"])],
            foreground=[("readonly", COLORS["text"])],
            selectbackground=[("readonly", COLORS["panel_alt"])],
            selectforeground=[("readonly", COLORS["text"])],
        )

        frame = tk.Label(
            self.root, image=self.settings_backdrop, bg=COLORS["window"],
            bd=0, highlightthickness=0, padx=24, pady=18,
        )
        frame.pack(fill="both", expand=True)

        header = tk.Canvas(
            frame, width=572, height=82, bg=COLORS["window"],
            bd=0, highlightthickness=0,
        )
        header.pack(fill="x")
        if self.settings_header:
            header.create_image(0, 0, image=self.settings_header, anchor="nw")
        if self.brand_logo:
            header.create_image(38, 41, image=self.brand_logo, anchor="center")
        header.create_text(
            92, 27, text="DROID ADVISOR", fill=COLORS["text"],
            font=("Segoe UI Semibold", 21), anchor="w",
        )
        header.create_text(
            92, 57, text=f"REBIRTH INTELLIGENCE  •  VERSION {__version__}",
            fill=COLORS["cyan"], font=("Segoe UI Semibold", 9), anchor="w",
        )
        tk.Frame(frame, bg=COLORS["danger"], height=3).pack(fill="x", pady=(6, 0))

        controls = tk.Frame(
            frame, bg=COLORS["panel"], highlightbackground=COLORS["border"], highlightthickness=1,
        )
        controls.pack(fill="x", pady=(10, 10))
        tk.Label(
            controls, text="CURRENT PROGRESS", bg=COLORS["panel"], fg=COLORS["cyan"],
            font=("Segoe UI Semibold", 10), padx=16, pady=11,
        ).grid(row=0, column=0, columnspan=4, sticky="w")
        tk.Label(
            controls, text="Rebirth path", bg=COLORS["panel"], fg=COLORS["muted"],
            font=("Segoe UI", 10),
        ).grid(row=1, column=0, sticky="w", padx=(16, 10), pady=(0, 15))
        self.cycle_var = tk.IntVar(value=int(self.config["cycle"]))
        cycle_box = ttk.Combobox(
            controls, style="Advisor.TCombobox", state="readonly", width=7,
            values=tuple(CYCLES), textvariable=self.cycle_var,
        )
        cycle_box.grid(row=1, column=1, sticky="w", pady=(0, 15))
        cycle_box.bind("<<ComboboxSelected>>", lambda _: self._settings_changed())

        tk.Label(
            controls, text="Rebirths completed", bg=COLORS["panel"], fg=COLORS["muted"],
            font=("Segoe UI", 10),
        ).grid(row=1, column=2, sticky="w", padx=(28, 10), pady=(0, 15))
        self.rb_var = tk.IntVar(value=int(self.config["completed_rebirth"]))
        rb_spin = ttk.Spinbox(
            controls, style="Advisor.TSpinbox", from_=0, to=MAX_REBIRTH,
            width=7, textvariable=self.rb_var, command=self._settings_changed,
        )
        rb_spin.grid(row=1, column=3, sticky="w", pady=(0, 15))
        rb_spin.bind("<FocusOut>", lambda _: self._settings_changed())

        self.spawn_alert_var = tk.BooleanVar(value=bool(self.config["spawn_alerts_enabled"]))
        tk.Checkbutton(
            controls, text="Sandcrawler sound alerts", variable=self.spawn_alert_var,
            command=self._settings_changed, bg=COLORS["panel"], fg=COLORS["text"],
            activebackground=COLORS["panel"], activeforeground=COLORS["text"],
            selectcolor=COLORS["panel_alt"], font=("Segoe UI", 10), bd=0,
        ).grid(row=2, column=0, columnspan=4, sticky="w", padx=12, pady=(0, 11))

        self.spawn_variant_var = tk.StringVar(
            value=variant_label(self.config["spawn_alert_min_variant"])
        )
        tk.Label(
            controls, text="Minimum variant", bg=COLORS["panel"], fg=COLORS["muted"],
            font=("Segoe UI", 10),
        ).grid(row=3, column=0, sticky="w", padx=(16, 10), pady=(0, 13))
        variant_box = ttk.Combobox(
            controls, style="Advisor.TCombobox", state="readonly", width=16,
            values=tuple(SPAWN_BY_LABEL),
            textvariable=self.spawn_variant_var,
        )
        variant_box.grid(row=3, column=1, sticky="w", pady=(0, 13))
        variant_box.bind("<<ComboboxSelected>>", lambda _: self._settings_changed())
        tk.Label(
            controls, text="Minimum rarity", bg=COLORS["panel"], fg=COLORS["muted"],
            font=("Segoe UI", 10),
        ).grid(row=3, column=2, sticky="w", padx=(28, 10), pady=(0, 13))
        self.spawn_rarity_var = tk.StringVar(
            value=str(self.config["spawn_alert_min_rarity"]).title()
        )
        rarity_box = ttk.Combobox(
            controls, style="Advisor.TCombobox", state="readonly", width=12,
            values=tuple(value.title() for value in RARITIES),
            textvariable=self.spawn_rarity_var,
        )
        rarity_box.grid(row=3, column=3, sticky="w", padx=(0, 16), pady=(0, 13))
        rarity_box.bind("<<ComboboxSelected>>", lambda _: self._settings_changed())

        sound_id = str(self.config.get("spawn_alert_sound", "droid_chime"))
        self.spawn_sound_var = tk.StringVar(value=SOUND_LABELS.get(sound_id, "Droid Chime"))
        tk.Label(
            controls, text="Alert sound", bg=COLORS["panel"], fg=COLORS["muted"],
            font=("Segoe UI", 10),
        ).grid(row=4, column=0, sticky="w", padx=(16, 10), pady=(0, 13))
        sound_box = ttk.Combobox(
            controls, style="Advisor.TCombobox", state="readonly", width=18,
            values=tuple(SOUND_IDS), textvariable=self.spawn_sound_var,
        )
        sound_box.grid(row=4, column=1, sticky="w", pady=(0, 13))
        sound_box.bind("<<ComboboxSelected>>", lambda _: self._sound_selection_changed())
        tk.Button(
            controls, text="PREVIEW", command=self.preview_spawn_sound,
            bg=COLORS["panel_alt"], fg=COLORS["text"], activebackground=COLORS["border"],
            activeforeground=COLORS["text"], relief="flat", bd=0,
            font=("Segoe UI Semibold", 9), padx=14, pady=6, cursor="hand2",
        ).grid(row=4, column=2, sticky="w", padx=(14, 0), pady=(0, 13))
        tk.Button(
            controls, text="CHOOSE WAV", command=self.choose_custom_sound,
            bg=COLORS["panel_alt"], fg=COLORS["text"], activebackground=COLORS["border"],
            activeforeground=COLORS["text"], relief="flat", bd=0,
            font=("Segoe UI Semibold", 9), padx=12, pady=6, cursor="hand2",
        ).grid(row=4, column=3, sticky="w", padx=(8, 16), pady=(0, 13))

        sound_volume = max(0, min(100, int(self.config.get("spawn_alert_volume", 70))))
        self.spawn_volume_var = tk.IntVar(value=sound_volume)
        self.spawn_volume_label_var = tk.StringVar(value=f"{sound_volume}%")
        tk.Label(
            controls, text="Custom sound volume", bg=COLORS["panel"], fg=COLORS["muted"],
            font=("Segoe UI", 10),
        ).grid(row=5, column=0, sticky="w", padx=(16, 10), pady=(0, 13))
        tk.Scale(
            controls, from_=0, to=100, orient="horizontal", resolution=5,
            variable=self.spawn_volume_var, command=self._sound_volume_changed,
            bg=COLORS["panel"], fg=COLORS["text"], troughcolor=COLORS["panel_alt"],
            activebackground=COLORS["cyan"], highlightthickness=0, bd=0,
            sliderlength=18, length=190, showvalue=False,
        ).grid(row=5, column=1, columnspan=2, sticky="w", pady=(0, 13))
        tk.Label(
            controls, textvariable=self.spawn_volume_label_var,
            bg=COLORS["panel"], fg=COLORS["green"], font=("Segoe UI Semibold", 10),
        ).grid(row=5, column=3, sticky="w", padx=(4, 16), pady=(0, 13))

        self.update_var = tk.BooleanVar(value=bool(self.config["automatic_updates"]))
        tk.Checkbutton(
            controls, text="Automatically check for updates", variable=self.update_var,
            command=self._settings_changed, bg=COLORS["panel"], fg=COLORS["text"],
            activebackground=COLORS["panel"], activeforeground=COLORS["text"],
            selectcolor=COLORS["panel_alt"], font=("Segoe UI", 10), bd=0,
        ).grid(row=6, column=0, columnspan=2, sticky="w", padx=12, pady=(0, 13))
        tk.Button(
            controls, text="CHECK NOW", command=self.check_updates,
            bg=COLORS["cyan"], fg="#061018", activebackground="#5cf1fb",
            activeforeground="#061018", relief="flat", bd=0,
            font=("Segoe UI Semibold", 9), padx=16, pady=7, cursor="hand2",
        ).grid(row=6, column=2, columnspan=2, sticky="e", padx=(12, 16), pady=(0, 13))

        tk.Button(
            frame,
            text="OPEN BASE INVENTORY MAP",
            command=lambda: self.events.put(("inventory_show", None)),
            bg=COLORS["green"], fg="#061018", activebackground="#a7f7c5",
            activeforeground="#061018", relief="flat", bd=0,
            font=("Segoe UI Semibold", 10), padx=16, pady=9, cursor="hand2",
        ).pack(fill="x", pady=(0, 8))

        initial_state = "Paused" if self.config["paused"] else "Monitoring"
        active_cycle, active_rank = active_rebirth(
            int(self.config["cycle"]), int(self.config["completed_rebirth"])
        )
        self.status_var = tk.StringVar(
            value=f"{initial_state.upper()}  •  PATH {active_cycle}  •  "
                  f"WORKING ON RB{active_rank}"
        )
        tk.Label(
            frame, textvariable=self.status_var, bg=COLORS["panel_alt"], fg=COLORS["green"],
            font=("Segoe UI Semibold", 11), anchor="w", padx=14, pady=10,
        ).pack(fill="x", pady=(10, 8))
        tk.Label(
            frame,
            text="Ctrl+Shift+D  Pause     Ctrl+Shift+R  Targets     Ctrl+Shift+Z  Fusion / sell\n"
                 "Ctrl+Shift+C  Chip costs     Ctrl+Shift+I  Base inventory     Ctrl+Shift+L  Diagnostics",
            bg=COLORS["window"], fg=COLORS["muted"], justify="left", font=("Segoe UI", 9),
        ).pack(anchor="w", pady=(3, 0))

        community = tk.Frame(
            frame, bg=COLORS["panel"], highlightbackground=COLORS["border"],
            highlightthickness=1, padx=14, pady=10,
        )
        community.pack(fill="x", pady=(13, 8))
        community.columnconfigure(0, weight=1)
        tk.Label(
            community, text="SWAG STUDIOS COMMUNITY", bg=COLORS["panel"], fg=COLORS["text"],
            font=("Segoe UI Semibold", 10),
        ).grid(row=0, column=0, columnspan=2, sticky="w")
        tk.Label(
            community, text="News, releases, support, and development updates",
            bg=COLORS["panel"], fg=COLORS["muted"], font=("Segoe UI", 8),
        ).grid(row=1, column=0, columnspan=2, sticky="w", pady=(1, 8))
        tk.Button(
            community, text="DROID TYCOON COMMUNITY",
            command=lambda: webbrowser.open(COMMUNITY_URL),
            bg=COLORS["cyan"], fg="#061018", activebackground="#68c4ff",
            activeforeground="#061018", relief="flat", bd=0,
            font=("Segoe UI Semibold", 8), padx=12, pady=6, cursor="hand2",
        ).grid(row=2, column=0, sticky="w")
        tk.Button(
            community, text="DEPSWAG PROFILE",
            command=lambda: webbrowser.open(SWAG_STUDIOS_URL),
            bg=COLORS["danger"], fg="white", activebackground="#ff355a",
            activeforeground="white", relief="flat", bd=0,
            font=("Segoe UI Semibold", 8), padx=12, pady=6, cursor="hand2",
        ).grid(row=2, column=1, sticky="e")
        tk.Label(
            frame, text="© 2026 Swag Studios", bg=COLORS["window"], fg="#6684ac",
            font=("Segoe UI", 8),
        ).pack(side="bottom", anchor="e")

    def _build_overlay(self) -> None:
        self.overlay = tk.Toplevel(self.root)
        self.overlay.withdraw()
        self.overlay.overrideredirect(True)
        self.overlay.attributes("-topmost", True)
        self.overlay.attributes("-alpha", 0.93)
        self.overlay_label = tk.Label(
            self.overlay, text="", fg="white", bg="#20252b", padx=22, pady=13,
            font=("Segoe UI", 15, "bold"), relief="solid", borderwidth=2,
        )
        self.overlay_label.pack()
        self.overlay_after = None
        self.overlay_source = None
        self.overlay.update_idletasks()
        self.diagnostics.set(advice_capture_excluded=exclude_from_capture(self.overlay.winfo_id()))

    def _build_requirements_overlay(self) -> None:
        self.requirements_overlay = tk.Toplevel(self.root)
        self.requirements_overlay.overrideredirect(True)
        self.requirements_overlay.attributes("-topmost", True)
        self.requirements_overlay.attributes("-alpha", 0.94)
        self.requirements_frame = tk.Frame(self.requirements_overlay, bg="#111820", bd=2, relief="solid")
        self.requirements_frame.pack(fill="both", expand=True)
        self.requirements_photos = []
        self.drag_origin = None
        for widget in (self.requirements_overlay, self.requirements_frame):
            widget.bind("<ButtonPress-1>", self._requirements_drag_start)
            widget.bind("<B1-Motion>", self._requirements_drag_move)
            widget.bind("<ButtonRelease-1>", self._requirements_drag_end)
        self.render_requirements_overlay()
        self.requirements_overlay.update_idletasks()
        x = int(self.config["requirements_overlay_x"])
        if x == -1:
            x, y = top_right_position(
                self.requirements_overlay.winfo_reqwidth(),
                self.requirements_overlay.winfo_reqheight(),
                primary_work_area(monitor_work_areas()),
            )
        else:
            y = int(self.config["requirements_overlay_y"])
        x, y = clamp_window_position(
            x,
            y,
            self.requirements_overlay.winfo_reqwidth(),
            self.requirements_overlay.winfo_reqheight(),
            monitor_work_areas(),
        )
        self.requirements_overlay.geometry(geometry_position(x, y))
        self.config["requirements_overlay_x"] = x
        self.config["requirements_overlay_y"] = y
        if not self.config["requirements_overlay_visible"]:
            self.requirements_overlay.withdraw()

    def _build_spawn_alert(self) -> None:
        self.spawn_alert = tk.Toplevel(self.root)
        self.spawn_alert.withdraw()
        self.spawn_alert.overrideredirect(True)
        self.spawn_alert.attributes("-topmost", True)
        self.spawn_alert.attributes("-alpha", 0.96)
        self.spawn_alert_label = tk.Label(
            self.spawn_alert, text="", fg="white", bg="#b00020", padx=45, pady=32,
            font=("Segoe UI", 34, "bold"), relief="solid", borderwidth=7,
        )
        self.spawn_alert_label.pack()
        self.spawn_alert_jobs = []

    def _build_sell_list_overlay(self) -> None:
        self.sell_list_overlay = tk.Toplevel(self.root)
        self.sell_list_overlay.withdraw()
        self.sell_list_overlay.overrideredirect(True)
        self.sell_list_overlay.attributes("-topmost", True)
        self.sell_list_overlay.attributes("-alpha", 0.97)
        self.sell_list_frame = tk.Frame(self.sell_list_overlay, bg="#111820", bd=3, relief="solid")
        self.sell_list_frame.pack(fill="both", expand=True)

    def _build_chip_cost_overlay(self) -> None:
        self.chip_cost_overlay = tk.Toplevel(self.root)
        self.chip_cost_overlay.withdraw()
        self.chip_cost_overlay.overrideredirect(True)
        self.chip_cost_overlay.attributes("-topmost", True)
        self.chip_cost_overlay.attributes("-alpha", 0.98)
        frame = tk.Frame(
            self.chip_cost_overlay, bg=COLORS["window"],
            highlightbackground="#ff9e18", highlightthickness=2,
        )
        frame.pack(fill="both", expand=True)
        header = tk.Frame(frame, bg=COLORS["panel"])
        header.grid(row=0, column=0, columnspan=3, sticky="ew")
        tk.Label(
            header, text="UPGRADE CHIP COSTS  •  UPDATE 1.37",
            bg=COLORS["panel"], fg="#ffad24", font=("Segoe UI Semibold", 14),
            padx=16, pady=11,
        ).pack(side="left")
        tk.Button(
            header, text="×", command=self.chip_cost_overlay.withdraw,
            bg=COLORS["danger"], fg="white", activebackground="#d1324a",
            relief="flat", font=("Segoe UI Semibold", 12), padx=9, pady=2,
            cursor="hand2",
        ).pack(side="right", padx=7, pady=6)

        rarity_colors = {"EPIC": "#8f63ff", "LEGENDARY": "#ffad24", "MYTHIC": "#ff2870"}
        quality_colors = {
            "GOLD": "#f2b21b", "DIAMOND": "#35d9ff", "RAINBOW": "#c353ff",
            "BESKAR": "#c4ccd3", "GALACTIC": "#a92cff", "STELLAR": "#62efff", "KYBER": "#63df84", "SCOURGE": "#dc78ff",
        }
        for row, (rarity, quality, cost) in enumerate(CHIP_COSTS, start=1):
            background = COLORS["panel_alt"] if row % 2 else COLORS["panel"]
            tk.Label(
                frame, text=rarity, bg=background, fg=rarity_colors[rarity],
                font=("Segoe UI Semibold", 11), anchor="w", width=13, padx=14, pady=6,
            ).grid(row=row, column=0, sticky="nsew")
            tk.Label(
                frame, text=quality, bg=background, fg=quality_colors[quality],
                font=("Segoe UI Semibold", 11), anchor="w", width=13, padx=5, pady=6,
            ).grid(row=row, column=1, sticky="nsew")
            tk.Label(
                frame, text=f"{cost:,} CHIPS", bg=background, fg=COLORS["text"],
                font=("Segoe UI Semibold", 12), anchor="e", width=13, padx=14, pady=6,
            ).grid(row=row, column=2, sticky="nsew")
        tk.Label(
            frame, text="Ctrl+Shift+C toggles this reference",
            bg=COLORS["window"], fg=COLORS["muted"], font=("Segoe UI", 8),
            padx=12, pady=8,
        ).grid(row=len(CHIP_COSTS) + 1, column=0, columnspan=3, sticky="ew")

    def toggle_chip_cost_overlay(self) -> None:
        if self.chip_cost_overlay.state() != "withdrawn":
            self.chip_cost_overlay.withdraw()
            return
        self.chip_cost_overlay.update_idletasks()
        game_rect = game_window_rect()
        if game_rect:
            left, top, width, height = game_rect
            x = left + max(10, (width - self.chip_cost_overlay.winfo_reqwidth()) // 2)
            y = top + max(10, (height - self.chip_cost_overlay.winfo_reqheight()) // 2)
        else:
            x = max(10, (self.chip_cost_overlay.winfo_screenwidth() - self.chip_cost_overlay.winfo_reqwidth()) // 2)
            y = max(10, (self.chip_cost_overlay.winfo_screenheight() - self.chip_cost_overlay.winfo_reqheight()) // 2)
        x, y = clamp_window_position(
            x,
            y,
            self.chip_cost_overlay.winfo_reqwidth(),
            self.chip_cost_overlay.winfo_reqheight(),
            monitor_work_areas(),
        )
        self.chip_cost_overlay.geometry(geometry_position(x, y))
        self.chip_cost_overlay.deiconify()
        self.chip_cost_overlay.lift()

    def render_sell_list_overlay(self) -> None:
        for child in self.sell_list_frame.winfo_children():
            child.destroy()
        cycle = int(self.config["cycle"])
        completed = int(self.config["completed_rebirth"])
        results = safe_to_sell_droids(cycle, completed)
        options = fusion_candidates(cycle, completed)
        substitutes = coverage_candidates(cycle, completed)
        header = tk.Frame(self.sell_list_frame, bg="#111820")
        header.pack(fill="x")
        tk.Label(
            header, text=f"FUSION / SELL  |  PATH {cycle}  |  {completed} COMPLETE",
            bg="#111820", fg=COLORS["text"], font=("Segoe UI", 13, "bold"), padx=14, pady=10,
        ).pack(side="left")
        tk.Button(
            header, text="X", command=self.sell_list_overlay.withdraw,
            bg="#a8232e", fg="white", activebackground="#c92b39", relief="flat",
            font=("Segoe UI", 10, "bold"), padx=10,
        ).pack(side="right", padx=8, pady=7)
        if options:
            self._sell_list_section(
                "FUSION OPTIONS  •  Save these only if you still need to craft the result. Check the preview.",
                [use.label(name) for name, use in options], COLORS["amber"], 2,
            )
        if substitutes:
            self._sell_list_section(
                "OPTIONAL SUBSTITUTES  •  An owned fusion can cover the named droid if its variant qualifies.",
                [f"{name} for {use.label()}" for name, use in substitutes], COLORS["mint"], 1,
            )
        if results:
            self._sell_list_section(
                "SAFE TO SELL  •  No remaining rebirth, recipe or substitute uses on this path",
                [f"{result.droid}  (last RB{result.last_needed})" for result in results], COLORS["green"], 4,
            )
        if not options and not substitutes and not results:
            tk.Label(
                self.sell_list_frame, text="No droids have finished their rebirth uses yet.",
                bg="#111820", fg=COLORS["text"], pady=10,
            ).pack(fill="x")
        tk.Label(
            self.sell_list_frame,
            text="Check Scourgedex and fusion plans before selling Scourge.  |  Ctrl+Shift+Z or X to close",
            bg="#111820", fg="#aebdca", font=("Segoe UI", 8), padx=12, pady=8,
        ).pack(fill="x")

    def _sell_list_section(self, heading: str, rows: list[str], color: str, columns: int) -> None:
        tk.Label(
            self.sell_list_frame, text=heading, anchor="w", bg="#111820", fg=color,
            font=("Segoe UI Semibold", 10), padx=10, pady=5,
        ).pack(fill="x")
        table = tk.Frame(self.sell_list_frame, bg="#111820")
        table.pack(fill="x")
        per_column = (len(rows) + columns - 1) // columns
        for index, label in enumerate(rows):
            column, row = divmod(index, per_column)
            if row == 0:
                table.columnconfigure(column, weight=1)
            tk.Label(
                table, text=label, bg="#19232d" if row % 2 == 0 else "#141c24", fg=color,
                anchor="w", padx=9, pady=2, font=("Segoe UI", 9),
            ).grid(row=row, column=column, sticky="ew", padx=2, pady=1)

    def toggle_sell_list_overlay(self) -> None:
        if self.sell_list_overlay.state() != "withdrawn":
            self.sell_list_overlay.withdraw()
            return
        self.render_sell_list_overlay()
        self.sell_list_overlay.update_idletasks()
        game_rect = game_window_rect()
        if game_rect:
            left, top, width, height = game_rect
            x = left + max(10, (width - self.sell_list_overlay.winfo_reqwidth()) // 2)
            y = top + max(10, (height - self.sell_list_overlay.winfo_reqheight()) // 2)
        else:
            x = max(10, (self.sell_list_overlay.winfo_screenwidth() - self.sell_list_overlay.winfo_reqwidth()) // 2)
            y = max(10, (self.sell_list_overlay.winfo_screenheight() - self.sell_list_overlay.winfo_reqheight()) // 2)
        x, y = clamp_window_position(
            x,
            y,
            self.sell_list_overlay.winfo_reqwidth(),
            self.sell_list_overlay.winfo_reqheight(),
            monitor_work_areas(),
        )
        self.sell_list_overlay.geometry(geometry_position(x, y))
        self.sell_list_overlay.deiconify()
        self.sell_list_overlay.lift()
        self.sell_list_overlay.focus_force()

    def show_spawn_alert(self, quality: str, rarity: str) -> None:
        for job in self.spawn_alert_jobs:
            try:
                self.spawn_alert.after_cancel(job)
            except tk.TclError:
                pass
        self.spawn_alert_jobs.clear()
        sound_played = play_spawn_notification(
            str(self.config.get("spawn_alert_sound", "droid_chime")),
            resource_path("assets", "sounds"),
            int(self.config.get("spawn_alert_volume", 70)),
            APP_DIR / "sound-cache",
            CUSTOM_SOUND_PATH,
        )
        if not sound_played:
            self.diagnostics.record("Spawn alert sound unavailable; visual alert continued")
        self.spawn_alert_label.configure(text=f"{variant_label(quality).upper()} {rarity}\nAT THE SANDCRAWLER")
        self.spawn_alert.update_idletasks()
        width, height = self.spawn_alert.winfo_reqwidth(), self.spawn_alert.winfo_reqheight()
        game_rect = game_window_rect()
        if game_rect:
            left, top, game_width, game_height = game_rect
            x = left + (game_width - width) // 2
            y = top + int(game_height * 0.16)
        else:
            x = (self.spawn_alert.winfo_screenwidth() - width) // 2
            y = int(self.spawn_alert.winfo_screenheight() * 0.16)
        x, y = clamp_window_position(x, y, width, height, monitor_work_areas())
        self.spawn_alert.geometry(geometry_position(x, y))
        self.spawn_alert.deiconify()
        self.spawn_alert_label.configure(bg="#b00020")
        self.spawn_alert_jobs.append(self.spawn_alert.after(5000, self.spawn_alert.withdraw))

    def preview_spawn_sound(self) -> None:
        sound_id = SOUND_IDS.get(self.spawn_sound_var.get(), "droid_chime")
        self.config["spawn_alert_sound"] = sound_id
        self.config["spawn_alert_volume"] = int(self.spawn_volume_var.get())
        save_config(self.config)
        play_spawn_notification(
            sound_id,
            resource_path("assets", "sounds"),
            int(self.spawn_volume_var.get()),
            APP_DIR / "sound-cache",
            CUSTOM_SOUND_PATH,
        )

    def _sound_selection_changed(self) -> None:
        sound_id = SOUND_IDS.get(self.spawn_sound_var.get(), "droid_chime")
        if sound_id == "custom_wav" and not CUSTOM_SOUND_PATH.is_file():
            if not self.choose_custom_sound():
                current_id = str(self.config.get("spawn_alert_sound", "droid_chime"))
                self.spawn_sound_var.set(SOUND_LABELS.get(current_id, "Droid Chime"))
            return
        self._settings_changed()

    def choose_custom_sound(self) -> bool:
        selected = filedialog.askopenfilename(
            parent=self.root,
            title="Choose a custom alert sound",
            filetypes=(("WAV audio", "*.wav"), ("All files", "*.*")),
        )
        if not selected:
            return False
        try:
            install_custom_sound(Path(selected), CUSTOM_SOUND_PATH)
        except (OSError, ValueError) as exc:
            messagebox.showerror("Custom alert sound", str(exc), parent=self.root)
            return False
        self.spawn_sound_var.set("Custom WAV")
        self.config["spawn_alert_sound"] = "custom_wav"
        self.config["spawn_alert_volume"] = int(self.spawn_volume_var.get())
        save_config(self.config)
        self.preview_spawn_sound()
        return True

    def _sound_volume_changed(self, value: str) -> None:
        volume = max(0, min(100, round(float(value))))
        self.spawn_volume_label_var.set(f"{volume}%")
        self.config["spawn_alert_volume"] = volume
        pending = getattr(self, "spawn_volume_save_after", None)
        if pending:
            self.root.after_cancel(pending)
        self.spawn_volume_save_after = self.root.after(250, lambda: save_config(self.config))

    def _requirements_drag_start(self, event) -> None:
        self.drag_origin = (event.x_root, event.y_root, self.requirements_overlay.winfo_x(), self.requirements_overlay.winfo_y())

    def _requirements_drag_move(self, event) -> None:
        if not self.drag_origin:
            return
        start_x, start_y, window_x, window_y = self.drag_origin
        x = window_x + event.x_root - start_x
        y = window_y + event.y_root - start_y
        self.requirements_overlay.geometry(geometry_position(x, y))

    def _requirements_drag_end(self, _event) -> None:
        self.drag_origin = None
        self._recover_overlay_window(self.requirements_overlay)
        self.config["requirements_overlay_x"] = self.requirements_overlay.winfo_x()
        self.config["requirements_overlay_y"] = self.requirements_overlay.winfo_y()
        save_config(self.config)

    def _recover_overlay_window(self, window: tk.Toplevel) -> bool:
        window.update_idletasks()
        x, y = clamp_window_position(
            window.winfo_x(),
            window.winfo_y(),
            window.winfo_reqwidth(),
            window.winfo_reqheight(),
            monitor_work_areas(),
        )
        changed = (x, y) != (window.winfo_x(), window.winfo_y())
        if changed:
            window.geometry(geometry_position(x, y))
        return changed

    def reset_overlay_positions(self, *, notify: bool = True) -> None:
        """Move all advisor overlays to safe positions on the primary monitor."""
        areas = monitor_work_areas()
        primary = primary_work_area(areas)
        self.requirements_overlay.update_idletasks()
        req_x, req_y = top_right_position(
            self.requirements_overlay.winfo_reqwidth(),
            self.requirements_overlay.winfo_reqheight(),
            primary,
        )
        self.requirements_overlay.geometry(geometry_position(req_x, req_y))
        self.config["requirements_overlay_x"] = req_x
        self.config["requirements_overlay_y"] = req_y
        save_config(self.config)

        for window in (self.sell_list_overlay, self.chip_cost_overlay, self.overlay, self.spawn_alert):
            window.update_idletasks()
            width, height = window.winfo_reqwidth(), window.winfo_reqheight()
            x = primary.left + max(8, (primary.width - width) // 2)
            y = primary.top + max(8, (primary.height - height) // 3)
            x, y = clamp_window_position(x, y, width, height, areas)
            window.geometry(geometry_position(x, y))

        if notify:
            self.show_overlay("OVERLAYS RESET TO PRIMARY DISPLAY", "#235ea8", 2600)

    def _watch_display_topology(self) -> None:
        areas = monitor_work_areas()
        signature = monitor_topology_signature(areas)
        if signature != self.display_signature:
            self.display_signature = signature
            moved = self._recover_overlay_window(self.requirements_overlay)
            if moved:
                self.config["requirements_overlay_x"] = self.requirements_overlay.winfo_x()
                self.config["requirements_overlay_y"] = self.requirements_overlay.winfo_y()
                save_config(self.config)
            for window in (self.sell_list_overlay, self.chip_cost_overlay, self.overlay, self.spawn_alert):
                if window.state() != "withdrawn":
                    self._recover_overlay_window(window)
        self.display_watch_after = self.root.after(1000, self._watch_display_topology)

    def _display_rebirths(self) -> list[tuple[int, int, str]]:
        cycle = int(self.config["cycle"])
        completed = int(self.config["completed_rebirth"])
        active_cycle, active_rank = active_rebirth(cycle, completed)
        if active_rank < MAX_REBIRTH:
            return [(active_cycle, active_rank, "NOW"), (active_cycle, active_rank + 1, "NEXT")]
        return [(active_cycle, MAX_REBIRTH, "NOW"), (next_cycle(active_cycle), 1, "NEXT PATH")]

    def render_requirements_overlay(self) -> None:
        for child in self.requirements_frame.winfo_children():
            child.destroy()
        self.requirements_photos.clear()
        cycle = int(self.config["cycle"])
        completed = int(self.config["completed_rebirth"])
        header = tk.Frame(self.requirements_frame, bg=COLORS["panel"])
        header.grid(row=0, column=0, sticky="ew")
        tk.Label(
            header,
            text=f"REBIRTH TARGETS  •  PATH {cycle}  •  {completed} COMPLETE",
            bg=COLORS["panel"], fg=COLORS["green"],
            font=("Segoe UI Semibold", 10), padx=10, pady=8,
        ).pack(side="left", fill="x", expand=True)
        tk.Button(
            header, text="×", command=self.toggle_requirements_overlay,
            bg=COLORS["danger"], fg="white", activebackground="#d1324a",
            relief="flat", font=("Segoe UI Semibold", 12), padx=8, pady=1,
            cursor="hand2",
        ).pack(side="right", padx=6, pady=5)
        for row_index, (row_cycle, rank, row_label) in enumerate(self._display_rebirths(), start=1):
            section = tk.Frame(self.requirements_frame, bg=COLORS["window"])
            section.grid(row=row_index, column=0, sticky="ew", padx=5, pady=(5, 2))
            tk.Label(
                section, text=f"{row_label}  •  PATH {row_cycle}  •  RB{rank}",
                bg=COLORS["panel_alt"], fg=COLORS["text"], anchor="w",
                font=("Segoe UI Semibold", 9), padx=10, pady=5,
            ).pack(fill="x")
            path = resource_path(
                "assets", "rebirth_tiles", f"rbc{row_cycle}", f"rb{rank:02d}.png",
            )
            try:
                photo = tk.PhotoImage(file=str(path))
                self.requirements_photos.append(photo)
                tk.Label(section, image=photo, bg=COLORS["window"], bd=0).pack()
            except tk.TclError:
                self._render_rebirth_tile_fallback(section, row_cycle, rank)
        self._recover_overlay_window(self.requirements_overlay)

    def _render_rebirth_tile_fallback(self, parent: tk.Widget, cycle: int, rank: int) -> None:
        qualities = quality_table()[str(cycle)][str(rank)]
        fallback = tk.Frame(parent, bg=COLORS["panel"], padx=10, pady=8)
        fallback.pack(fill="x")
        tk.Label(
            fallback, text=f"RB{rank}", bg=COLORS["panel"], fg=COLORS["cyan"],
            font=("Segoe UI Semibold", 18), width=5,
        ).pack(side="left")
        entries = tk.Frame(fallback, bg=COLORS["panel"])
        entries.pack(side="left", fill="x", expand=True)
        for name, quality in zip(CYCLES[cycle][rank - 1], qualities):
            tk.Label(
                entries, text=f"{name}  •  {variant_label(quality).upper()}",
                bg=COLORS["panel"], fg=COLORS["text"], anchor="w",
                font=("Segoe UI Semibold", 9),
            ).pack(fill="x", pady=1)
            decision = advise(cycle, rank, name)
            for use in decision.fusions:
                tk.Label(
                    entries, text=f"Fusion option: {use.label(name)}",
                    bg=COLORS["panel"], fg=COLORS["amber"], anchor="w",
                    font=("Segoe UI", 9),
                ).pack(fill="x")
            for use in decision.coverage:
                tk.Label(
                    entries, text=f"Optional substitute for {use.label()}",
                    bg=COLORS["panel"], fg=COLORS["mint"], anchor="w",
                    font=("Segoe UI", 9),
                ).pack(fill="x")

    def toggle_requirements_overlay(self) -> None:
        visible = not bool(self.config["requirements_overlay_visible"])
        self.config["requirements_overlay_visible"] = visible
        save_config(self.config)
        if visible:
            self.render_requirements_overlay()
            self._recover_overlay_window(self.requirements_overlay)
            self.requirements_overlay.deiconify()
            self.requirements_overlay.lift()
        else:
            self.requirements_overlay.withdraw()

    def _tray_image(self) -> Image.Image:
        try:
            logo = Image.open(resource_path("assets", "branding", "droid-advisor-logo-v1.png")).convert("RGBA")
            logo.thumbnail((58, 58), Image.Resampling.LANCZOS)
            image = Image.new("RGBA", (64, 64), COLORS["window"])
            image.alpha_composite(logo, ((64 - logo.width) // 2, (64 - logo.height) // 2))
            return image
        except OSError:
            image = Image.new("RGB", (64, 64), COLORS["window"])
            draw = ImageDraw.Draw(image)
            draw.ellipse((7, 7, 57, 57), fill=COLORS["cyan"])
            draw.text((19, 15), "D", fill=COLORS["window"])
            return image

    def _tray_menu(self):
        return pystray.Menu(
            pystray.MenuItem("Pause / Resume", lambda: self.toggle_pause()),
            pystray.MenuItem("Open base inventory", lambda: self.events.put(("inventory_show", None))),
            pystray.MenuItem("Show / Hide rebirth targets", lambda: self.events.put(("requirements_toggle", None))),
            pystray.MenuItem("Show / Hide fusion and sell list", lambda: self.events.put(("sell_list_toggle", None))),
            pystray.MenuItem("Show / Hide upgrade chip costs", lambda: self.events.put(("chip_cost_toggle", None))),
            pystray.MenuItem("Reset overlay positions", lambda: self.events.put(("overlay_reset", None))),
            pystray.MenuItem("Copy diagnostic report", lambda: self.events.put(("diagnostics_copy", None))),
            pystray.MenuItem("Enable detailed diagnostics (2 minutes)", lambda: self.events.put(("diagnostics_detailed", None))),
            pystray.MenuItem("Settings", lambda: self.events.put(("settings", None))),
            pystray.MenuItem("Exit", lambda: self.events.put(("exit", None))),
        )

    def _settings_changed(self) -> None:
        try:
            self.config["cycle"] = int(self.cycle_var.get())
            self.config["completed_rebirth"] = max(0, min(MAX_REBIRTH, int(self.rb_var.get())))
            self.config["spawn_alerts_enabled"] = bool(self.spawn_alert_var.get())
            if not self.config["spawn_alerts_enabled"]:
                self.last_spawn_signature = None
                self.spawn_absent_scans = 0
            self.config["spawn_alert_sound"] = SOUND_IDS.get(self.spawn_sound_var.get(), "droid_chime")
            variant = self.spawn_variant_var.get()
            rarity = self.spawn_rarity_var.get().upper()
            self.config["spawn_alert_min_variant"] = SPAWN_BY_LABEL.get(variant, "BESKAR")
            self.config["spawn_alert_min_rarity"] = rarity if rarity in RARITIES else "LEGENDARY"
            self.config["spawn_alert_volume"] = int(self.spawn_volume_var.get())
            self.config["automatic_updates"] = bool(self.update_var.get())
            save_config(self.config)
            state = "Paused" if self.config["paused"] else "Monitoring"
            active_cycle, active_rank = active_rebirth(
                self.config["cycle"], self.config["completed_rebirth"]
            )
            self.status_var.set(
                f"{state.upper()}  •  PATH {active_cycle}  •  "
                f"WORKING ON RB{active_rank}"
            )
            self.render_requirements_overlay()
            if self.sell_list_overlay.state() != "withdrawn":
                self.render_sell_list_overlay()
            self._hide_expired_advice()
        except (ValueError, tk.TclError):
            return

    def toggle_pause(self) -> None:
        self.config["paused"] = not bool(self.config["paused"])
        self._publish_frame(None)
        self.diagnostics.record("Monitoring paused" if self.config["paused"] else "Monitoring resumed")
        save_config(self.config)
        self.events.put(("status", "Paused" if self.config["paused"] else "Monitoring"))
        self.events.put(("overlay", ("PAUSED" if self.config["paused"] else "MONITORING", "#59636e", 1400)))

    def show_settings(self) -> None:
        self.root.deiconify()
        self.root.lift()

    def hide_settings(self) -> None:
        self.root.withdraw()

    def show_overlay(self, message: str, color: str, duration_ms: int = 3500, y_ratio: float = 0.365, *, avoid_rects=()) -> None:
        self.overlay_source = None
        self.displayed_advice = None
        game_rect = game_window_rect()
        available_width = game_rect[2] if game_rect else self.overlay.winfo_screenwidth()
        self.overlay_label.configure(
            text=message, bg=color, fg=COLORS["window"] if color in (COLORS["amber"], COLORS["mint"]) else "white",
            wraplength=max(240, available_width - 80),
        )
        self.overlay.update_idletasks()
        width = self.overlay.winfo_reqwidth()
        height = self.overlay.winfo_reqheight()
        if game_rect:
            left, top, game_width, game_height = game_rect
            x = left + (game_width - width) // 2
            y = top + int(game_height * y_ratio)
        else:
            x = (self.overlay.winfo_screenwidth() - width) // 2
            y = int(self.overlay.winfo_screenheight() * y_ratio)
        x, y = clamp_window_position(x, y, width, height, monitor_work_areas())
        if game_rect and avoid_rects:
            regions = [(left + a, top + b, left + c, top + d) for a, b, c, d in avoid_rects]
            y = unobscured_overlay_y(x, y, width, height, regions, top, top + game_height)
        self.overlay.geometry(geometry_position(x, y))
        self.overlay.deiconify()
        if self.overlay_after:
            self.overlay.after_cancel(self.overlay_after)
        self.overlay_after = self.overlay.after(duration_ms, self.overlay.withdraw)

    def _exclude_advisor_window(self, window) -> None:
        # Tk can replace its native wrapper when a window is shown again.
        # Reapply to the current HWND instead of trusting the startup handle.
        self.capture_window_status[window] = exclude_from_capture(window.winfo_id())
        self.capture_exclusions_ok = all(self.capture_window_status.values())
        self.diagnostics.set(advisor_capture_excluded=self.capture_exclusions_ok)

    def _frame_evidence(self) -> FrameEvidence:
        return FrameEvidence(self.frame_number, self.frame_captured_at,
                             int(self.config["cycle"]), int(self.config["completed_rebirth"]))

    def _evidence_is_current(self, evidence) -> bool:
        with self.frame_lock:
            return self.capture_exclusions_ok and time.monotonic() - self.frame_captured_at <= max(
                MAX_ADVICE_AGE, float(self.config.get("interval_seconds", 1.25)) * 1.5
            ) and evidence_is_current(
                evidence, self.frame_number, time.monotonic(), int(self.config["cycle"]),
                int(self.config["completed_rebirth"]), self.config["paused"], self.latest_frame is not None,
                visually_current=bool(evidence.visual and evidence.visual.matches(self.latest_frame)),
            )

    def _publish_frame(self, image) -> None:
        # Invalidate queued/displayed advice before OCR starts on a new capture.
        # The UI independently checks this number even if its queue is delayed.
        with self.frame_lock:
            self.frame_number += 1
            self.frame_captured_at = time.monotonic()
            self.latest_frame = image

    def _clear_advice(self, reason="capture or context reset") -> None:
        # Shared by cards and blueprints, including capture/recognition failures.
        self.events.put(("advice_clear", None))
        self.last_signature = None
        self.pending_signature = None
        self.pending_count = 0
        self.pending_frame_number = None
        self.pending_evidence = None
        self.pending_inventory_signature = None
        self.pending_inventory_count = 0
        self.diagnostics.set(confirmation_reset_reason=reason, identity_confirmation_count=0, inventory_confirmation_count=0)

    def _record_advice_validation(self, evidence, prefix):
        """Describe the actual failed frame without saving pixels or OCR text."""
        with self.frame_lock:
            frame = self.latest_frame
            same_size = bool(frame is not None and evidence.visual
                             and frame.size == evidence.visual.frame_size)
            details = []
            if same_size:
                for index, patch in enumerate(evidence.visual.patches):
                    comparison = patch.comparison(frame)
                    if not comparison["matches"]:
                        details.append({"index": index, **comparison})
            self.diagnostics.set(**{
                f"{prefix}_at": datetime.now().astimezone().isoformat(timespec="seconds"),
                f"{prefix}_evidence_age_ms": round((time.monotonic() - evidence.captured_at) * 1000),
                f"{prefix}_capture_age_ms": round((time.monotonic() - self.frame_captured_at) * 1000),
                f"{prefix}_frame_gap": self.frame_number - evidence.number,
                f"{prefix}_visual_patches": len(evidence.visual.patches) if evidence.visual else 0,
                f"{prefix}_visual_failures": tuple(item["index"] for item in details) if same_size else "frame unavailable or size changed",
                f"{prefix}_visual_details": tuple(details[:8]),
            })

    def _update_advice(self, droid, confidence=0.0, finish=None, rarity=None,
                           *, source="card", evidence=None) -> None:
        """Publish advice only after two distinct, consecutive, current captures."""
        evidence = evidence or self._frame_evidence()
        self.diagnostics.set(observed_finish=finish or "not recognized", observed_rarity=rarity or "not recognized")
        supported = {canonical(name) for name in ALL_DROIDS}
        if not droid or confidence < 0.80 or canonical(droid) not in supported or not self._evidence_is_current(evidence):
            self._clear_advice("identity missing, weak or unsupported" if not droid or confidence < 0.80 or canonical(droid) not in supported
                               else "visual or capture evidence no longer current")
            self.diagnostics.set(advice_status="identity missing or unsupported" if not droid or confidence < 0.80 or canonical(droid) not in supported
                                 else "visual or capture evidence no longer current")
            if droid and confidence >= 0.80:
                self.diagnostics.set(rejected_identity=droid)
                self._record_advice_validation(evidence, "rejected")
            return
        # Optional OCR labels can disappear between otherwise identical reads.
        # Confirm the droid independently; inventory still confirms every label.
        signature = (source, droid, evidence.cycle, evidence.completed)
        if evidence.number == self.pending_frame_number:
            return
        prior = getattr(self, "pending_evidence", None)
        continuous = self.pending_frame_number == evidence.number - 1 or bool(
            prior and prior.visual and self._evidence_is_current(prior)
        )
        if signature != self.pending_signature or not continuous:
            self._clear_advice("droid, source or progress changed" if signature != self.pending_signature
                               else "capture sequence interrupted")
            self.pending_signature = signature
        self.pending_frame_number = evidence.number
        self.pending_evidence = evidence
        self.pending_count += 1
        inventory_signature = (signature, finish, rarity) if source == "card" and finish and rarity else None
        self.pending_inventory_count = (
            getattr(self, "pending_inventory_count", 0) + 1
            if inventory_signature and inventory_signature == getattr(self, "pending_inventory_signature", None)
            else int(inventory_signature is not None)
        )
        self.pending_inventory_signature = inventory_signature
        self.diagnostics.set(identity_confirmation_count=self.pending_count,
                             inventory_confirmation_count=self.pending_inventory_count)
        if self.pending_count < 2:
            self.diagnostics.set(advice_status="waiting for second confirmed capture")
            return
        decision = advise(evidence.cycle, evidence.completed, droid, finish)
        self.last_signature = signature
        labels = " ".join(variant_label(value).upper() for value in (finish, rarity) if value)
        descriptor = f" ({labels})" if labels else ""
        title = f"BLUEPRINT {droid}{descriptor}" if source == "blueprint" else droid
        message = decision.message
        for quality in ACTIVE_KYBER:
            message = message.replace(quality, variant_label(quality).upper())
        if decision.safe_to_sell and finish is None:
            message = "NO MORE REBIRTH USE: CHECK VARIANT / SCOURGEDEX BEFORE SELLING"
        color = "#137a43" if decision.safe_to_sell and finish else "#a8232e"
        if decision.fusion_only:
            color = COLORS["amber"]
        elif decision.coverage_only:
            color = COLORS["mint"]
        ticket = AdviceTicket(evidence, source, f"{title}: {message}", color)
        self.events.put(("advice", ticket))
        self.diagnostics.set(advice_status="verified advice queued", advice_message=ticket.message)
        if self.pending_inventory_count >= 2 and self._evidence_is_current(evidence):
            metadata = droid_metadata(droid)
            _, created = self.inventory.ensure_seen(
                droid, finish, rarity=rarity, role=metadata.role if metadata else "",
                income_per_second=income_per_second(droid, finish), confidence=confidence,
            )
            if created:
                self.diagnostics.record(f"Inventory confirmed from owned card: {droid} {finish} {rarity}")
                self.events.put(("inventory_refresh", None))

    def _hide_expired_advice(self) -> None:
        if self.displayed_advice and not self._evidence_is_current(self.displayed_advice.evidence):
            self._record_advice_validation(self.displayed_advice.evidence, "last_advice_clear")
            self.overlay.withdraw()
            self.overlay_source = None
            self.displayed_advice = None
            self.diagnostics.set(advice_display_status="cleared by fresh-frame validation",
                                 last_advice_clear_reason="fresh-frame validation")

    def _scan_identity(self, ocr, full_image, image, active_region, identity_rect, controls, evidence, source):
        """Always read identity anew, including when reusing verified geometry."""
        self.diagnostics.set(monitor_phase="reading droid identity")
        started = time.monotonic()
        identity_tokens = ocr.read(image.crop(identity_rect), max_width=1200)
        self.diagnostics.sample(f"{source}_header_ocr_sample", identity_tokens)
        droid, confidence, finish, rarity = focused_identity(identity_tokens)
        if droid:
            evidence = replace(evidence, visual=identity_visual_evidence(
                full_image, image, active_region, identity_rect, identity_tokens, controls))
        self.diagnostics.set(**{
            f"{source}_droid_read": droid or "not recognized",
            f"{source}_droid_confidence": round(confidence, 3),
            f"{source}_header_token_count": len(identity_tokens),
            "identity_ocr_ms": round((time.monotonic() - started) * 1000),
        })
        self._update_advice(droid, confidence, finish, rarity, source=source, evidence=evidence)
        self.diagnostics.set(monitor_phase="scan complete")
        return evidence if droid and confidence >= 0.80 and self._evidence_is_current(evidence) else None

    def _monitor(self) -> None:
        try:
            ocr = OfflineOcr()
            self.diagnostics.set(ocr_initialized=True)
            self.diagnostics.record("Offline OCR initialized")
        except Exception as exc:
            self.diagnostics.set(ocr_initialized=False, last_error=f"{type(exc).__name__}: {exc}")
            self.diagnostics.record(f"OCR initialization failed: {type(exc).__name__}: {exc}")
            self.events.put(("overlay", (f"OCR FAILED: {exc}", "#b4232f", 8000)))
            self.events.put(("status", "OCR unavailable"))
            return

        last_frame_number = -1
        while not self.stop_event.is_set():
            if not self.config["paused"]:
                try:
                    with self.frame_lock:
                        image = self.latest_frame
                        frame_number = self.frame_number
                        evidence = self._frame_evidence()
                    if image is not None and frame_number != last_frame_number:
                        last_frame_number = frame_number
                        full_image = image
                        candidate_views = game_ui_viewports(full_image)
                        cached = self.card_scan_region
                        if cached is not None and (
                            self.capture_exclusions_ok
                            and 0 <= time.monotonic() - cached.captured_at <= MAX_VERIFIED_ADVICE_AGE
                            and cached.visual.matches(full_image)
                        ):
                            candidate = next((view for name, view in candidate_views if name == cached.region_name), None)
                            if candidate is not None:
                                self.diagnostics.set(
                                    monitor_frame_number=frame_number,
                                    card_panel_recognized=True, blueprint_recognized=False,
                                    card_cached_geometry=True, interaction_regions_attempted="cached controls",
                                    interaction_ocr_ms=0, ui_active_region=cached.region_name,
                                )
                                verified = self._scan_identity(ocr, full_image, candidate, cached.region_name,
                                                               cached.identity_rect, cached.controls, evidence, "card")
                                if verified is not None:
                                    # Refresh only after a current OCR identity and
                                    # unchanged controls; never cache the identity.
                                    self.card_scan_region = replace(cached, captured_at=verified.captured_at)
                                self.stop_event.wait(0.05)
                                continue
                        self.card_scan_region = None
                        self.diagnostics.set(card_cached_geometry=False)
                        if self.preferred_ui_region:
                            candidate_views.sort(
                                key=lambda item: item[0] != self.preferred_ui_region
                            )
                        gated_views = [
                            (name, candidate, *visual_gates(candidate))
                            for name, candidate in candidate_views
                        ]
                        card_gate = any(item[2] for item in gated_views)
                        rebirth_gate = any(item[3] for item in gated_views)
                        blueprint_gate = any(item[4] for item in gated_views)
                        priorities = scan_priorities(
                            card_gate,
                            rebirth_gate,
                            blueprint_gate,
                        )
                        self.diagnostics.set(
                            monitor_phase="checking menu",
                            monitor_frame_number=frame_number,
                            card_visual_gate=card_gate,
                            rebirth_visual_gate=rebirth_gate,
                            blueprint_visual_gate=blueprint_gate,
                            ui_candidate_regions=", ".join(item[0] for item in gated_views),
                            rebirth_rank_read="not recognized",
                            rebirth_requirement_token_count=0,
                        )

                        # Check every region whose inexpensive Rebirth gate
                        # fired. Only use the speculative fallback when no
                        # focused UI gate is active, so an open droid card or
                        # blueprint never waits behind unrelated Rebirth OCR.
                        rebirth_candidates = (
                            [item for item in gated_views if item[3]]
                            if priorities.scan_rebirth_gate
                            else []
                        )
                        if priorities.probe_rebirth_fallback:
                            fallback = gated_views[self.ui_fallback_index % len(gated_views)]
                            self.ui_fallback_index += 1
                            if all(item[0] != fallback[0] for item in rebirth_candidates):
                                rebirth_candidates.append(fallback)

                        header_tokens = []
                        header_open = False
                        image = candidate_views[0][1]
                        active_region = candidate_views[0][0]
                        for region_name, candidate, _, _, _ in rebirth_candidates:
                            # Use a slightly wider strip than the original
                            # fixed crop. This tolerates Fortnite safe-zone and
                            # UI-scale differences while Rank N remains a
                            # strict parser that rejects network statistics.
                            header_box = (
                                int(candidate.width * 0.02), int(candidate.height * 0.01),
                                int(candidate.width * 0.46), int(candidate.height * 0.18),
                            )
                            started = time.monotonic()
                            candidate_tokens = read_region(
                                ocr, candidate, header_box, max_width=900
                            )
                            self.diagnostics.set(
                                rebirth_header_token_count=len(candidate_tokens),
                                rebirth_header_ocr_ms=round((time.monotonic() - started) * 1000),
                                rebirth_probe_region=region_name,
                            )
                            self.diagnostics.sample(
                                "rebirth_header_ocr_sample", candidate_tokens
                            )
                            if candidate_tokens and rebirth_header_is_open(candidate_tokens):
                                header_tokens = candidate_tokens
                                header_open = True
                                image = candidate
                                active_region = region_name
                                self.preferred_ui_region = region_name
                                break
                        self.diagnostics.set(rebirth_header_recognized=header_open)
                        if header_open:
                            self._clear_advice()
                            self.diagnostics.set(
                                ui_active_region=active_region,
                                ui_frame_size=f"{image.width}x{image.height}",
                            )
                            rank = rebirth_rank(header_tokens)
                            self.diagnostics.set(rebirth_rank_read=rank or "not recognized")
                            if rank:
                                completed = max(0, rank - 1)
                                requirements_box = (
                                    int(image.width * 0.40), int(image.height * 0.64),
                                    int(image.width * 0.64), int(image.height * 0.78),
                                )
                                requirement_tokens = read_region(ocr, image, requirements_box, max_width=736)
                                self.diagnostics.set(rebirth_requirement_token_count=len(requirement_tokens))
                                self.diagnostics.sample("rebirth_requirements_ocr_sample", requirement_tokens)
                                path_box = (int(image.width * 0.80), 0,
                                            int(image.width * 0.99), int(image.height * 0.14))
                                path_tokens = read_region(ocr, image, path_box, max_width=736)
                                path = rebirth_path(path_tokens)
                                self.diagnostics.set(rebirth_path_read=path or "not recognized")
                                self.diagnostics.sample("rebirth_path_ocr_sample", path_tokens)
                                cycle_match = detect_rebirth_progress(visible_droids(requirement_tokens), rank, path)
                                self.diagnostics.set(rebirth_cycle_match=cycle_match or "not uniquely matched")
                                cycle = cycle_match[0] if cycle_match else int(self.config["cycle"])
                                evidence = replace(evidence, visual=rebirth_visual_evidence(
                                    full_image, image, active_region, header_tokens, requirement_tokens,
                                    path_tokens if path is not None else (),
                                ))
                                verified_progress = (cycle_match is not None and cycle_match[1] == rank
                                                     and self._evidence_is_current(evidence))
                                self.diagnostics.set(rebirth_progress_verified=verified_progress)
                                if verified_progress and (completed != self.config["completed_rebirth"] or cycle != self.config["cycle"]):
                                    self.config.update(cycle=cycle, completed_rebirth=completed)
                                    save_config(self.config)
                                    self.events.put(("cycle", (cycle, completed)))
                                    self.events.put(("overlay", (f"AUTO-DETECTED PATH {cycle}: WORKING ON RB{rank}", "#235ea8", 8000)))
                            self.stop_event.wait(0.20)
                            continue

                        interaction_candidates = [
                            item for item in gated_views if item[2] or item[4]
                        ]
                        # Colour is only a scheduling hint. Lounge cards can
                        # miss both legacy gates; periodically check their OCR
                        # button geometry and keep probing an open panel.
                        probe_at = time.monotonic()
                        fallback_probe = False
                        if not interaction_candidates and (
                            self.interaction_probe_active
                            or probe_at - self.last_interaction_probe_at >= 1.5
                        ):
                            interaction_candidates = [gated_views[
                                0 if self.interaction_probe_active else
                                self.interaction_fallback_index % len(gated_views)
                            ]]
                            self.interaction_fallback_index += 1
                            self.last_interaction_probe_at = probe_at
                            fallback_probe = True
                        interaction_view = (
                            interaction_candidates[0]
                            if interaction_candidates else gated_views[0]
                        )
                        active_region, image, card_gate, _, blueprint_gate = interaction_view
                        tokens = []
                        blueprint_open = False
                        card_panel_open = False
                        total_interaction_ms = 0
                        attempted_regions = []
                        for candidate_view in interaction_candidates:
                            self.diagnostics.set(monitor_phase="reading interaction panel")
                            (
                                candidate_region,
                                candidate_image,
                                candidate_card_gate,
                                _,
                                candidate_blueprint_gate,
                            ) = candidate_view
                            started = time.monotonic()
                            interaction_box = (
                                0, int(candidate_image.height * 0.22),
                                int(candidate_image.width * 0.85), int(candidate_image.height * 0.94),
                            )
                            candidate_tokens = read_region(
                                ocr, candidate_image, interaction_box, max_width=1000
                            )
                            total_interaction_ms += round(
                                (time.monotonic() - started) * 1000
                            )
                            attempted_regions.append(candidate_region)
                            candidate_blueprint_open, candidate_card_open = classify_interaction(
                                candidate_tokens,
                                candidate_image.width,
                                candidate_image.height,
                                candidate_card_gate,
                                candidate_blueprint_gate,
                                allow_ungated=fallback_probe,
                            )
                            if not tokens:
                                tokens = candidate_tokens
                            if candidate_blueprint_open or candidate_card_open:
                                (
                                    active_region,
                                    image,
                                    card_gate,
                                    _,
                                    blueprint_gate,
                                ) = candidate_view
                                tokens = candidate_tokens
                                blueprint_open = candidate_blueprint_open
                                card_panel_open = candidate_card_open
                                self.preferred_ui_region = candidate_region
                                break

                        self.interaction_probe_active = blueprint_open or card_panel_open

                        self.diagnostics.set(
                            ui_active_region=active_region,
                            ui_frame_size=f"{image.width}x{image.height}",
                            interaction_regions_attempted=", ".join(attempted_regions) or "none",
                            interaction_token_count=len(tokens),
                            interaction_ocr_ms=total_interaction_ms,
                            blueprint_droid_read="not recognized",
                            blueprint_droid_confidence=0.0,
                            card_droid_read="not recognized",
                            card_droid_confidence=0.0,
                            card_header_token_count=0,
                            card_panel_recognized=card_panel_open,
                            blueprint_recognized=blueprint_open,
                            interaction_fallback_probe=fallback_probe,
                        )
                        self.diagnostics.sample("interaction_ocr_sample", tokens)

                        now = time.monotonic()
                        spawn = None
                        spawn_scanned = False
                        if (
                            self.config["spawn_alerts_enabled"]
                            and priorities.scan_spawn
                            and not (blueprint_open or card_panel_open)
                            and now - self.last_spawn_scan_at >= 0.65
                        ):
                            spawn_scanned = True
                            self.last_spawn_scan_at = now
                            self.spawn_scan_count += 1
                            spawn_box = (
                                0, int(full_image.height * 0.34),
                                int(full_image.width * 0.65), int(full_image.height * 0.56),
                            )
                            spawn_tokens = read_region(
                                ocr,
                                full_image,
                                spawn_box,
                                max_width=1500,
                                grayscale=self.spawn_scan_count % 2 == 0,
                            )
                            spawn = high_value_spawn(
                                spawn_tokens,
                                full_image.width,
                                full_image.height,
                                str(self.config["spawn_alert_min_variant"]),
                                str(self.config["spawn_alert_min_rarity"]),
                            )
                        if spawn is not None or spawn_scanned:
                            (
                                self.last_spawn_signature,
                                self.spawn_absent_scans,
                                should_alert,
                            ) = update_spawn_presence(
                                self.last_spawn_signature,
                                self.spawn_absent_scans,
                                spawn,
                            )
                            if should_alert and spawn is not None:
                                self.events.put(("spawn_alert", spawn))
                        self.diagnostics.set(blueprint_recognized=blueprint_open, card_panel_recognized=card_panel_open)
                        droid, confidence, finish, rarity = None, 0.0, None, None
                        source = "blueprint" if blueprint_open else "card"
                        identity_rect = None
                        if blueprint_open:
                            identity_rect = (int(image.width * 0.03), int(image.height * 0.08),
                                             int(image.width * 0.70), int(image.height * 0.60))
                        elif card_panel_open:
                            identity_rect = card_header_rect(tokens, image.width, image.height)
                            if identity_rect:
                                self.card_scan_region = CardScanRegion(
                                    active_region, identity_rect,
                                    tuple(token for token in tokens if is_card_button_text(token.text)),
                                    card_controls_visual_evidence(full_image, image, active_region, tokens),
                                    evidence.captured_at,
                                )
                        if identity_rect:
                            self._scan_identity(ocr, full_image, image, active_region, identity_rect, tokens, evidence, source)
                        else:
                            self._update_advice(None, source=source, evidence=evidence)
                            self.diagnostics.set(monitor_phase="scan complete")
                    elif image is None:
                        self.card_scan_region = None
                        self._clear_advice()
                except Exception as exc:
                    detail = f"{type(exc).__name__}: {exc}"
                    self.diagnostics.set(last_error=detail, last_traceback=traceback.format_exc(limit=8).strip())
                    self.card_scan_region = None
                    self._clear_advice()
                    self.diagnostics.record(f"Monitor exception: {detail}")
                    self.events.put(("status", f"Monitor warning: {type(exc).__name__}"))
            else:
                self.card_scan_region = None
                self._clear_advice()
            self.stop_event.wait(0.25)

    def _capture_frames(self) -> None:
        """Capture once for all OCR workers to avoid competing screen grabs."""
        capture = GameCapture()
        try:
            while not self.stop_event.is_set():
                if not self.config["paused"]:
                    try:
                        image = capture.capture()
                        if image is not None:
                            self.diagnostics.set(
                                capture_active=True,
                                capture_reason="active",
                                last_capture_at=datetime.now().astimezone().isoformat(timespec="seconds"),
                                captured_frame_size=f"{image.width}x{image.height}",
                            )
                            self._publish_frame(image)
                        else:
                            self.diagnostics.set(capture_active=False, capture_reason="Fortnite not foreground or not visible")
                            self._publish_frame(None)
                    except Exception as exc:
                        detail = f"{type(exc).__name__}: {exc}"
                        self.diagnostics.set(capture_active=False, last_error=detail, last_traceback=traceback.format_exc(limit=8).strip())
                        self.diagnostics.record(f"Capture exception: {detail}")
                        self._publish_frame(None)
                        self.events.put(("status", f"Capture warning: {type(exc).__name__}"))
                self.stop_event.wait(float(self.config.get("interval_seconds", 1.25)))
        finally:
            capture.close()

    def _drain_events(self) -> None:
        try:
            while True:
                kind, payload = self.events.get_nowait()
                if kind == "overlay":
                    self.show_overlay(*payload)
                elif kind == "advice":
                    if self._evidence_is_current(payload.evidence):
                        age = time.monotonic() - payload.evidence.captured_at
                        lifetime = MAX_VERIFIED_ADVICE_AGE if payload.evidence.visual else MAX_ADVICE_AGE
                        self.show_overlay(payload.message, payload.color,
                                          max(1, int((lifetime - age) * 1000)),
                                          0.50 if payload.source == "blueprint" else 0.365,
                                          avoid_rects=tuple(patch.box for patch in payload.evidence.visual.patches)
                                              if payload.evidence.visual else ())
                        self.overlay_source = payload.source
                        self.displayed_advice = payload
                        self.diagnostics.set(advice_display_status="visible", advice_message=payload.message)
                    else:
                        self.diagnostics.set(advice_display_status="queued advice no longer current")
                elif kind == "advice_clear":
                    if self.overlay_source in ("card", "blueprint"):
                        if self.displayed_advice:
                            self._record_advice_validation(self.displayed_advice.evidence, "last_advice_clear")
                        self.overlay.withdraw()
                        self.overlay_source = None
                        self.displayed_advice = None
                        self.diagnostics.set(advice_display_status="cleared by recognition reset",
                                             last_advice_clear_reason="recognition reset")
                elif kind == "status":
                    self.status_var.set(str(payload))
                elif kind == "cycle":
                    cycle, completed = payload
                    self.cycle_var.set(cycle)
                    self.rb_var.set(completed)
                    active_cycle, active_rank = active_rebirth(cycle, completed)
                    self.status_var.set(f"Monitoring | Path {active_cycle}, working on RB{active_rank}")
                    self.render_requirements_overlay()
                    if self.sell_list_overlay.state() != "withdrawn":
                        self.render_sell_list_overlay()
                elif kind == "requirements_toggle":
                    self.toggle_requirements_overlay()
                elif kind == "sell_list_toggle":
                    self.toggle_sell_list_overlay()
                elif kind == "chip_cost_toggle":
                    self.toggle_chip_cost_overlay()
                elif kind == "inventory_show":
                    self.inventory_map.show()
                elif kind == "inventory_refresh":
                    self.inventory_map.refresh()
                elif kind == "overlay_reset":
                    self.reset_overlay_positions()
                elif kind == "diagnostics_copy":
                    self.copy_diagnostic_report()
                elif kind == "diagnostics_detailed":
                    self.diagnostics.enable_detailed(120)
                    self.status_var.set("Detailed diagnostics enabled for 2 minutes")
                    self.show_overlay("DETAILED DIAGNOSTICS: 2 MINUTES", "#59636e", 2200)
                elif kind == "spawn_alert":
                    self.show_spawn_alert(*payload)
                elif kind == "settings":
                    self.show_settings()
                elif kind == "exit":
                    self.shutdown()
                    return
                elif kind == "update_available":
                    self._offer_update(payload)
                elif kind == "update_error":
                    self.status_var.set(f"Update check failed: {payload}")
        except queue.Empty:
            pass
        except Exception as exc:
            detail = f"{type(exc).__name__}: {exc}"
            self.diagnostics.set(last_error=detail, last_traceback=traceback.format_exc(limit=8).strip())
            self.diagnostics.record(f"UI event exception: {detail}")
            self.status_var.set(f"UI warning: {type(exc).__name__}")
        finally:
            self._hide_expired_advice()
            if not self.stop_event.is_set():
                self.root.after(100, self._drain_events)

    def copy_diagnostic_report(self) -> None:
        try:
            report = self.diagnostics.report(__version__, self.config, game_window_rect())
            copy_text_to_clipboard(report)
            self.diagnostics.record(f"Diagnostic report copied ({len(report)} characters)")
            self.status_var.set("Diagnostic report copied to clipboard")
            self.show_overlay("DIAGNOSTIC REPORT COPIED", "#235ea8", 2200)
        except Exception as exc:
            detail = f"{type(exc).__name__}: {exc}"
            self.diagnostics.set(last_error=detail, last_traceback=traceback.format_exc(limit=8).strip())
            self.diagnostics.record(f"Diagnostic copy failed: {detail}")
            self.status_var.set(f"Diagnostic copy failed: {exc}")
            self.show_overlay("DIAGNOSTIC COPY FAILED", "#b4232f", 5000)

    def shutdown(self) -> None:
        self.stop_event.set()
        self.listener.stop()
        self.tray.stop()
        self.root.destroy()

    def run(self) -> None:
        self.tray.run_detached()
        self.listener.start()
        self.frame_worker.start()
        self.worker.start()
        self.root.after(100, self._drain_events)
        if self.config["automatic_updates"]:
            self.root.after(4000, self.check_updates)
        self.root.mainloop()

    def check_updates(self) -> None:
        self.status_var.set("Checking for updates...")
        def worker() -> None:
            try:
                info = check_for_update(__version__)
                self.events.put(("update_available", info))
            except Exception as exc:
                self.events.put(("update_error", str(exc)))
        threading.Thread(target=worker, name="update-check", daemon=True).start()

    def _offer_update(self, info) -> None:
        if info is None:
            self.status_var.set(f"Droid Advisor v{__version__} is up to date")
            return
        if not messagebox.askyesno(
            "Droid Advisor Update",
            f"Version {info.version} is available. Download and install it now?",
        ):
            self.status_var.set(f"Update {info.version} available")
            return
        self.status_var.set(f"Downloading update {info.version}...")
        def worker() -> None:
            try:
                installer = download_update(info)
                launch_installer(installer, info.sha256)
                self.events.put(("exit", None))
            except Exception as exc:
                self.events.put(("update_error", str(exc)))
        threading.Thread(target=worker, name="update-download", daemon=True).start()


def main() -> None:
    kernel32 = ctypes.windll.kernel32
    kernel32.CreateMutexW.restype = wintypes.HANDLE
    mutex = kernel32.CreateMutexW(None, False, "Local\\DroidAdvisorSingleInstance")
    if kernel32.GetLastError() == 183:  # ERROR_ALREADY_EXISTS
        root = tk.Tk()
        root.withdraw()
        from tkinter import messagebox
        messagebox.showinfo("Droid Advisor", "Droid Advisor is already running in the system tray.")
        root.destroy()
        kernel32.CloseHandle(mutex)
        return
    try:
        DroidAdvisorApp().run()
    finally:
        kernel32.CloseHandle(mutex)


if __name__ == "__main__":
    main()
