# WavNav — Hardware Sampler Kit Organizer

**WavNav** is a fast, cross-platform desktop application (built with **Tauri v2**, **Rust**, and **React/TypeScript**) designed for musicians and sound designers who organize `.wav` sample libraries into ready-to-load kit folders for hardware samplers—such as **Elektron** (Digitakt, Octatrack, Model:Samples, Analog Rytm), **Roland** (SP-404MKII, TR-8S), **Akai MPC**, **Polyend**, **Teenage Engineering**, and **Eurorack** samplers.

Browse deeply nested sample packs as one flat searchable list, audition sounds instantaneously with the keyboard, detect drum-loop tempos automatically, slice loops into up to 16 sampler pads with draggable start/end markers, and export format-converted kits straight to local folders or mounted SD cards—all without ever modifying your original sample library.

![WavNav Main Workspace](docs/screenshots/workspace.png)

---

## Table of Contents

1. [Overview & Key Capabilities](#overview--key-capabilities)
2. [Workspace Layout](#workspace-layout)
3. [User Guide](#user-guide)
   - [Browsing Folders, Pinned Libraries & External Drives](#1-browsing-folders-pinned-libraries--external-drives)
   - [Flattening Subfolders & Filtering Large Libraries](#2-flattening-subfolders--filtering-large-libraries)
   - [Tempo (BPM) Detection & Half/Double-Time Adjustments](#3-tempo-bpm-detection--halfdouble-time-adjustments)
   - [Rapid Auditioning & Interactive Waveform Inspector](#4-rapid-auditioning--interactive-waveform-inspector)
   - [Interactive Sample Slicer (1–16 Slices)](#5-interactive-sample-slicer-116-slices)
   - [Assembling Kits in the Multi-Tab Kit Builder](#6-assembling-kits-in-the-multi-tab-kit-builder)
   - [Sampler Profiles & Format Conversion Rules](#7-sampler-profiles--format-conversion-rules)
   - [Saving & Exporting Kits to Disk or SD Cards](#8-saving--exporting-kits-to-disk-or-sd-cards)
   - [Themes & Session Persistence](#9-themes--session-persistence)
4. [Keyboard Shortcuts](#keyboard-shortcuts)
5. [Installation, Building & Testing](#installation-building--testing)
6. [Architecture Overview](#architecture-overview)

---

## Overview & Key Capabilities

- **Flatten Subfolders**: Collapse an entire nested sample-pack hierarchy into a single virtualized, searchable table while preserving each file's relative subfolder path as a badge.
- **Fast Header-Only Scanning + Local Cache**: Parallel Rust directory scanning parses RIFF/WAV headers without decoding full audio files and caches metadata by `(path, mtime, size)` for near-instant re-flattening across 10,000–50,000+ samples.
- **WAV-First + Optional Multi-Format**: Focuses on `.wav` files by default, with a one-click `+ AIFF/FLAC/MP3` toggle that automatically converts non-WAV files to `.wav` on kit export. Automatically skips macOS `._*` resource forks and `.DS_Store` junk files.
- **Automatic Tempo (BPM) Detection**: Two-phase detection reads embedded WAV `acid` chunks and filename/folder tempo tags instantly, then analyzes rhythmic loops (`≥ 1.4s`) in the background with confidence gating so non-rhythmic pads and one-shots stay uncluttered.
- **Interactive Sample Slicer (1–16 Slices)**: Chop drum loops or long audio recordings into up to 16 regions using Equal Grid or Auto-Transient detection, drag independent green Start and amber End handles on a zoomable waveform, audition pads with your keyboard, and stage slices non-destructively into any kit.
- **Non-Destructive Multi-Tab Kit Builder**: Build multiple kits simultaneously, reorder slots, inline-rename files, auto-number (`01_`), resolve duplicate filename collisions automatically, and open existing kit folders to tweak and re-export.
- **Customizable Sampler Profiles & Pure-Rust Audio Conversion**: Copy matching WAVs untouched or convert on export with high-quality `rubato` sinc resampling, mono/stereo channel mixdown, peak normalization, 16-bit TPDF dithering, 24-bit PCM, or 32-bit float WAV output—plus filename sanitization and slot/size limit warnings.
- **Mounted External Drives in Sidebar**: Browse and export directly to SD cards, USB drives, and external sample SSDs listed automatically under **Locations → External Drives**.

---

## Workspace Layout

WavNav uses a single-window studio workspace divided into four zones:

1. **Top Header Bar**: App controls to **Browse Folder**, **Open Kit Folder**, open **Sampler Profiles**, and switch **Dark / Light / System** themes.
2. **Left Sidebar**: **Pinned Libraries**, quick OS **Locations** (`Home`, `Music`, `Desktop`, `Documents`, `Downloads`), and **External Drives** (mounted SD cards / USB volumes / external SSDs).
3. **Center Source Browser**: Path bar, **Flatten Subfolders** toggle, `+ AIFF/FLAC/MP3` toggle, instant search & spec filter bar, and a virtualized sortable sample table.
4. **Right Kit Builder**: Multi-tab staged kit organizer with Sampler Profile selector, slot/size counters, drag-and-drop reordering, conversion/slice badges, and **Save / Export Kit…**.
5. **Bottom Waveform & Audio Inspector Bar**: Monophonic playback transport, `Slice` button, click-to-seek waveform canvas, and detailed audio metadata readout (including interactive BPM `÷2`/`×2` controls).

---

## User Guide

### 1. Browsing Folders, Pinned Libraries & External Drives

- **Navigate the folder tree**: Click any folder in the left sidebar to scan and view its audio files. Click the chevron (`>`) beside a folder to expand its subdirectories lazily on demand.
- **Browse any folder on disk**: Click **Browse Folder** in the top header bar to open the native OS folder picker.
- **Pin favorite sample libraries**:
  - Click the `+` button next to **Pinned Libraries** to add a root directory, or hover over any folder in the sidebar (or click the pin icon in the browser toolbar) to pin/unpin it.
  - Pinned libraries persist across restarts so your go-to sample packs are always one click away.
- **External Drives & SD Cards**:
  - Any mounted external drive, USB stick, or sampler SD card appears automatically under **External Drives** inside **Locations**.
  - External drives refresh automatically whenever the WavNav window regains focus (e.g., right after plugging in an SD card), or you can click the refresh icon (`↻`) on the **Locations** header.

---

### 2. Flattening Subfolders & Filtering Large Libraries

Nested sample packs (e.g., `Pack/808s/Kicks/`, `Pack/909s/Hats/`, `Pack/Breaks/128bpm/`) normally force you to click into dozens of folders just to preview sounds.

- **Enable Flatten Subfolders**: Click the amber **Flatten Subfolders** toggle in the Source Browser toolbar. WavNav recursively walks every subdirectory inside the selected folder and displays all audio files in one unified list.
- **Subfolder Badges**: When flattened, a **Subfolder** column appears showing each file's relative directory path (e.g., `Breaks_Vinyl`, `808_Analog`) so you always know which pack or category a sample came from.
- **Include Non-WAV Formats**: Click **`+ AIFF/FLAC/MP3`** to include `.aif`, `.aiff`, `.flac`, and `.mp3` files alongside `.wav`. Non-WAV files are tagged with their format badge and automatically converted to `.wav` when exported in a kit.
- **Instant Search & Spec Filters**:
  - Press `⌘F` (macOS) / `Ctrl+F` (Windows/Linux) to filter by **filename or subfolder path** instantaneously.
  - Combine dropdown filters for **BPM Range** (`Has BPM`, `< 100`, `100–125`, `125–145`, `145+`), **Sample Rate** (`44.1 kHz`, `48 kHz`, `96 kHz`, `Other`), **Bit Depth** (`16-bit`, `24-bit`, `32-bit`), **Channels** (`Mono`, `Stereo`), and **Duration** (`One-shots < 2s`, `Short < 5s`, `Loops / Long ≥ 5s`).
  - Click any table column header (**Name**, **Subfolder**, **BPM**, **Rate**, **Bits**, **Bitrate**, **Ch**, **Len**, **Size**) to sort ascending or descending.
- **Cancelable Streaming Scans**: Large folders stream results into the virtualized table in batches so you can begin auditioning immediately, or click **Cancel** in the status pill at any time. Unreadable/corrupt audio files are flagged with a warning icon instead of halting the scan.

---

### 3. Tempo (BPM) Detection & Half/Double-Time Adjustments

WavNav automatically identifies tempos for drum loops and musical sequences using a fast two-phase pipeline:

1. **Instant Phase (during scan)**:
   - Reads embedded tempo metadata from WAV `acid` chunks (`metadata`).
   - Parses explicit tempo tags from filenames and subfolder paths such as `Amen_128bpm_Full.wav` or `Loops/124 BPM House/` (`filename`), without misreading drum machine model numbers like `808` or `909`.
2. **Background Audio Analysis Phase (cached)**:
   - For unlabelled audio files `≥ 1.4s`, a parallel Rust worker analyzes the percussive onset envelope via autocorrelation on the first ~14 seconds and snaps seamless loops to exact bar lengths.
   - **Confidence Gating**: Non-rhythmic pads, ambient drones, and short one-shots are filtered out automatically and display `—`.
   - Results are stored in WavNav's local metadata cache so subsequent scans of the same folder are instant.

**Reading & Adjusting BPM:**
- **Exact (`128`)**: Sourced from embedded WAV metadata, filename/folder tag, or a user adjustment.
- **Estimated (`~124`)**: Estimated from audio rhythmic analysis.
- **Half / Double-Time (`÷2` / `×2`)**: When a sample is selected, click **`÷2`** or **`×2`** directly on the BPM chip in the bottom Waveform Inspector to correct half-time/double-time interpretations (e.g., `170` ↔ `85` BPM). Adjustments are saved per file across sessions.

---

### 4. Rapid Auditioning & Interactive Waveform Inspector

The bottom **Waveform & Audio Inspector Bar** provides instant monophonic auditioning for both the Source Browser and the Kit Builder:

- **Auto-Play on Navigation**: With **Auto-Play** enabled, clicking a row or stepping through files with `↑` / `↓` immediately plays the sample and stops the previous one.
- **Transport Controls**:
  - **Play / Pause / Replay**: Click the amber play button or press `Space`.
  - **Stop**: Click the stop button or press `Esc`.
  - **Loop**: Toggle **Loop** (or press `L`) live—even mid-playback—without audio glitches.
  - **Volume**: Drag the master volume slider or click the speaker icon to mute/unmute.
- **Click-to-Scrub Waveform**: Click anywhere along the waveform canvas to seek instantaneously to that position. When auditioning a sliced item from the Kit Builder, the active slice window is highlighted in green on the waveform and playback stays strictly within that `[start, end]` range.
- **Detailed Metadata Readout**: Displays filename, relative subfolder, sample rate, bit depth & encoding (`PCM` / `IEEE Float` / `FLAC` / etc.), bit rate (`kbps`), channels, file size, BPM (with `÷2` / `×2`), plus embedded **MIDI Root Note** (e.g., `Root C2`) and **Loop Points** (`Loop Pts`) when present in WAV `smpl` chunks.

---

### 5. Interactive Sample Slicer (1–16 Slices)

Chop longer drum breaks, synth sequences, or vocal phrases into up to **16 individual slices** to match Akai MPC, Elektron, or Roland SP-404 pad banks.

![WavNav Sample Slicer Modal](docs/screenshots/slicer.png)

**Opening the Slicer:**
- Click the **`Slice`** button in the bottom Waveform Bar for the currently selected sample, **or**
- Hover over any row in the Source Browser and click its **scissors (`✂`)** icon, **or**
- Click the **scissors (`✂`)** icon on an existing sliced item in the Kit Builder to fine-tune its Start and End points.

**Slicing Controls:**
- **Equal Grid vs. Auto-Transients**:
  - **Equal Grid** divides the audio evenly into `N` equal slices—ideal for tempo-synced drum breaks.
  - **Auto-Transients** runs Rust percussive onset detection to snap slice starts automatically onto drum hits. Use the **Sens** (Sensitivity) slider to include quieter ghost notes or focus only on primary kicks and snares.
- **Slice Count (`1`–`16`)**: Click **`−`** / **`+`** to add or remove slices one at a time, or click the **`2`**, **`4`**, **`8`**, or **`16`** quick presets.
- **Dragging Start & End Points with the Mouse**:
  - Each slice displays a **green Start marker** (top-left flag) and an **amber End marker** (bottom-right flag).
  - Drag any Start or End line left or right with your mouse. As soon as you release the handle, WavNav automatically auditions that slice so you hear your exact edit immediately.
  - **Link Adjacent**: When enabled, dragging a shared boundary moves the End of slice `N` and Start of slice `N+1` together for gapless loop chops. Turn **Link Adjacent** off to trim slice tails independently and eliminate bleed before the next hit.
- **Zoom & Pan**: Scroll with your mouse wheel/trackpad over the waveform (or click the zoom **`+`** / **`−`** buttons) to zoom up to **`16×`** and use the pan bar underneath to inspect exact drum transients.
- **Clean Audio Export Options**:
  - **Zero-Cross**: Snaps exported slice boundaries to the nearest zero-amplitude crossing to prevent DC clicks.
  - **2ms Fade**: Applies a clean 2ms linear de-click fade-in and fade-out at slice boundaries on export.
- **Auditioning Slices**:
  - Click inside any slice region on the waveform, click pads **`01`–`16`** in the pad strip below the waveform, or trigger pads directly with your keyboard (**`1`–`8`** for slices 1–8, **`Q`–`I`** for slices 9–16). Press `Space` to replay the active slice or `Shift+Space` to hear the full sample.
- **Naming & Moving Slices to Kits**:
  - Edit the **Base Name** prefix to auto-name all slices cleanly (e.g., `Amen_128bpm_Full_01.wav` … `Amen_128bpm_Full_08.wav`), or click any slice name in the list to rename it individually.
  - Use the checkboxes (**Select All** / **None**) to pick only the hits you want, then click:
    - **`Add All N to Active Kit`** — stages all slices into the current kit tab.
    - **`Add Selected (K)`** — stages only checked slices into the current kit tab.
    - **`New Kit from Slices`** — creates a fresh Kit tab named after the sample and populates it with the checked slices.

> **Non-Destructive Virtual Slices**: Slices are staged virtually inside the Kit Builder—nothing is written to your source folders. Each sliced item shows a green range badge (e.g., `Slice 0.00s–0.47s`), plays only its `[start, end]` region when clicked, can be re-opened in the Slicer at any time, and is rendered into its own clean `.wav` file when you export the kit.

---

### 6. Assembling Kits in the Multi-Tab Kit Builder

- **Multi-Tab Workflow**: Click **`+`** in the top-right tab strip to open multiple kit tabs and build several sampler banks side by side.
- **Adding Samples**:
  - **Drag & drop** a single file or a multi-selection (`Shift+Click` range or `⌘/Ctrl+Click` toggle) from the Source Browser into the Kit Builder pane.
  - **Double-click** a row or press **`Enter`** while auditioning in the Source Browser to quick-add without touching the mouse.
  - Click the **`+`** icon on any browser row (or the bulk **"Add N to Active Kit"** banner when multiple rows are selected).
- **Organizing & Renaming**:
  - **Drag-to-reorder**: Grab any kit item (or its grip handle) to change slot order.
  - **Inline rename**: Double-click a filename in the kit (or click the pencil icon) to customize its exported filename.
  - **Auto-Numbering (`# 01_`)**: Toggle **`# 01_`** in the kit header to automatically prefix exported filenames with their slot index (`01_`, `02_`, …).
  - **Collision Resolution**: Adding identically named files from different flattened subfolders (e.g., two `Kick_01.wav` files) is allowed—WavNav automatically resolves collisions using parent folder hints or numeric suffixes (`_2`, `_3`) and marks them with a purple `Renamed (collision)` badge.
- **Non-Blocking Feedback Badges**: You can always drag any file into a kit. WavNav displays clear inline pills for pending export actions (`24b → 16b`, `44.1 kHz → 48 kHz`, `Stereo → Mono`, `FLAC → WAV`, `Slice 0.00s–0.47s`) and soft amber warnings if you exceed a profile's slot count or kit size guideline.
- **Open Existing Kit Folder**: Click **Open Kit Folder** in the top header bar to load an existing kit directory from disk or an SD card into a new editable Kit tab.

---

### 7. Sampler Profiles & Format Conversion Rules

Click **Sampler Profiles** in the top header bar (or the sliders icon inside the Kit Builder) to view, edit, duplicate, or create hardware profiles.

![WavNav Sampler Profiles Modal](docs/screenshots/profiles.png)

#### Built-In Starter Profiles

| Profile | Audio Conversion | Channels | Limits & Filename Rules |
| :--- | :--- | :--- | :--- |
| **Generic (Copy As-Is)** | Off (copies WAVs untouched) | Keep original | No limits |
| **Standard 16-bit / 44.1 kHz** | 16-bit PCM, 44.1 kHz | Keep original | ASCII-only filenames |
| **Elektron-style (16-bit / 48 kHz Mono)** | 16-bit PCM, 48 kHz | Mono downmix | 8-slot guideline, 64 MB warning, ASCII, max 32 chars |
| **16-Pad SP-404 / MPC-style** | 16-bit PCM, 48 kHz | Stereo | 16-slot guideline, ASCII, max 32 chars, `01_` auto-number |
| **Vintage / Lo-Fi (22.05 kHz Mono, 8.3)** | 16-bit PCM, 22.05 kHz, Norm `-0.5 dB` | Mono downmix | 16-slot guideline, 16 MB warning, ASCII, 8.3 (12-char) names |

#### Configurable Profile Options
- **Convert mismatched audio on export**: When checked, mismatched files are converted automatically during export. When unchecked, WAV files copy untouched and the target fields act as visual mismatch warnings only.
- **Sample Rate**: Keep Original, `22.05 kHz`, `32 kHz`, `44.1 kHz`, `48 kHz`, or `96 kHz`.
- **Bit Depth**: Keep Original, `16-bit PCM` (with subtle TPDF dithering), `24-bit PCM`, or `32-bit Float`.
- **Channels**: Keep Original, `Mono (downmix)`, or `Stereo`.
- **Peak Normalize**: Off, `-0.1 dBFS`, `-0.3 dBFS`, `-0.5 dBFS`, or `-1.0 dBFS`.
- **Slot / Pad Limit & Kit Size Warning (MB)**: Soft guidelines displayed in the Kit Builder header.
- **Filename Rules**: ASCII-only sanitization, max total filename length (including `.wav`, e.g., `12` for 8.3), and default `01_` auto-numbering.
- Click **New Profile** to create custom profiles, **Duplicate** to clone a starter preset, or **Reset Defaults** to restore built-in profiles without deleting your custom ones.

---

### 8. Saving & Exporting Kits to Disk or SD Cards

Click **Save / Export Kit…** in the bottom-right footer of the Kit Builder when your kit is ready.

![WavNav Export Kit Modal](docs/screenshots/export.png)

- **Kit Folder Name & Destination**: Confirm or edit the kit folder name and click **Browse…** to select any destination directory—including a mounted SD card (e.g., `/Volumes/SP404_SD/Kits`). WavNav remembers your last export destination.
- **Export Plan Preview**: Before writing anything to disk, inspect every file's resolved output filename and action badge:
  - **`Copy as-is`** — Bit-exact file copy (zero re-encoding).
  - **`Convert → WAV`** — Pure-Rust conversion (`symphonia` decode → channel mixdown → `rubato` Blackman-Harris sinc resampling → optional peak normalization → `hound` WAV write).
  - **`Slice → WAV`** — Extracts the virtual `[start, end]` slice with optional zero-crossing snap and 2ms de-click fade, then applies the active Sampler Profile conversion pipeline.
- **Existing Folder Conflict Handling**: If `<Destination>/<KitName>/` already exists, WavNav detects it automatically and lets you choose **Overwrite existing folder**, **Merge into existing folder**, or edit the kit name to save separately.
- **Source Safety**: Your original sample library files are never moved, overwritten, or modified.

---

### 9. Themes & Session Persistence

- **Themes**: Click the theme button in the top-right header to cycle between **Dark** (default studio palette), **Light**, and **System** (follows macOS/OS appearance).
- **Automatic Persistence**: WavNav saves your pinned library folders, custom/edited sampler profiles, unsaved open kit tabs (including staged virtual slices), BPM `÷2`/`×2` overrides, last export destination, theme, and playback preferences (`Auto-Play`, `Loop`, `Volume`) across restarts.
- **Metadata Cache**: Audio headers and detected BPMs are cached locally in your OS cache directory (`wavnav/metadata_cache_v2.json`), invalidated automatically whenever a file's size or modification timestamp changes.

---

## Keyboard Shortcuts

### Main Workspace

| Shortcut | Action |
| :--- | :--- |
| `↑` / `↓` | Move selection up/down in the active pane (Browser or Kit) and auto-play if enabled |
| `Space` | Play, pause, or replay the active sample (or active slice window) |
| `Enter` | Quick-add selected sample(s) from the Source Browser to the active kit |
| `L` | Toggle live Loop playback |
| `⌘F` / `Ctrl+F` | Focus the Source Browser search input |
| `Esc` | Stop playback (or close an open modal) |
| `Shift+Click` | Range-select multiple files in the Source Browser |
| `⌘+Click` / `Ctrl+Click` | Toggle individual files in a multi-selection |

### Sample Slicer Modal

| Shortcut | Action |
| :--- | :--- |
| `1`–`8` | Trigger & audition Slices `01`–`08` |
| `Q` `W` `E` `R` `T` `Y` `U` `I` | Trigger & audition Slices `09`–`16` |
| `Space` | Replay the currently selected slice |
| `Shift+Space` | Play the full source sample |
| Mouse Wheel / Trackpad | Zoom waveform in/out around cursor (horizontal swipe pans when zoomed) |
| `Esc` | Close the Sample Slicer |

---

## Installation, Building & Testing

### Prebuilt Releases (macOS & Windows)
Download the latest installer from the [GitHub Releases](https://github.com/computercontrolled/wavnav/releases) page:
- **macOS (Universal — Apple Silicon & Intel):** Open `WavNav_*_universal.dmg` and drag **WavNav** to Applications.
- **Windows (64-bit):** Run `WavNav_*_x64-setup.exe`.

> **Unsigned Release Notice:** Prebuilt releases are currently unsigned.
> - **macOS:** If Gatekeeper reports WavNav can't be opened or is damaged, run `xattr -cr /Applications/WavNav.app` in Terminal (or allow it under *System Settings → Privacy & Security*).
> - **Windows:** If SmartScreen appears, click **More info → Run anyway**.

### Prerequisites (Building from Source)
- **Node.js** (v18+ / npm)
- **Rust** toolchain (`rustc` & `cargo`)
- Platform Tauri v2 build prerequisites (on macOS: Xcode Command Line Tools)

### Run in Development Mode

```bash
npm install
npm run tauri dev
```

### Build a Standalone Desktop App (`.app` / `.dmg` / Installer)

```bash
npm run tauri build
```

### Run Tests & Verification

```bash
# Type-check and build the React/TypeScript frontend
npm run build

# Run Rust backend unit tests (scanning, WAV metadata, BPM, transients, slicing, export)
cargo test --manifest-path src-tauri/Cargo.toml
```

---

## Architecture Overview

```text
wavnav/
├── docs/screenshots/          # Documentation screenshots
├── src/                       # React + TypeScript frontend
│   ├── App.tsx                # Workspace state, keyboard nav, event listeners
│   ├── components/
│   │   ├── HeaderBar.tsx      # Top bar (Browse, Open Kit, Profiles, Theme)
│   │   ├── FolderSidebar.tsx  # Pinned libraries, Locations, External Drives tree
│   │   ├── SourceBrowser.tsx  # Flatten toggle, filters, BPM col, virtualized table
│   │   ├── KitBuilder.tsx     # Multi-tab staged kits, drag-reorder, badges
│   │   ├── WaveformBar.tsx    # Bottom waveform scrubber, transport, BPM ÷2/×2
│   │   ├── SlicerModal.tsx    # 1–16 interactive Sample Slicer & pad strip
│   │   ├── ProfileModal.tsx   # Built-in & custom sampler profile editor
│   │   └── ExportModal.tsx    # Destination picker, conflict handling, export progress
│   ├── constants/profiles.ts  # Curated built-in sampler profiles
│   ├── hooks/useTauriBackend.ts
│   ├── utils/                 # Formatting, profile analysis, collision & persistence
│   └── styles/app.css         # Studio Dark & Light theme design system
└── src-tauri/src/             # Rust backend (Tauri v2)
    ├── lib.rs                 # Tauri commands, volume listing, streaming events
    ├── scanner.rs             # Parallel header-only WAV/audio walker & parser
    ├── dsp.rs                 # Filename/audio BPM detector, transients, zero-crossing
    ├── cache.rs               # Local (path, mtime, size) metadata & BPM cache
    ├── waveform.rs            # Symphonia decoder & cached waveform peak generator
    ├── audio_player.rs        # Dedicated rodio playback thread with range & loop support
    ├── exporter.rs            # Pure-Rust slice/resample/mix/normalize/dither WAV exporter
    └── models.rs              # Shared serde data models
```
