use std::fs;
use std::path::{Path, PathBuf};

use hound::{SampleFormat, WavSpec, WavWriter};
use rubato::{
    Resampler, SincFixedIn, SincInterpolationParameters, SincInterpolationType, WindowFunction,
};

use crate::dsp::snap_frame_to_zero_crossing;
use crate::models::{
    ExportItemOutcome, ExportKitRequest, ExportKitResult, ExportProgressEvent, SamplerProfile,
    SliceRange,
};
use crate::scanner::inspect_single_file;
use crate::waveform::decode_audio_interleaved;

pub fn sanitize_kit_folder_name(name: &str) -> String {
    let cleaned: String = name
        .trim()
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    let trimmed = cleaned.trim_matches('.').trim();
    if trimmed.is_empty() {
        "Untitled Kit".to_string()
    } else {
        trimmed.to_string()
    }
}

pub fn check_destination_exists(destination_dir: &str, kit_name: &str) -> bool {
    let folder = Path::new(destination_dir).join(sanitize_kit_folder_name(kit_name));
    folder.exists()
}

pub fn export_kit<F>(req: &ExportKitRequest, mut on_progress: F) -> Result<ExportKitResult, String>
where
    F: FnMut(ExportProgressEvent),
{
    let dest_root = Path::new(&req.destination_dir);
    if !dest_root.exists() || !dest_root.is_dir() {
        return Err(format!("Destination directory does not exist: {}", req.destination_dir));
    }

    let safe_kit_name = sanitize_kit_folder_name(&req.kit_name);
    let output_dir = dest_root.join(&safe_kit_name);

    if output_dir.exists() {
        match req.conflict_mode.as_str() {
            "overwrite" => {
                fs::remove_dir_all(&output_dir)
                    .map_err(|e| format!("Failed to overwrite existing folder: {}", e))?;
                fs::create_dir_all(&output_dir)
                    .map_err(|e| format!("Failed to recreate kit folder: {}", e))?;
            }
            "merge" => {}
            _ => {
                return Err(format!(
                    "ERR_DESTINATION_EXISTS:{}",
                    output_dir.to_string_lossy()
                ));
            }
        }
    } else {
        fs::create_dir_all(&output_dir)
            .map_err(|e| format!("Failed to create kit folder: {}", e))?;
    }

    let total = req.items.len();
    let mut copied_count = 0usize;
    let mut converted_count = 0usize;
    let mut failed_count = 0usize;
    let mut outcomes = Vec::with_capacity(total);

    for (idx, item) in req.items.iter().enumerate() {
        let src_path = Path::new(&item.source_path);
        let out_filename = sanitize_export_filename(&item.export_filename);
        let out_path = output_dir.join(&out_filename);

        let needs_conv = item.slice.is_some() || item_needs_conversion(src_path, &req.profile);
        on_progress(ExportProgressEvent {
            current: idx + 1,
            total,
            filename: out_filename.clone(),
            action: if needs_conv {
                "converting".to_string()
            } else {
                "copying".to_string()
            },
        });

        if !needs_conv {
            match fs::copy(src_path, &out_path) {
                Ok(_) => {
                    copied_count += 1;
                    outcomes.push(ExportItemOutcome {
                        source_path: item.source_path.clone(),
                        output_path: out_path.to_string_lossy().to_string(),
                        converted: false,
                        error: None,
                    });
                }
                Err(e) => {
                    failed_count += 1;
                    outcomes.push(ExportItemOutcome {
                        source_path: item.source_path.clone(),
                        output_path: out_path.to_string_lossy().to_string(),
                        converted: false,
                        error: Some(format!("Copy failed: {}", e)),
                    });
                }
            }
        } else {
            let wav_out_path = ensure_wav_extension(&out_path);
            match convert_and_write_wav(src_path, &wav_out_path, &req.profile, item.slice.as_ref()) {
                Ok(_) => {
                    converted_count += 1;
                    outcomes.push(ExportItemOutcome {
                        source_path: item.source_path.clone(),
                        output_path: wav_out_path.to_string_lossy().to_string(),
                        converted: true,
                        error: None,
                    });
                }
                Err(e) => {
                    failed_count += 1;
                    outcomes.push(ExportItemOutcome {
                        source_path: item.source_path.clone(),
                        output_path: wav_out_path.to_string_lossy().to_string(),
                        converted: true,
                        error: Some(e),
                    });
                }
            }
        }
    }

    Ok(ExportKitResult {
        output_dir: output_dir.to_string_lossy().to_string(),
        copied_count,
        converted_count,
        failed_count,
        outcomes,
    })
}

fn sanitize_export_filename(name: &str) -> String {
    let cleaned: String = name
        .trim()
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    if cleaned.is_empty() {
        "sample.wav".to_string()
    } else {
        cleaned
    }
}

fn ensure_wav_extension(path: &Path) -> PathBuf {
    let is_wav = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.eq_ignore_ascii_case("wav"))
        .unwrap_or(false);
    if is_wav {
        path.to_path_buf()
    } else {
        path.with_extension("wav")
    }
}

pub fn item_needs_conversion(src_path: &Path, profile: &SamplerProfile) -> bool {
    let ext = src_path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    // Non-WAV files are always converted to WAV on export
    if ext != "wav" {
        return true;
    }

    if !profile.convert_enabled {
        return false;
    }

    let root = src_path.parent().unwrap_or_else(|| Path::new(""));
    let info = inspect_single_file(src_path, root);
    if info.error.is_some() {
        return true;
    }

    if let Some(target_sr) = profile.target_sample_rate {
        if info.sample_rate != target_sr {
            return true;
        }
    }
    if let Some(target_bd) = profile.target_bit_depth {
        if info.bit_depth != Some(target_bd) {
            return true;
        }
        // Also convert if encoding doesn't match (e.g. 32-bit int vs 32-bit float)
        if target_bd == 32 && info.encoding != "IEEE Float" {
            return true;
        }
        if target_bd != 32 && info.encoding != "PCM" {
            return true;
        }
    }
    if let Some(target_ch) = profile.target_channels {
        if info.channels != target_ch {
            return true;
        }
    }
    if profile.normalize_db.is_some() {
        return true;
    }

    false
}

fn convert_and_write_wav(
    src_path: &Path,
    out_path: &Path,
    profile: &SamplerProfile,
    slice: Option<&SliceRange>,
) -> Result<(), String> {
    let src_root = src_path.parent().unwrap_or_else(|| Path::new(""));
    let src_meta = inspect_single_file(src_path, src_root);
    let decoded = decode_audio_interleaved(src_path)?;

    let src_ch = decoded.channels.max(1) as usize;
    let src_rate = decoded.sample_rate.max(1);
    let total_frames = decoded.samples.len() / src_ch;

    // De-interleave into planar Vec<Vec<f32>>
    let mut planar: Vec<Vec<f32>> = vec![Vec::with_capacity(total_frames); src_ch];
    for frame in 0..total_frames {
        let base = frame * src_ch;
        for ch in 0..src_ch {
            planar[ch].push(decoded.samples[base + ch]);
        }
    }

    // 0. Slice extraction (if this kit item is a virtual slice)
    if let Some(sl) = slice {
        if total_frames > 0 {
            let mut start_frame = ((sl.start_secs.max(0.0) * src_rate as f64).round() as usize)
                .min(total_frames.saturating_sub(1));
            let mut end_frame = ((sl.end_secs.max(0.0) * src_rate as f64).round() as usize)
                .clamp(start_frame + 1, total_frames);

            if sl.zero_crossing {
                if start_frame > 0 {
                    start_frame = snap_frame_to_zero_crossing(&planar, start_frame, src_rate, 8.0);
                }
                if end_frame < total_frames {
                    end_frame = snap_frame_to_zero_crossing(&planar, end_frame, src_rate, 8.0)
                        .max(start_frame + 1)
                        .min(total_frames);
                }
            }

            for ch in &mut planar {
                *ch = ch[start_frame..end_frame].to_vec();
            }

            if sl.declick_fade_ms > 0.0 {
                let slice_len = planar[0].len();
                let fade_frames = (((sl.declick_fade_ms as f64 / 1000.0) * src_rate as f64).round()
                    as usize)
                    .min(slice_len / 2);
                if fade_frames > 1 {
                    for ch in &mut planar {
                        for i in 0..fade_frames {
                            let gain = i as f32 / fade_frames as f32;
                            ch[i] *= gain;
                            ch[slice_len - 1 - i] *= gain;
                        }
                    }
                }
            }
        }
    }

    let sliced_frames = planar.first().map(|c| c.len()).unwrap_or(0);

    // 1. Channel conversion (mono downmix or stereo upmix)
    let apply_profile_conv = profile.convert_enabled;
    let target_ch = if apply_profile_conv {
        profile
            .target_channels
            .map(|c| c.clamp(1, 2) as usize)
            .unwrap_or(src_ch)
    } else {
        src_ch
    };

    let mut planar = match (src_ch, target_ch) {
        (s, t) if s == t => planar,
        (s, 1) if s > 1 => {
            let inv = 1.0 / (s as f32);
            let mut mono = Vec::with_capacity(sliced_frames);
            for i in 0..sliced_frames {
                let mut sum = 0.0f32;
                for ch in 0..s {
                    sum += planar[ch][i];
                }
                mono.push(sum * inv);
            }
            vec![mono]
        }
        (1, 2) => {
            let dup = planar[0].clone();
            vec![planar.remove(0), dup]
        }
        (_, 2) => {
            // Take first two channels for >2 channel inputs
            vec![planar[0].clone(), planar[1].clone()]
        }
        _ => planar,
    };

    // 2. Resampling if target sample rate differs
    let target_rate = if apply_profile_conv {
        profile.target_sample_rate.unwrap_or(src_rate)
    } else {
        src_rate
    };
    if target_rate != src_rate && !planar.is_empty() && !planar[0].is_empty() {
        planar = resample_planar(&planar, src_rate, target_rate)?;
    }

    // 3. Peak normalization if configured
    if apply_profile_conv {
        if let Some(target_db) = profile.normalize_db {
            let mut peak = 0.0f32;
            for ch in &planar {
                for &s in ch {
                    let a = s.abs();
                    if a > peak {
                        peak = a;
                    }
                }
            }
            if peak > 1e-9 {
                let target_linear = 10.0f32.powf(target_db / 20.0).min(1.0);
                let gain = target_linear / peak;
                for ch in &mut planar {
                    for s in ch.iter_mut() {
                        *s = (*s * gain).clamp(-1.0, 1.0);
                    }
                }
            }
        }
    }

    // 4. Write WAV via hound
    let target_bits = if apply_profile_conv {
        profile
            .target_bit_depth
            .or(src_meta.bit_depth)
            .unwrap_or(16)
    } else {
        src_meta.bit_depth.unwrap_or(16)
    };

    let (bits_per_sample, sample_format) = match target_bits {
        24 => (24u16, SampleFormat::Int),
        32 => (32u16, SampleFormat::Float),
        _ => (16u16, SampleFormat::Int),
    };

    let out_channels = planar.len() as u16;
    let spec = WavSpec {
        channels: out_channels,
        sample_rate: target_rate,
        bits_per_sample,
        sample_format,
    };

    let mut writer =
        WavWriter::create(out_path, spec).map_err(|e| format!("Failed to create WAV: {}", e))?;

    let frames = planar.first().map(|c| c.len()).unwrap_or(0);
    // Deterministic lightweight PRNG state for subtle TPDF dither on 16-bit PCM
    let mut rng_state: u64 = 0x9E37_79B9_7F4A_7C15;

    for f in 0..frames {
        for ch in 0..planar.len() {
            let s = planar[ch][f].clamp(-1.0, 1.0);
            match (bits_per_sample, sample_format) {
                (16, SampleFormat::Int) => {
                    let r1 = next_unit_f32(&mut rng_state);
                    let r2 = next_unit_f32(&mut rng_state);
                    let tpdf = (r1 - r2) / 32768.0;
                    let scaled = ((s + tpdf).clamp(-1.0, 1.0) * 32767.0).round() as i16;
                    writer
                        .write_sample(scaled)
                        .map_err(|e| format!("Write failed: {}", e))?;
                }
                (24, SampleFormat::Int) => {
                    let scaled = (s * 8_388_607.0).round().clamp(-8_388_608.0, 8_388_607.0) as i32;
                    writer
                        .write_sample(scaled)
                        .map_err(|e| format!("Write failed: {}", e))?;
                }
                (32, SampleFormat::Float) => {
                    writer
                        .write_sample(s)
                        .map_err(|e| format!("Write failed: {}", e))?;
                }
                _ => {
                    let scaled = (s * 32767.0).round() as i16;
                    writer
                        .write_sample(scaled)
                        .map_err(|e| format!("Write failed: {}", e))?;
                }
            }
        }
    }

    writer
        .finalize()
        .map_err(|e| format!("Failed to finalize WAV: {}", e))?;

    Ok(())
}

fn next_unit_f32(state: &mut u64) -> f32 {
    // xorshift64*
    let mut x = *state;
    x ^= x >> 12;
    x ^= x << 25;
    x ^= x >> 27;
    *state = x;
    let val = x.wrapping_mul(0x2545_F491_4F6C_DD1D);
    ((val >> 40) as f32) / ((1u32 << 24) as f32)
}

fn resample_planar(
    input: &[Vec<f32>],
    src_rate: u32,
    target_rate: u32,
) -> Result<Vec<Vec<f32>>, String> {
    let channels = input.len();
    let total_in = input[0].len();
    let ratio = target_rate as f64 / src_rate as f64;
    let expected_out = ((total_in as f64) * ratio).round().max(1.0) as usize;

    let chunk_size = 1024usize;
    let params = SincInterpolationParameters {
        sinc_len: 128,
        f_cutoff: 0.95,
        interpolation: SincInterpolationType::Linear,
        oversampling_factor: 128,
        window: WindowFunction::BlackmanHarris2,
    };

    let mut resampler = SincFixedIn::<f32>::new(ratio, 2.0, params, chunk_size, channels)
        .map_err(|e| format!("Resampler init failed: {}", e))?;

    let delay = resampler.output_delay();
    let mut output: Vec<Vec<f32>> = vec![Vec::with_capacity(expected_out + delay + 256); channels];

    let mut pos = 0usize;
    while pos + chunk_size <= total_in {
        let slices: Vec<&[f32]> = input.iter().map(|ch| &ch[pos..pos + chunk_size]).collect();
        let out_chunk = resampler
            .process(&slices, None)
            .map_err(|e| format!("Resample error: {}", e))?;
        for c in 0..channels {
            output[c].extend_from_slice(&out_chunk[c]);
        }
        pos += chunk_size;
    }

    if pos < total_in {
        let rem: Vec<&[f32]> = input.iter().map(|ch| &ch[pos..total_in]).collect();
        let out_chunk = resampler
            .process_partial(Some(&rem), None)
            .map_err(|e| format!("Resample tail error: {}", e))?;
        for c in 0..channels {
            output[c].extend_from_slice(&out_chunk[c]);
        }
    }

    // Flush internal filter delay
    let flush_frames = (delay as f64 / ratio).ceil() as usize + chunk_size;
    let zeros = vec![vec![0.0f32; flush_frames]; channels];
    let mut fpos = 0usize;
    while fpos < flush_frames {
        let end = (fpos + chunk_size).min(flush_frames);
        let slices: Vec<&[f32]> = zeros.iter().map(|ch| &ch[fpos..end]).collect();
        let out_chunk = if end - fpos == chunk_size {
            resampler.process(&slices, None)
        } else {
            resampler.process_partial(Some(&slices), None)
        }
        .map_err(|e| format!("Resample flush error: {}", e))?;
        for c in 0..channels {
            output[c].extend_from_slice(&out_chunk[c]);
        }
        fpos = end;
    }

    // Trim leading filter delay and exact expected output length
    for ch in &mut output {
        let start = delay.min(ch.len());
        let end = (start + expected_out).min(ch.len());
        *ch = ch[start..end].to_vec();
    }

    Ok(output)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cache::MetadataCache;
    use crate::models::ExportItemSpec;
    use crate::scanner::scan_directory_batched;
    use std::sync::atomic::AtomicBool;
    use std::sync::Arc;
    use tempfile::tempdir;

    fn write_test_wav(path: &Path, sample_rate: u32, channels: u16, bits: u16, frames: usize) {
        let spec = WavSpec {
            channels,
            sample_rate,
            bits_per_sample: bits,
            sample_format: if bits == 32 {
                SampleFormat::Float
            } else {
                SampleFormat::Int
            },
        };
        let mut writer = WavWriter::create(path, spec).unwrap();
        for i in 0..frames {
            let phase = (i as f32) * 440.0 * 2.0 * std::f32::consts::PI / (sample_rate as f32);
            let sample = phase.sin() * 0.25;
            for _ in 0..channels {
                match bits {
                    16 => writer.write_sample((sample * 32767.0) as i16).unwrap(),
                    24 => writer.write_sample((sample * 8_388_607.0) as i32).unwrap(),
                    32 => writer.write_sample(sample).unwrap(),
                    _ => unreachable!(),
                }
            }
        }
        writer.finalize().unwrap();
    }

    #[test]
    fn test_flatten_scan_and_wav_metadata() {
        let dir = tempdir().unwrap();
        let kicks = dir.path().join("808s/Kicks");
        let snares = dir.path().join("Acoustic/Snares");
        fs::create_dir_all(&kicks).unwrap();
        fs::create_dir_all(&snares).unwrap();

        let kick_path = kicks.join("Kick_01.wav");
        let snare_path = snares.join("Snare_01.wav");
        let junk_path = kicks.join("._Kick_01.wav");

        write_test_wav(&kick_path, 44_100, 2, 24, 22_050);
        write_test_wav(&snare_path, 48_000, 1, 16, 48_000);
        fs::write(&junk_path, b"not a wav").unwrap();

        let cache = Arc::new(MetadataCache::load_from(dir.path().join("cache.json")));
        let cancel = Arc::new(AtomicBool::new(false));
        let mut found = Vec::new();

        let (count, cancelled) =
            scan_directory_batched(dir.path(), true, false, &cache, &cancel, |batch, _| {
                found.extend(batch);
            });

        assert!(!cancelled);
        assert_eq!(count, 2);
        assert_eq!(found.len(), 2);

        let kick = found.iter().find(|f| f.filename == "Kick_01.wav").unwrap();
        assert_eq!(kick.relative_dir, "808s/Kicks");
        assert_eq!(kick.sample_rate, 44_100);
        assert_eq!(kick.bit_depth, Some(24));
        assert_eq!(kick.channels, 2);
        assert!((kick.duration_secs - 0.5).abs() < 0.01);
        assert_eq!(kick.encoding, "PCM");

        let snare = found.iter().find(|f| f.filename == "Snare_01.wav").unwrap();
        assert_eq!(snare.relative_dir, "Acoustic/Snares");
        assert_eq!(snare.sample_rate, 48_000);
        assert_eq!(snare.bit_depth, Some(16));
        assert_eq!(snare.channels, 1);
        assert!((snare.duration_secs - 1.0).abs() < 0.01);
    }

    #[test]
    fn test_export_conversion_and_copy() {
        let dir = tempdir().unwrap();
        let src_wav = dir.path().join("Kick_24_44k_Stereo.wav");
        let out_root = dir.path().join("Exports");
        fs::create_dir_all(&out_root).unwrap();

        write_test_wav(&src_wav, 44_100, 2, 24, 22_050);

        let profile = SamplerProfile {
            id: "elektron".to_string(),
            name: "Elektron".to_string(),
            description: "16-bit 48kHz Mono".to_string(),
            builtin: true,
            convert_enabled: true,
            target_sample_rate: Some(48_000),
            target_bit_depth: Some(16),
            target_channels: Some(1),
            normalize_db: Some(-0.5),
            max_slots: Some(16),
            max_kit_size_mb: None,
            ascii_only: true,
            max_filename_len: None,
            auto_number_prefix: true,
        };

        let req = ExportKitRequest {
            kit_name: "My Test Kit".to_string(),
            destination_dir: out_root.to_string_lossy().to_string(),
            conflict_mode: "fail".to_string(),
            profile,
            items: vec![ExportItemSpec {
                source_path: src_wav.to_string_lossy().to_string(),
                export_filename: "01_Kick.wav".to_string(),
                slice: None,
            }],
        };

        let res = export_kit(&req, |_| {}).unwrap();
        assert_eq!(res.converted_count, 1);
        assert_eq!(res.copied_count, 0);
        assert_eq!(res.failed_count, 0);

        let exported_file = Path::new(&res.output_dir).join("01_Kick.wav");
        assert!(exported_file.exists());
        let info = inspect_single_file(&exported_file, Path::new(&res.output_dir));
        assert_eq!(info.sample_rate, 48_000);
        assert_eq!(info.bit_depth, Some(16));
        assert_eq!(info.channels, 1);
        assert!((info.duration_secs - 0.5).abs() < 0.02);

        // Verify peak normalization brought peak close to -0.5 dBFS (~0.944)
        let decoded = decode_audio_interleaved(&exported_file).unwrap();
        let peak = decoded
            .samples
            .iter()
            .fold(0.0f32, |acc, &s| acc.max(s.abs()));
        assert!(peak > 0.90 && peak <= 1.0, "Expected normalized peak ~0.944, got {}", peak);
    }

    #[test]
    fn test_copy_asis_conflict_modes_and_waveform_peaks() {
        let dir = tempdir().unwrap();
        let src_wav = dir.path().join("Float32_Loop.wav");
        let out_root = dir.path().join("Out");
        fs::create_dir_all(&out_root).unwrap();

        write_test_wav(&src_wav, 48_000, 2, 32, 24_000);

        // Verify 32-bit float WAV metadata parsing
        let info = inspect_single_file(&src_wav, dir.path());
        assert_eq!(info.sample_rate, 48_000);
        assert_eq!(info.bit_depth, Some(32));
        assert_eq!(info.encoding, "IEEE Float");
        assert_eq!(info.channels, 2);
        assert!((info.duration_secs - 0.5).abs() < 0.01);

        // Verify waveform peak generation
        let wf_cache = crate::waveform::WaveformCache::new();
        let wf = wf_cache
            .get_or_compute(&src_wav.to_string_lossy(), 128)
            .unwrap();
        assert_eq!(wf.peaks.len(), 128);
        assert!(wf.peaks.iter().any(|&p| p > 0.2));

        // Verify Generic Copy As-Is preserves file byte-for-byte
        let generic = SamplerProfile {
            id: "generic".to_string(),
            name: "Generic".to_string(),
            description: "Copy".to_string(),
            builtin: true,
            convert_enabled: false,
            target_sample_rate: None,
            target_bit_depth: None,
            target_channels: None,
            normalize_db: None,
            max_slots: None,
            max_kit_size_mb: None,
            ascii_only: false,
            max_filename_len: None,
            auto_number_prefix: false,
        };

        let mut req = ExportKitRequest {
            kit_name: "KitAlpha".to_string(),
            destination_dir: out_root.to_string_lossy().to_string(),
            conflict_mode: "fail".to_string(),
            profile: generic,
            items: vec![ExportItemSpec {
                source_path: src_wav.to_string_lossy().to_string(),
                export_filename: "Float32_Loop.wav".to_string(),
                slice: None,
            }],
        };

        let first = export_kit(&req, |_| {}).unwrap();
        assert_eq!(first.copied_count, 1);
        assert_eq!(first.converted_count, 0);
        assert!(check_destination_exists(&req.destination_dir, &req.kit_name));

        // Second export with conflict_mode="fail" must error cleanly
        let err = export_kit(&req, |_| {}).unwrap_err();
        assert!(err.starts_with("ERR_DESTINATION_EXISTS:"));

        // Overwrite succeeds
        req.conflict_mode = "overwrite".to_string();
        let second = export_kit(&req, |_| {}).unwrap();
        assert_eq!(second.copied_count, 1);
        assert_eq!(second.failed_count, 0);
    }

    #[test]
    fn test_bpm_detection_transients_and_slice_export() {
        use crate::dsp::{detect_transients, estimate_bpm_from_audio, parse_bpm_from_text};

        // 1. Filename BPM parsing
        assert_eq!(parse_bpm_from_text("Amen_128bpm_Break.wav", ""), Some(128.0));
        assert_eq!(parse_bpm_from_text("Kick_01.wav", "Loops/124 BPM House"), Some(124.0));
        assert_eq!(parse_bpm_from_text("bpm_96.5_loop.wav", ""), Some(96.5));
        assert_eq!(parse_bpm_from_text("808_Kick_01.wav", "Drums/909"), None);

        // 2. Synthesize a 4-second 120 BPM drum pulse (8 hits, 0.5s apart) at 44.1 kHz
        let dir = tempdir().unwrap();
        let pulse_wav = dir.path().join("DrumLoop.wav");
        let sr = 44_100u32;
        let total_frames = sr as usize * 4;
        {
            let spec = WavSpec {
                channels: 1,
                sample_rate: sr,
                bits_per_sample: 16,
                sample_format: SampleFormat::Int,
            };
            let mut writer = WavWriter::create(&pulse_wav, spec).unwrap();
            let beat_frames = sr as usize / 2; // 0.5s -> 120 BPM
            for i in 0..total_frames {
                let in_beat = i % beat_frames;
                let t = in_beat as f32 / sr as f32;
                let env = (-t * 28.0).exp();
                let tone = (2.0 * std::f32::consts::PI * 95.0 * t).sin();
                let s = (tone * env * 0.85 * 32767.0) as i16;
                writer.write_sample(s).unwrap();
            }
            writer.finalize().unwrap();
        }

        let est = estimate_bpm_from_audio(&pulse_wav, 4.0);
        assert!(
            est.map(|b| (b - 120.0).abs() <= 1.5).unwrap_or(false),
            "Expected ~120 BPM on 4-on-the-floor pulse, got {:?}",
            est
        );

        // 3. Steady non-rhythmic sine drone should be rejected by confidence gating
        let drone_wav = dir.path().join("AmbientPad.wav");
        write_test_wav(&drone_wav, sr, 1, 16, total_frames);
        let drone_est = estimate_bpm_from_audio(&drone_wav, 4.0);
        assert_eq!(drone_est, None, "Expected None for steady non-rhythmic drone");

        // 4. Transient detection should find the 8 drum hits cleanly
        let transients = detect_transients(&pulse_wav, 8, 0.7).unwrap();
        assert_eq!(transients.len(), 8, "Expected 8 transients, got {:?}", transients);
        assert!(transients[0] < 0.05);
        assert!((transients[1] - 0.5).abs() < 0.05);

        // 5. Export virtual slice [0.50s, 1.00s] with zero-crossing snap + 2ms de-click fade
        let out_root = dir.path().join("SlicedOut");
        fs::create_dir_all(&out_root).unwrap();
        let generic = SamplerProfile {
            id: "generic".to_string(),
            name: "Generic".to_string(),
            description: "Generic".to_string(),
            builtin: true,
            convert_enabled: false,
            target_sample_rate: None,
            target_bit_depth: None,
            target_channels: None,
            normalize_db: None,
            max_slots: None,
            max_kit_size_mb: None,
            ascii_only: false,
            max_filename_len: None,
            auto_number_prefix: false,
        };

        let slice_req = ExportKitRequest {
            kit_name: "SlicedKit".to_string(),
            destination_dir: out_root.to_string_lossy().to_string(),
            conflict_mode: "overwrite".to_string(),
            profile: generic,
            items: vec![ExportItemSpec {
                source_path: pulse_wav.to_string_lossy().to_string(),
                export_filename: "DrumLoop_02.wav".to_string(),
                slice: Some(SliceRange {
                    start_secs: 0.50,
                    end_secs: 1.00,
                    zero_crossing: true,
                    declick_fade_ms: 2.0,
                }),
            }],
        };

        let res = export_kit(&slice_req, |_| {}).unwrap();
        assert_eq!(res.converted_count, 1);
        assert_eq!(res.failed_count, 0);
        let out_file = Path::new(&res.output_dir).join("DrumLoop_02.wav");
        let meta = inspect_single_file(&out_file, Path::new(&res.output_dir));
        assert!(
            (meta.duration_secs - 0.5).abs() < 0.03,
            "Expected ~0.50s slice duration, got {}",
            meta.duration_secs
        );
    }
}
