mod audio_player;
mod cache;
mod dsp;
mod exporter;
mod models;
mod scanner;
mod waveform;

use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use rayon::prelude::*;
use tauri::{AppHandle, Emitter, State};

use crate::audio_player::AudioPlayer;
use crate::cache::MetadataCache;
use crate::models::{
    AudioFileInfo, BpmEntry, BpmUpdateEvent, DirectoryEntry, ExportKitRequest, ExportKitResult,
    PlaybackStatus, ScanBatchEvent, WaveformData,
};
use crate::waveform::WaveformCache;

struct AppState {
    cache: Arc<MetadataCache>,
    waveforms: Arc<WaveformCache>,
    player: Arc<AudioPlayer>,
    active_cancel: Mutex<Option<Arc<AtomicBool>>>,
}

#[tauri::command]
fn get_default_roots() -> Vec<DirectoryEntry> {
    let mut roots = Vec::new();
    if let Some(home) = dirs::home_dir() {
        roots.push(DirectoryEntry {
            name: "Home".to_string(),
            path: home.to_string_lossy().to_string(),
            has_subdirs: true,
        });
    }
    if let Some(audio) = dirs::audio_dir() {
        if audio.exists() {
            roots.push(DirectoryEntry {
                name: "Music".to_string(),
                path: audio.to_string_lossy().to_string(),
                has_subdirs: true,
            });
        }
    }
    if let Some(desktop) = dirs::desktop_dir() {
        if desktop.exists() {
            roots.push(DirectoryEntry {
                name: "Desktop".to_string(),
                path: desktop.to_string_lossy().to_string(),
                has_subdirs: true,
            });
        }
    }
    if let Some(docs) = dirs::document_dir() {
        if docs.exists() {
            roots.push(DirectoryEntry {
                name: "Documents".to_string(),
                path: docs.to_string_lossy().to_string(),
                has_subdirs: true,
            });
        }
    }
    if let Some(dl) = dirs::download_dir() {
        if dl.exists() {
            roots.push(DirectoryEntry {
                name: "Downloads".to_string(),
                path: dl.to_string_lossy().to_string(),
                has_subdirs: true,
            });
        }
    }
    roots
}

#[tauri::command]
fn get_mounted_volumes() -> Vec<DirectoryEntry> {
    let mut volumes = Vec::new();

    #[cfg(target_os = "macos")]
    {
        if let Ok(read_dir) = std::fs::read_dir("/Volumes") {
            for entry in read_dir.flatten() {
                let path = entry.path();
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with('.') {
                    continue;
                }
                // Skip the root system volume symlink (e.g. "Macintosh HD" -> "/")
                if let Ok(link_target) = std::fs::read_link(&path) {
                    if link_target == Path::new("/") {
                        continue;
                    }
                }
                if !path.is_dir() {
                    continue;
                }
                // Verify we can actually read the mountpoint
                if std::fs::read_dir(&path).is_err() {
                    continue;
                }
                volumes.push(DirectoryEntry {
                    name,
                    path: path.to_string_lossy().to_string(),
                    has_subdirs: true,
                });
            }
        }
    }

    #[cfg(target_os = "linux")]
    {
        let mut bases = vec![std::path::PathBuf::from("/mnt")];
        if let Ok(user) = std::env::var("USER") {
            bases.push(std::path::PathBuf::from(format!("/media/{}", user)));
            bases.push(std::path::PathBuf::from(format!("/run/media/{}", user)));
        }
        for base in bases {
            if let Ok(read_dir) = std::fs::read_dir(base) {
                for entry in read_dir.flatten() {
                    let path = entry.path();
                    let name = entry.file_name().to_string_lossy().to_string();
                    if name.starts_with('.') || !path.is_dir() {
                        continue;
                    }
                    if std::fs::read_dir(&path).is_ok() {
                        volumes.push(DirectoryEntry {
                            name,
                            path: path.to_string_lossy().to_string(),
                            has_subdirs: true,
                        });
                    }
                }
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        for letter in b'A'..=b'Z' {
            let drive = format!("{}:\\", letter as char);
            if drive == "C:\\" {
                continue;
            }
            let path = Path::new(&drive);
            if path.exists() && path.is_dir() {
                volumes.push(DirectoryEntry {
                    name: format!("Drive ({}:)", letter as char),
                    path: drive,
                    has_subdirs: true,
                });
            }
        }
    }

    volumes.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    volumes
}

#[tauri::command]
fn list_subdirectories(path: String) -> Result<Vec<DirectoryEntry>, String> {
    scanner::list_subdirectories(&path)
}

#[tauri::command]
fn start_scan(
    app: AppHandle,
    state: State<'_, AppState>,
    dir_path: String,
    flatten: bool,
    include_other_formats: bool,
    scan_id: u64,
) -> Result<u64, String> {
    let root = Path::new(&dir_path);
    if !root.exists() || !root.is_dir() {
        return Err(format!("Folder does not exist: {}", dir_path));
    }

    // Cancel any running scan
    if let Ok(mut guard) = state.active_cancel.lock() {
        if let Some(prev) = guard.take() {
            prev.store(true, Ordering::Relaxed);
        }
    }

    let cancel = Arc::new(AtomicBool::new(false));
    if let Ok(mut guard) = state.active_cancel.lock() {
        *guard = Some(Arc::clone(&cancel));
    }

    let cache = Arc::clone(&state.cache);
    let root_buf = root.to_path_buf();

    std::thread::spawn(move || {
        let mut bpm_candidates: Vec<(String, f64)> = Vec::new();

        let (total, cancelled) = scanner::scan_directory_batched(
            &root_buf,
            flatten,
            include_other_formats,
            &cache,
            &cancel,
            |batch, scanned_count| {
                for f in &batch {
                    if f.error.is_none()
                        && f.bpm.is_none()
                        && !f.bpm_analyzed
                        && f.duration_secs >= 1.4
                    {
                        bpm_candidates.push((f.path.clone(), f.duration_secs));
                    }
                }
                let _ = app.emit(
                    "scan-batch",
                    ScanBatchEvent {
                        scan_id,
                        files: batch,
                        scanned_count,
                        done: false,
                        cancelled: false,
                    },
                );
            },
        );

        let _ = app.emit(
            "scan-batch",
            ScanBatchEvent {
                scan_id,
                files: Vec::new(),
                scanned_count: total,
                done: true,
                cancelled,
            },
        );

        // Phase 2: Background parallel audio BPM detection for unanalyzed loops (>= 1.4s)
        if !cancelled && !bpm_candidates.is_empty() {
            for chunk in bpm_candidates.chunks(24) {
                if cancel.load(Ordering::Relaxed) {
                    break;
                }
                let results: Vec<(String, Option<f32>, Option<String>)> = chunk
                    .par_iter()
                    .map(|(path, dur)| {
                        if cancel.load(Ordering::Relaxed) {
                            return (path.clone(), None, None);
                        }
                        let est = dsp::estimate_bpm_from_audio(Path::new(path), *dur);
                        let src = est.map(|_| "estimated".to_string());
                        (path.clone(), est, src)
                    })
                    .collect();

                if cancel.load(Ordering::Relaxed) {
                    break;
                }

                cache.update_bpm_batch(&results);

                let updates: Vec<BpmEntry> = results
                    .into_iter()
                    .filter(|(_, bpm, _)| bpm.is_some())
                    .map(|(path, bpm, bpm_source)| BpmEntry {
                        path,
                        bpm,
                        bpm_source,
                    })
                    .collect();

                if !updates.is_empty() {
                    let _ = app.emit("bpm-update", BpmUpdateEvent { scan_id, updates });
                }
            }
            cache.flush();
        }
    });

    Ok(scan_id)
}

#[tauri::command]
fn cancel_scan(state: State<'_, AppState>) {
    if let Ok(mut guard) = state.active_cancel.lock() {
        if let Some(prev) = guard.take() {
            prev.store(true, Ordering::Relaxed);
        }
    }
}

#[tauri::command]
fn load_existing_kit_folder(
    state: State<'_, AppState>,
    folder_path: String,
) -> Result<Vec<AudioFileInfo>, String> {
    let root = Path::new(&folder_path);
    if !root.exists() || !root.is_dir() {
        return Err(format!("Kit folder does not exist: {}", folder_path));
    }
    let cancel = Arc::new(AtomicBool::new(false));
    let mut files = Vec::new();
    scanner::scan_directory_batched(root, false, true, &state.cache, &cancel, |batch, _| {
        files.extend(batch);
    });
    Ok(files)
}

#[tauri::command]
async fn get_waveform(
    state: State<'_, AppState>,
    path: String,
    buckets: Option<usize>,
) -> Result<WaveformData, String> {
    let wf = Arc::clone(&state.waveforms);
    let n = buckets.unwrap_or(320);
    tauri::async_runtime::spawn_blocking(move || wf.get_or_compute(&path, n))
        .await
        .map_err(|e| format!("Waveform task failed: {}", e))?
}

#[tauri::command]
async fn detect_transients(
    path: String,
    max_slices: usize,
    sensitivity: f32,
) -> Result<Vec<f64>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        dsp::detect_transients(Path::new(&path), max_slices, sensitivity)
    })
    .await
    .map_err(|e| format!("Transient detection failed: {}", e))?
}

#[tauri::command]
fn play_audio(state: State<'_, AppState>, path: String, loop_enabled: bool, volume: f32) {
    state.player.play(path, loop_enabled, volume);
}

#[tauri::command]
fn play_audio_range(
    state: State<'_, AppState>,
    path: String,
    start_secs: f64,
    end_secs: f64,
    loop_enabled: bool,
    volume: f32,
) {
    state
        .player
        .play_range(path, start_secs, end_secs, loop_enabled, volume);
}

#[tauri::command]
fn toggle_pause_audio(state: State<'_, AppState>) {
    state.player.toggle_pause();
}

#[tauri::command]
fn stop_audio(state: State<'_, AppState>) {
    state.player.stop();
}

#[tauri::command]
fn seek_audio(state: State<'_, AppState>, position_secs: f64) {
    state.player.seek(position_secs);
}

#[tauri::command]
fn set_audio_loop(state: State<'_, AppState>, loop_enabled: bool) {
    state.player.set_loop(loop_enabled);
}

#[tauri::command]
fn set_audio_volume(state: State<'_, AppState>, volume: f32) {
    state.player.set_volume(volume);
}

#[tauri::command]
fn get_playback_status(state: State<'_, AppState>) -> PlaybackStatus {
    state.player.status()
}

#[tauri::command]
fn check_export_destination(destination_dir: String, kit_name: String) -> bool {
    exporter::check_destination_exists(&destination_dir, &kit_name)
}

#[tauri::command]
async fn export_kit(
    app: AppHandle,
    request: ExportKitRequest,
) -> Result<ExportKitResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        exporter::export_kit(&request, |evt| {
            let _ = app.emit("export-progress", evt);
        })
    })
    .await
    .map_err(|e| format!("Export task failed: {}", e))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state = AppState {
        cache: Arc::new(MetadataCache::load_default()),
        waveforms: Arc::new(WaveformCache::new()),
        player: Arc::new(AudioPlayer::new()),
        active_cancel: Mutex::new(None),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            get_default_roots,
            get_mounted_volumes,
            list_subdirectories,
            start_scan,
            cancel_scan,
            load_existing_kit_folder,
            get_waveform,
            detect_transients,
            play_audio,
            play_audio_range,
            toggle_pause_audio,
            stop_audio,
            seek_audio,
            set_audio_loop,
            set_audio_volume,
            get_playback_status,
            check_export_destination,
            export_kit,
        ])
        .run(tauri::generate_context!())
        .expect("error while running WavNav");
}
