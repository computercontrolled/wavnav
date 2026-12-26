# WavNav — Hardware Sampler Kit Organizer

WavNav is a cross-platform desktop application (Tauri v2 · Rust + React/TypeScript) for browsing, flattening, auditioning, inspecting, and organizing WAV sample libraries into ready-to-load kit folders for hardware samplers.

## Key Features

- **Flatten Subfolders**: Toggle *Flatten Subfolders* on any folder to view all nested `.wav` files in one virtualized, searchable list with relative subfolder path badges.
- **WAV-First + Optional Multi-Format**: Focuses on `.wav` by default, with an optional toggle to include `.aiff`, `.flac`, and `.mp3` files (automatically converted to `.wav` on export). Ignores macOS `._*` and `.DS_Store` junk files.
- **Fast Header-Only Scanning + Local Cache**: Parallel Rust directory scanner reads audio headers without decoding full files and caches metadata by `(path, mtime, size)` for near-instant re-flattening across 10k–50k+ samples.
- **Rapid Keyboard Auditioning & Interactive Waveform**:
  - `↑` / `↓` — Navigate and auto-play samples (works in both Source Browser and Kit Builder)
  - `Space` — Play / Pause / Replay active sample
  - `L` — Toggle live Loop mode
  - `Enter` — Quick-add selected sample(s) to the active kit
  - `⌘F` / `Ctrl+F` — Focus instant filename/subfolder filter
  - `Esc` — Stop playback
  - Click anywhere on the bottom waveform display to seek instantaneously.
- **Multi-Tab Non-Destructive Kit Builder**:
  - Drag-and-drop single or multi-selected samples from the browser into staged kits; source files are never moved or modified.
  - Drag-to-reorder slots, inline rename exported filenames, automatic collision resolution, and optional `01_` numbering prefixes.
  - Open existing kit folders from disk to inspect, tweak, and re-export.
- **Customizable Sampler Profiles & On-Export Conversion**:
  - Ships with editable starter profiles (*Generic Copy As-Is*, *Standard 16-bit / 44.1 kHz*, *Elektron-style 16-bit / 48 kHz Mono*, *16-Pad SP-404 / MPC-style*, *Vintage / Lo-Fi 22.05 kHz 8.3*) plus custom profiles.
  - Non-blocking conversion badges (`24b → 16b`, `Stereo → Mono`, `FLAC → WAV`) and slot/size warnings.
  - Pure-Rust export pipeline: copies matching WAVs untouched, or resamples (`rubato` sinc), mixes channels, peak-normalizes, and writes 16-bit (TPDF dithered), 24-bit PCM, or 32-bit float WAVs.

## Running Locally

```bash
# Install frontend dependencies
npm install

# Run WavNav desktop app in development mode
npm run tauri dev

# Build production desktop bundle
npm run tauri build
```

## Running Tests

```bash
cargo test --manifest-path src-tauri/Cargo.toml
npm run build
```
