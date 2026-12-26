use std::fs::File;
use std::path::Path;

use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{DecoderOptions, CODEC_TYPE_NULL};
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

/// Parse an explicit BPM tag from filename or subfolder path.
/// Matches patterns like "128bpm", "128_BPM", "128 BPM", "bpm128", "bpm_124.5", "120.0bpm".
/// Avoids false positives on bare numbers like "808", "909", "01", or sample rates.
pub fn parse_bpm_from_text(filename: &str, relative_dir: &str) -> Option<f32> {
    if let Some(bpm) = parse_bpm_single(filename) {
        return Some(bpm);
    }
    if !relative_dir.is_empty() {
        return parse_bpm_single(relative_dir);
    }
    None
}

fn parse_bpm_single(text: &str) -> Option<f32> {
    let lower = text.to_ascii_lowercase();
    let bytes = lower.as_bytes();
    let len = bytes.len();

    let mut i = 0usize;
    while i + 3 <= len {
        if &bytes[i..i + 3] == b"bpm" {
            // Check number immediately BEFORE "bpm" (skipping optional spaces / _ / -)
            let mut end = i;
            while end > 0 && matches!(bytes[end - 1], b' ' | b'_' | b'-') {
                end -= 1;
            }
            let mut start = end;
            while start > 0 && (bytes[start - 1].is_ascii_digit() || bytes[start - 1] == b'.') {
                start -= 1;
            }
            if start < end {
                // Make sure preceding char isn't alphanumeric
                let valid_left = start == 0 || !bytes[start - 1].is_ascii_alphanumeric();
                if valid_left {
                    if let Ok(val) = lower[start..end].parse::<f32>() {
                        if (45.0..=240.0).contains(&val) {
                            return Some((val * 10.0).round() / 10.0);
                        }
                    }
                }
            }

            // Otherwise check number immediately AFTER "bpm" (skipping optional spaces / _ / -)
            let mut a_start = i + 3;
            while a_start < len && matches!(bytes[a_start], b' ' | b'_' | b'-') {
                a_start += 1;
            }
            let mut a_end = a_start;
            while a_end < len && (bytes[a_end].is_ascii_digit() || bytes[a_end] == b'.') {
                a_end += 1;
            }
            if a_start < a_end {
                let valid_right = a_end == len || !bytes[a_end].is_ascii_alphanumeric();
                if valid_right {
                    if let Ok(val) = lower[a_start..a_end].parse::<f32>() {
                        if (45.0..=240.0).contains(&val) {
                            return Some((val * 10.0).round() / 10.0);
                        }
                    }
                }
            }

            i += 3;
        } else {
            i += 1;
        }
    }

    None
}

/// Fast partial mono decode of up to `max_secs` seconds for tempo/onset analysis.
fn decode_mono_prefix(path: &Path, max_secs: f64) -> Result<(Vec<f32>, u32, f64), String> {
    let file = File::open(path).map_err(|e| format!("Failed to open {}: {}", path.display(), e))?;
    let mss = MediaSourceStream::new(Box::new(file), Default::default());

    let mut hint = Hint::new();
    if let Some(ext) = path.extension().and_then(|s| s.to_str()) {
        hint.with_extension(&ext.to_ascii_lowercase());
    }

    let probed = symphonia::default::get_probe()
        .format(
            &hint,
            mss,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        )
        .map_err(|e| format!("Failed to probe: {}", e))?;

    let mut format = probed.format;
    let track = format
        .tracks()
        .iter()
        .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
        .ok_or_else(|| "No audio track".to_string())?;

    let track_id = track.id;
    let mut sample_rate = track.codec_params.sample_rate.unwrap_or(44_100);
    let total_duration = match (track.codec_params.n_frames, track.codec_params.sample_rate) {
        (Some(n), Some(sr)) if sr > 0 => n as f64 / sr as f64,
        _ => 0.0,
    };

    let mut decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .map_err(|e| format!("Decoder init failed: {}", e))?;

    let max_frames = if max_secs > 0.0 {
        (max_secs * sample_rate as f64) as usize
    } else {
        usize::MAX
    };
    let mut mono = Vec::with_capacity(max_frames.min(48_000 * 16));

    loop {
        if mono.len() >= max_frames {
            break;
        }
        let packet = match format.next_packet() {
            Ok(p) => p,
            Err(SymphoniaError::IoError(err))
                if err.kind() == std::io::ErrorKind::UnexpectedEof =>
            {
                break;
            }
            Err(SymphoniaError::ResetRequired) => {
                decoder.reset();
                continue;
            }
            Err(_) => break,
        };

        if packet.track_id() != track_id {
            continue;
        }

        if let Ok(decoded) = decoder.decode(&packet) {
            let spec = *decoded.spec();
            sample_rate = spec.rate.max(1);
            let ch = spec.channels.count().max(1);
            let mut buf = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
            buf.copy_interleaved_ref(decoded);
            let samples = buf.samples();
            let frames = samples.len() / ch;
            let inv = 1.0 / ch as f32;

            for f in 0..frames {
                if mono.len() >= max_frames {
                    break;
                }
                let base = f * ch;
                let mut sum = 0.0f32;
                for c in 0..ch {
                    sum += samples[base + c];
                }
                mono.push(sum * inv);
            }
        }
    }

    let dur = if total_duration > 0.0 {
        total_duration
    } else {
        mono.len() as f64 / sample_rate.max(1) as f64
    };

    Ok((mono, sample_rate, dur))
}

/// Estimates tempo (BPM) for rhythmic drum loops / sequences using an adaptive
/// onset-strength envelope and autocorrelation with confidence gating.
/// Returns `None` for non-rhythmic pads, drones, or clips without clear pulse.
pub fn estimate_bpm_from_audio(path: &Path, known_duration_secs: f64) -> Option<f32> {
    let (mono, sample_rate, probed_dur) = decode_mono_prefix(path, 14.0).ok()?;
    let duration_secs = if known_duration_secs > 0.0 {
        known_duration_secs
    } else {
        probed_dur
    };

    if duration_secs < 1.4 || mono.len() < (sample_rate as usize) {
        return None;
    }

    // Compute short-time RMS energy envelope at ~100 Hz (10ms hop, 20ms window)
    let hop = ((sample_rate as f64) * 0.010).round().max(64.0) as usize;
    let win = hop * 2;
    if mono.len() <= win + hop * 16 {
        return None;
    }

    let env_rate = sample_rate as f64 / hop as f64;
    let num_frames = (mono.len() - win) / hop;
    let mut energies = Vec::with_capacity(num_frames);

    for i in 0..num_frames {
        let start = i * hop;
        let slice = &mono[start..start + win];
        let mut sq = 0.0f32;
        for &s in slice {
            sq += s * s;
        }
        let rms = (sq / win as f32).sqrt();
        // Log compression emphasizes percussive attacks across dynamic ranges
        energies.push((1.0 + 100.0 * rms).ln());
    }

    // Half-wave rectified first difference (onset strength)
    let mut onsets = vec![0.0f32; energies.len()];
    for i in 1..energies.len() {
        let diff = energies[i] - energies[i - 1];
        if diff > 0.0 {
            onsets[i] = diff;
        }
    }

    // Adaptive local mean subtraction to reject steady drones / swells
    let smooth_radius = (env_rate * 0.12).round() as usize;
    let mut novelty = vec![0.0f32; onsets.len()];
    let mut active_peaks = 0usize;
    let mut max_nov = 0.0f32;
    let mut sum_nov = 0.0f32;

    for i in 0..onsets.len() {
        let lo = i.saturating_sub(smooth_radius);
        let hi = (i + smooth_radius + 1).min(onsets.len());
        let local_mean: f32 = onsets[lo..hi].iter().sum::<f32>() / (hi - lo) as f32;
        let val = (onsets[i] - local_mean * 1.15).max(0.0);
        novelty[i] = val;
        if val > max_nov {
            max_nov = val;
        }
        sum_nov += val;
    }

    if max_nov < 0.04 || sum_nov <= 1e-6 {
        return None;
    }

    // Count clear percussive peaks (at least 3 distinct onsets needed for a loop)
    let peak_thresh = max_nov * 0.25;
    let min_peak_gap = (env_rate * 0.08) as usize;
    let mut last_pk = 0usize;
    for i in 1..novelty.len().saturating_sub(1) {
        if novelty[i] > peak_thresh
            && novelty[i] >= novelty[i - 1]
            && novelty[i] > novelty[i + 1]
            && (active_peaks == 0 || i - last_pk >= min_peak_gap)
        {
            active_peaks += 1;
            last_pk = i;
        }
    }
    if active_peaks < 3 {
        return None;
    }

    // Autocorrelation over beat periods corresponding to 68..=185 BPM
    let min_bpm = 68.0f64;
    let max_bpm = 185.0f64;
    let min_lag = ((60.0 / max_bpm) * env_rate).floor().max(10.0) as usize;
    let max_lag = ((60.0 / min_bpm) * env_rate)
        .ceil()
        .min((novelty.len() / 2) as f64) as usize;

    if max_lag <= min_lag + 2 {
        return None;
    }

    let mut raw_scores = Vec::with_capacity(max_lag - min_lag + 1);
    let mut weighted_best_score = 0.0f64;
    let mut best_lag = min_lag;
    let mut raw_best = 0.0f64;
    let mut raw_sum = 0.0f64;

    for lag in min_lag..=max_lag {
        let count = novelty.len() - lag;
        let mut corr = 0.0f64;
        for i in 0..count {
            corr += (novelty[i] as f64) * (novelty[i + lag] as f64);
        }
        let norm_corr = corr / count as f64;

        // Add harmonic reinforcement at 2x lag (2-beat / bar correlation) if available
        let mut harmonic = norm_corr;
        if lag * 2 < novelty.len() {
            let c2 = novelty.len() - lag * 2;
            let mut corr2 = 0.0f64;
            for i in 0..c2 {
                corr2 += (novelty[i] as f64) * (novelty[i + lag * 2] as f64);
            }
            harmonic += 0.5 * (corr2 / c2 as f64);
        }

        raw_scores.push(harmonic);
        raw_sum += harmonic;
        if harmonic > raw_best {
            raw_best = harmonic;
        }

        // Gentle musical tempo prior centered around 120 BPM
        let bpm = (60.0 * env_rate) / lag as f64;
        let prior = (-0.5 * ((bpm / 120.0).log2() / 0.65).powi(2)).exp();
        let weighted = harmonic * (0.75 + 0.25 * prior);

        if weighted > weighted_best_score {
            weighted_best_score = weighted;
            best_lag = lag;
        }
    }

    let raw_mean = raw_sum / raw_scores.len().max(1) as f64;
    if raw_mean <= 1e-9 {
        return None;
    }

    // Confidence gating: strong periodic pulse has autocorrelation peak well above background mean
    let confidence_ratio = raw_best / raw_mean;
    if confidence_ratio < 1.85 {
        return None;
    }

    // Parabolic refinement around best_lag using raw_scores
    let idx = best_lag - min_lag;
    let refined_lag = if idx > 0 && idx + 1 < raw_scores.len() {
        let y0 = raw_scores[idx - 1];
        let y1 = raw_scores[idx];
        let y2 = raw_scores[idx + 1];
        let denom = y0 - 2.0 * y1 + y2;
        if denom.abs() > 1e-12 {
            let delta = (0.5 * (y0 - y2) / denom).clamp(-0.5, 0.5);
            best_lag as f64 + delta
        } else {
            best_lag as f64
        }
    } else {
        best_lag as f64
    };

    let mut est_bpm = (60.0 * env_rate) / refined_lag;

    // Seamless loop bar-length snapping: if duration matches 2/4/8/16/32 beats within 2.5%, snap!
    if duration_secs <= 20.0 {
        let mut best_snap: Option<(f64, f64)> = None;
        for &beats in &[2.0, 4.0, 8.0, 16.0, 32.0] {
            let loop_bpm = 60.0 * beats / duration_secs;
            if (65.0..=190.0).contains(&loop_bpm) {
                let rel_err = ((loop_bpm - est_bpm) / est_bpm).abs();
                if rel_err < 0.028 {
                    if best_snap.map(|(_, e)| rel_err < e).unwrap_or(true) {
                        best_snap = Some((loop_bpm, rel_err));
                    }
                }
            }
        }
        if let Some((snapped, _)) = best_snap {
            est_bpm = snapped;
        }
    }

    // Round to nearest 0.5 BPM for clean hardware sampler readability
    let rounded = (est_bpm * 2.0).round() / 2.0;
    Some(rounded as f32)
}

/// Detects up to `max_slices` (1..=16) drum hit / transient start positions in seconds.
/// `sensitivity` is in `0.0..=1.0` (higher = detects quieter hits).
pub fn detect_transients(
    path: &Path,
    max_slices: usize,
    sensitivity: f32,
) -> Result<Vec<f64>, String> {
    let target_count = max_slices.clamp(1, 16);
    let sens = sensitivity.clamp(0.0, 1.0);
    let (mono, sample_rate, duration_secs) = decode_mono_prefix(path, 0.0)?;

    if mono.is_empty() || duration_secs <= 0.0 {
        return Ok(vec![0.0]);
    }

    if target_count == 1 {
        return Ok(vec![0.0]);
    }

    // 5ms hop, 10ms window for crisp drum transient precision
    let hop = ((sample_rate as f64) * 0.005).round().max(32.0) as usize;
    let win = hop * 2;
    if mono.len() <= win + hop * 4 {
        return Ok(equal_divisions(duration_secs, target_count));
    }

    let num_frames = (mono.len() - win) / hop;
    let mut energies = Vec::with_capacity(num_frames);
    for i in 0..num_frames {
        let start = i * hop;
        let slice = &mono[start..start + win];
        let mut sq = 0.0f32;
        for &s in slice {
            sq += s * s;
        }
        let rms = (sq / win as f32).sqrt();
        energies.push((1.0 + 150.0 * rms).ln());
    }

    let mut onset = vec![0.0f32; num_frames];
    let mut max_onset = 0.0f32;
    for i in 1..num_frames {
        let d = (energies[i] - energies[i - 1]).max(0.0);
        onset[i] = d;
        if d > max_onset {
            max_onset = d;
        }
    }

    if max_onset <= 1e-6 {
        return Ok(equal_divisions(duration_secs, target_count));
    }

    // Adaptive threshold driven by sensitivity: sens=1.0 -> low threshold (0.06), sens=0.0 -> high (0.45)
    let threshold = max_onset * (0.45 - 0.39 * sens);
    let min_gap_frames = ((0.045 * sample_rate as f64) / hop as f64).round().max(4.0) as usize;

    // Collect candidate local peaks (time_secs, strength)
    let mut peaks: Vec<(usize, f32)> = Vec::new();
    for i in 1..num_frames.saturating_sub(1) {
        if onset[i] >= threshold && onset[i] >= onset[i - 1] && onset[i] > onset[i + 1] {
            if let Some(last) = peaks.last_mut() {
                if i - last.0 < min_gap_frames {
                    if onset[i] > last.1 {
                        *last = (i, onset[i]);
                    }
                    continue;
                }
            }
            peaks.push((i, onset[i]));
        }
    }

    // Always include start of audio (or first sound) as anchor 0.0
    let mut selected_times: Vec<f64> = Vec::new();

    // Sort candidate peaks by strength descending and pick top hits
    peaks.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));

    // Reserve slot 1 for 0.0 unless the strongest peak is already right at the start (< 35ms)
    let has_start_peak = peaks
        .iter()
        .take(target_count)
        .any(|(idx, _)| (*idx * hop) as f64 / sample_rate as f64 <= 0.035);

    let take_n = if has_start_peak {
        target_count
    } else {
        selected_times.push(0.0);
        target_count.saturating_sub(1)
    };

    for &(idx, _) in peaks.iter().take(take_n) {
        // Back off half a hop so the transient attack isn't clipped
        let sample_pos = idx.saturating_mul(hop).saturating_sub(hop / 2);
        let t = (sample_pos as f64 / sample_rate as f64).clamp(0.0, duration_secs);
        selected_times.push(t);
    }

    selected_times.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    selected_times.dedup_by(|a, b| (*a - *b).abs() < 0.02);

    if selected_times.is_empty() {
        selected_times.push(0.0);
    }

    Ok(selected_times)
}

fn equal_divisions(duration_secs: f64, count: usize) -> Vec<f64> {
    (0..count)
        .map(|i| (i as f64 / count as f64) * duration_secs)
        .collect()
}

/// Finds the nearest zero-crossing frame within `±search_ms` around `target_frame`
/// in planar audio so slice boundaries don't click.
pub fn snap_frame_to_zero_crossing(
    planar: &[Vec<f32>],
    target_frame: usize,
    sample_rate: u32,
    search_ms: f64,
) -> usize {
    if planar.is_empty() || planar[0].len() < 3 {
        return target_frame;
    }
    let total = planar[0].len();
    let clamped = target_frame.min(total - 1);
    let radius = ((search_ms / 1000.0) * sample_rate as f64).round() as usize;
    let lo = clamped.saturating_sub(radius).max(1);
    let hi = (clamped + radius).min(total - 1);

    let sample_at = |idx: usize| -> f32 {
        let mut s = 0.0f32;
        for ch in planar {
            s += ch[idx];
        }
        s / planar.len() as f32
    };

    let mut best_frame = clamped;
    let mut best_dist = usize::MAX;

    for i in lo..=hi {
        let prev = sample_at(i - 1);
        let curr = sample_at(i);
        if (prev <= 0.0 && curr >= 0.0) || (prev >= 0.0 && curr <= 0.0) {
            let dist = i.abs_diff(clamped);
            if dist < best_dist {
                best_dist = dist;
                best_frame = i;
            }
        }
    }

    best_frame
}
