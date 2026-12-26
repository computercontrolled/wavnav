use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::UNIX_EPOCH;

use rayon::prelude::*;
use symphonia::core::codecs::CODEC_TYPE_NULL;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;
use walkdir::WalkDir;

use crate::cache::MetadataCache;
use crate::dsp::parse_bpm_from_text;
use crate::models::{AudioFileInfo, DirectoryEntry};

const IGNORED_DIRS: &[&str] = &[
    ".git",
    ".Spotlight-V100",
    ".Trashes",
    ".fseventsd",
    "__MACOSX",
    "node_modules",
];

pub fn is_supported_audio(ext: &str, include_other_formats: bool) -> bool {
    if ext == "wav" {
        return true;
    }
    if include_other_formats {
        return matches!(ext, "aif" | "aiff" | "flac" | "mp3");
    }
    false
}

pub fn is_ignored_filename(name: &str) -> bool {
    name.starts_with("._") || name == ".DS_Store" || name.starts_with('.')
}

pub fn list_subdirectories(dir: &str) -> Result<Vec<DirectoryEntry>, String> {
    let root = Path::new(dir);
    if !root.exists() || !root.is_dir() {
        return Err(format!("Directory does not exist: {}", dir));
    }

    let read_dir = fs::read_dir(root).map_err(|e| format!("Failed to read directory: {}", e))?;
    let mut entries = Vec::new();

    for entry in read_dir.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || IGNORED_DIRS.contains(&name.as_str()) {
            continue;
        }
        let has_subdirs = fs::read_dir(&path)
            .ok()
            .map(|rd| {
                rd.flatten().any(|child| {
                    let cname = child.file_name().to_string_lossy().to_string();
                    child.path().is_dir()
                        && !cname.starts_with('.')
                        && !IGNORED_DIRS.contains(&cname.as_str())
                })
            })
            .unwrap_or(false);

        entries.push(DirectoryEntry {
            name,
            path: path.to_string_lossy().to_string(),
            has_subdirs,
        });
    }

    entries.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(entries)
}

pub fn collect_audio_paths(
    root_dir: &Path,
    flatten: bool,
    include_other_formats: bool,
    cancel: &AtomicBool,
) -> Vec<PathBuf> {
    let mut paths = Vec::new();
    let max_depth = if flatten { usize::MAX } else { 1 };

    let walker = WalkDir::new(root_dir)
        .max_depth(max_depth)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            let name = e.file_name().to_string_lossy();
            if e.file_type().is_dir() {
                !name.starts_with('.') && !IGNORED_DIRS.contains(&name.as_ref())
            } else {
                !is_ignored_filename(&name)
            }
        });

    for entry in walker.flatten() {
        if cancel.load(Ordering::Relaxed) {
            break;
        }
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();

        if is_supported_audio(&ext, include_other_formats) {
            paths.push(path.to_path_buf());
        }
    }

    paths.sort();
    paths
}

pub fn scan_directory_batched<F>(
    root_dir: &Path,
    flatten: bool,
    include_other_formats: bool,
    cache: &Arc<MetadataCache>,
    cancel: &Arc<AtomicBool>,
    mut on_batch: F,
) -> (usize, bool)
where
    F: FnMut(Vec<AudioFileInfo>, usize),
{
    let paths = collect_audio_paths(root_dir, flatten, include_other_formats, cancel);
    if cancel.load(Ordering::Relaxed) {
        return (0, true);
    }

    let mut total_scanned = 0usize;
    let chunk_size = 250;
    let mut newly_parsed = Vec::new();

    for chunk in paths.chunks(chunk_size) {
        if cancel.load(Ordering::Relaxed) {
            cache.insert_batch(&newly_parsed);
            cache.flush();
            return (total_scanned, true);
        }

        let results: Vec<(AudioFileInfo, bool)> = chunk
            .par_iter()
            .map(|path| inspect_audio_file_cached(path, root_dir, cache))
            .collect();

        let mut batch = Vec::with_capacity(results.len());
        for (info, from_cache) in results {
            if !from_cache {
                newly_parsed.push(info.clone());
            }
            batch.push(info);
        }

        total_scanned += batch.len();
        on_batch(batch, total_scanned);
    }

    if !newly_parsed.is_empty() {
        cache.insert_batch(&newly_parsed);
        cache.flush();
    }

    (total_scanned, cancel.load(Ordering::Relaxed))
}

pub fn inspect_audio_file_cached(
    path: &Path,
    root_dir: &Path,
    cache: &MetadataCache,
) -> (AudioFileInfo, bool) {
    let meta = fs::metadata(path).ok();
    let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
    let modified_ms = meta
        .as_ref()
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    let path_str = path.to_string_lossy().to_string();
    let relative_dir = compute_relative_dir(path, root_dir);

    if let Some(mut cached) = cache.get_if_fresh(&path_str, size_bytes, modified_ms) {
        cached.relative_dir = relative_dir;
        return (cached, true);
    }

    let info = inspect_audio_file(path, root_dir, size_bytes, modified_ms);
    (info, false)
}

pub fn inspect_single_file(path: &Path, root_dir: &Path) -> AudioFileInfo {
    let meta = fs::metadata(path).ok();
    let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);
    let modified_ms = meta
        .as_ref()
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    inspect_audio_file(path, root_dir, size_bytes, modified_ms)
}

fn compute_relative_dir(path: &Path, root_dir: &Path) -> String {
    let parent = match path.parent() {
        Some(p) => p,
        None => return String::new(),
    };
    match parent.strip_prefix(root_dir) {
        Ok(rel) => {
            let s = rel.to_string_lossy().to_string();
            s.replace('\\', "/")
        }
        Err(_) => String::new(),
    }
}

fn inspect_audio_file(
    path: &Path,
    root_dir: &Path,
    size_bytes: u64,
    modified_ms: u64,
) -> AudioFileInfo {
    let filename = path
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    let extension = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    let relative_dir = compute_relative_dir(path, root_dir);
    let path_str = path.to_string_lossy().to_string();

    if extension == "wav" {
        match parse_wav_headers(path, size_bytes) {
            Ok(parsed) => {
                let (bpm, bpm_source, bpm_analyzed) = if let Some(b) = parsed.bpm {
                    (Some(b), Some("metadata".to_string()), true)
                } else if let Some(b) = parse_bpm_from_text(&filename, &relative_dir) {
                    (Some(b), Some("filename".to_string()), true)
                } else {
                    (None, None, false)
                };
                return AudioFileInfo {
                    path: path_str,
                    filename,
                    relative_dir,
                    extension,
                    size_bytes,
                    modified_ms,
                    sample_rate: parsed.sample_rate,
                    bit_depth: parsed.bit_depth,
                    bit_rate_kbps: parsed.bit_rate_kbps,
                    channels: parsed.channels,
                    duration_secs: parsed.duration_secs,
                    encoding: parsed.encoding,
                    bpm,
                    bpm_source,
                    bpm_analyzed,
                    root_note: parsed.root_note,
                    has_loop: parsed.has_loop,
                    error: None,
                };
            }
            Err(_) => {
                // Fall through to symphonia probe in case of non-standard WAV wrapper
            }
        }
    }

    match probe_with_symphonia(path, &extension, size_bytes) {
        Ok(parsed) => {
            let (bpm, bpm_source, bpm_analyzed) =
                if let Some(b) = parse_bpm_from_text(&filename, &relative_dir) {
                    (Some(b), Some("filename".to_string()), true)
                } else {
                    (None, None, false)
                };
            AudioFileInfo {
                path: path_str,
                filename,
                relative_dir,
                extension,
                size_bytes,
                modified_ms,
                sample_rate: parsed.sample_rate,
                bit_depth: parsed.bit_depth,
                bit_rate_kbps: parsed.bit_rate_kbps,
                channels: parsed.channels,
                duration_secs: parsed.duration_secs,
                encoding: parsed.encoding,
                bpm,
                bpm_source,
                bpm_analyzed,
                root_note: None,
                has_loop: false,
                error: None,
            }
        }
        Err(err) => AudioFileInfo {
            path: path_str,
            filename,
            relative_dir,
            extension,
            size_bytes,
            modified_ms,
            sample_rate: 0,
            bit_depth: None,
            bit_rate_kbps: 0,
            channels: 0,
            duration_secs: 0.0,
            encoding: "Unknown".to_string(),
            bpm: None,
            bpm_source: None,
            bpm_analyzed: true,
            root_note: None,
            has_loop: false,
            error: Some(err),
        },
    }
}

struct ParsedAudioMeta {
    sample_rate: u32,
    bit_depth: Option<u16>,
    bit_rate_kbps: u32,
    channels: u16,
    duration_secs: f64,
    encoding: String,
    bpm: Option<f32>,
    root_note: Option<u8>,
    has_loop: bool,
}

/// Fast header-only RIFF/WAV parser (reads chunks without decoding sample data).
fn parse_wav_headers(path: &Path, size_bytes: u64) -> Result<ParsedAudioMeta, String> {
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    let mut header = [0u8; 12];
    file.read_exact(&mut header).map_err(|e| e.to_string())?;

    let is_riff = &header[0..4] == b"RIFF" || &header[0..4] == b"RF64";
    if !is_riff || &header[8..12] != b"WAVE" {
        return Err("Not a valid RIFF/WAVE file".to_string());
    }

    let mut format_tag: u16 = 0;
    let mut channels: u16 = 0;
    let mut sample_rate: u32 = 0;
    let mut byte_rate: u32 = 0;
    let mut block_align: u16 = 0;
    let mut bits_per_sample: u16 = 0;
    let mut valid_bits: Option<u16> = None;
    let mut subformat_tag: Option<u16> = None;
    let mut data_size: Option<u64> = None;
    let mut rf64_data_size: Option<u64> = None;
    let mut bpm: Option<f32> = None;
    let mut root_note: Option<u8> = None;
    let mut has_loop = false;
    let mut found_fmt = false;

    loop {
        let mut chunk_hdr = [0u8; 8];
        if file.read_exact(&mut chunk_hdr).is_err() {
            break;
        }
        let chunk_id = &chunk_hdr[0..4];
        let chunk_size = u32::from_le_bytes([
            chunk_hdr[4],
            chunk_hdr[5],
            chunk_hdr[6],
            chunk_hdr[7],
        ]) as u64;

        let chunk_start = file.stream_position().unwrap_or(0);

        match chunk_id {
            b"ds64" if chunk_size >= 16 => {
                let mut buf = [0u8; 24];
                let to_read = (chunk_size as usize).min(buf.len());
                if file.read_exact(&mut buf[..to_read]).is_ok() && to_read >= 16 {
                    rf64_data_size = Some(u64::from_le_bytes(buf[8..16].try_into().unwrap()));
                }
            }
            b"fmt " if chunk_size >= 16 => {
                let to_read = (chunk_size as usize).min(64);
                let mut buf = vec![0u8; to_read];
                file.read_exact(&mut buf).map_err(|e| e.to_string())?;
                format_tag = u16::from_le_bytes([buf[0], buf[1]]);
                channels = u16::from_le_bytes([buf[2], buf[3]]);
                sample_rate = u32::from_le_bytes([buf[4], buf[5], buf[6], buf[7]]);
                byte_rate = u32::from_le_bytes([buf[8], buf[9], buf[10], buf[11]]);
                block_align = u16::from_le_bytes([buf[12], buf[13]]);
                bits_per_sample = u16::from_le_bytes([buf[14], buf[15]]);
                if format_tag == 0xFFFE && to_read >= 26 {
                    let vb = u16::from_le_bytes([buf[18], buf[19]]);
                    if vb > 0 {
                        valid_bits = Some(vb);
                    }
                    subformat_tag = Some(u16::from_le_bytes([buf[24], buf[25]]));
                }
                found_fmt = true;
            }
            b"data" => {
                if chunk_size == 0xFFFF_FFFF {
                    data_size = rf64_data_size;
                } else {
                    data_size = Some(chunk_size);
                }
            }
            b"smpl" if chunk_size >= 36 => {
                let mut buf = [0u8; 36];
                if file.read_exact(&mut buf).is_ok() {
                    let unity = u32::from_le_bytes([buf[12], buf[13], buf[14], buf[15]]);
                    if unity <= 127 {
                        root_note = Some(unity as u8);
                    }
                    let num_loops = u32::from_le_bytes([buf[28], buf[29], buf[30], buf[31]]);
                    has_loop = num_loops > 0;
                }
            }
            b"acid" if chunk_size >= 24 => {
                let mut buf = [0u8; 24];
                if file.read_exact(&mut buf).is_ok() {
                    let tempo = f32::from_le_bytes([buf[20], buf[21], buf[22], buf[23]]);
                    if tempo.is_finite() && (20.0..=400.0).contains(&tempo) {
                        bpm = Some((tempo * 10.0).round() / 10.0);
                    }
                }
            }
            _ => {}
        }

        // Advance to next chunk (RIFF chunks are 2-byte aligned)
        let padded = chunk_size + (chunk_size % 2);
        let next_pos = chunk_start.saturating_add(padded);
        if next_pos >= size_bytes || file.seek(SeekFrom::Start(next_pos)).is_err() {
            break;
        }
    }

    if !found_fmt || sample_rate == 0 || channels == 0 {
        return Err("Missing or invalid WAV fmt chunk".to_string());
    }

    let effective_tag = if format_tag == 0xFFFE {
        subformat_tag.unwrap_or(1)
    } else {
        format_tag
    };

    let encoding = match effective_tag {
        1 => "PCM".to_string(),
        3 => "IEEE Float".to_string(),
        6 => "A-Law".to_string(),
        7 => "u-Law".to_string(),
        _ => format!("WAV (0x{:04X})", effective_tag),
    };

    let bit_depth = valid_bits.or_else(|| if bits_per_sample > 0 { Some(bits_per_sample) } else { None });
    let data_bytes = data_size.unwrap_or(0);

    let duration_secs = if block_align > 0 && data_bytes > 0 {
        (data_bytes as f64 / block_align as f64) / sample_rate as f64
    } else if byte_rate > 0 && data_bytes > 0 {
        data_bytes as f64 / byte_rate as f64
    } else {
        0.0
    };

    let bit_rate_kbps = if byte_rate > 0 {
        ((byte_rate as u64 * 8) / 1000) as u32
    } else if let Some(bd) = bit_depth {
        ((sample_rate as u64 * channels as u64 * bd as u64) / 1000) as u32
    } else {
        0
    };

    Ok(ParsedAudioMeta {
        sample_rate,
        bit_depth,
        bit_rate_kbps,
        channels,
        duration_secs,
        encoding,
        bpm,
        root_note,
        has_loop,
    })
}

fn probe_with_symphonia(
    path: &Path,
    extension: &str,
    size_bytes: u64,
) -> Result<ParsedAudioMeta, String> {
    let file = File::open(path).map_err(|e| format!("Open failed: {}", e))?;
    let mss = MediaSourceStream::new(Box::new(file), Default::default());

    let mut hint = Hint::new();
    if !extension.is_empty() {
        hint.with_extension(extension);
    }

    let probed = symphonia::default::get_probe()
        .format(
            &hint,
            mss,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        )
        .map_err(|e| format!("Unsupported or corrupt audio: {}", e))?;

    let track = probed
        .format
        .tracks()
        .iter()
        .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
        .ok_or_else(|| "No audio track found".to_string())?;

    let params = &track.codec_params;
    let sample_rate = params.sample_rate.unwrap_or(0);
    let channels = params
        .channels
        .map(|c| c.count() as u16)
        .unwrap_or(0);
    let bit_depth = params.bits_per_sample.map(|b| b as u16);

    let duration_secs = match (params.n_frames, params.sample_rate) {
        (Some(frames), Some(sr)) if sr > 0 => frames as f64 / sr as f64,
        _ => 0.0,
    };

    let bit_rate_kbps = if duration_secs > 0.0 {
        ((size_bytes as f64 * 8.0 / duration_secs) / 1000.0).round() as u32
    } else if let Some(bd) = bit_depth {
        ((sample_rate as u64 * channels as u64 * bd as u64) / 1000) as u32
    } else {
        0
    };

    let encoding = match extension {
        "flac" => "FLAC".to_string(),
        "mp3" => "MP3".to_string(),
        "aif" | "aiff" => "AIFF".to_string(),
        "wav" => "WAV".to_string(),
        other => other.to_uppercase(),
    };

    Ok(ParsedAudioMeta {
        sample_rate,
        bit_depth,
        bit_rate_kbps,
        channels,
        duration_secs,
        encoding,
        bpm: None,
        root_note: None,
        has_loop: false,
    })
}
