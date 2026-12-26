use std::collections::HashMap;
use std::fs::File;
use std::path::Path;
use std::sync::Mutex;

use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{DecoderOptions, CODEC_TYPE_NULL};
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

use crate::models::WaveformData;

pub struct DecodedAudio {
    pub samples: Vec<f32>, // interleaved
    pub sample_rate: u32,
    pub channels: u16,
    pub duration_secs: f64,
}

/// Decodes any supported audio file (WAV, AIFF, FLAC, MP3) to interleaved f32 samples.
pub fn decode_audio_interleaved(path: &Path) -> Result<DecodedAudio, String> {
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
        .map_err(|e| format!("Failed to probe audio format: {}", e))?;

    let mut format = probed.format;
    let track = format
        .tracks()
        .iter()
        .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
        .ok_or_else(|| "No supported audio track found".to_string())?;

    let track_id = track.id;
    let mut sample_rate = track.codec_params.sample_rate.unwrap_or(44_100);
    let mut channels = track
        .codec_params
        .channels
        .map(|c| c.count() as u16)
        .unwrap_or(1);

    let mut decoder = symphonia::default::get_codecs()
        .make(&track.codec_params, &DecoderOptions::default())
        .map_err(|e| format!("Failed to initialize decoder: {}", e))?;

    let estimated_samples = track
        .codec_params
        .n_frames
        .map(|f| (f as usize).saturating_mul(channels as usize).min(48_000 * 2 * 600))
        .unwrap_or(65_536);

    let mut samples = Vec::with_capacity(estimated_samples);

    loop {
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

        match decoder.decode(&packet) {
            Ok(decoded) => {
                let spec = *decoded.spec();
                sample_rate = spec.rate;
                channels = spec.channels.count().max(1) as u16;
                let mut buf = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
                buf.copy_interleaved_ref(decoded);
                samples.extend_from_slice(buf.samples());
            }
            Err(SymphoniaError::DecodeError(_)) => continue,
            Err(_) => break,
        }
    }

    let ch = channels.max(1) as usize;
    let sr = sample_rate.max(1);
    let total_frames = samples.len() / ch;
    let duration_secs = total_frames as f64 / sr as f64;

    Ok(DecodedAudio {
        samples,
        sample_rate: sr,
        channels: ch as u16,
        duration_secs,
    })
}

pub struct WaveformCache {
    entries: Mutex<HashMap<String, WaveformData>>,
}

impl WaveformCache {
    pub fn new() -> Self {
        Self {
            entries: Mutex::new(HashMap::new()),
        }
    }

    pub fn get_or_compute(&self, path: &str, buckets: usize) -> Result<WaveformData, String> {
        let key = format!("{}::{}", path, buckets);
        if let Ok(guard) = self.entries.lock() {
            if let Some(cached) = guard.get(&key) {
                return Ok(cached.clone());
            }
        }

        let decoded = decode_audio_interleaved(Path::new(path))?;
        let peaks = compute_peaks(&decoded.samples, decoded.channels as usize, buckets.clamp(32, 1024));
        let data = WaveformData {
            path: path.to_string(),
            peaks,
            duration_secs: decoded.duration_secs,
            sample_rate: decoded.sample_rate,
            channels: decoded.channels,
        };

        if let Ok(mut guard) = self.entries.lock() {
            if guard.len() > 250 {
                guard.clear();
            }
            guard.insert(key, data.clone());
        }

        Ok(data)
    }
}

pub fn compute_peaks(samples: &[f32], channels: usize, buckets: usize) -> Vec<f32> {
    let ch = channels.max(1);
    let total_frames = samples.len() / ch;
    if total_frames == 0 || buckets == 0 {
        return vec![0.0; buckets];
    }

    let mut peaks = vec![0.0f32; buckets];
    for b in 0..buckets {
        let start_frame = (b * total_frames) / buckets;
        let end_frame = (((b + 1) * total_frames) / buckets).max(start_frame + 1).min(total_frames);
        let mut max_amp = 0.0f32;
        let start_idx = start_frame * ch;
        let end_idx = (end_frame * ch).min(samples.len());
        for &s in &samples[start_idx..end_idx] {
            let a = s.abs();
            if a > max_amp {
                max_amp = a;
            }
        }
        peaks[b] = max_amp.min(1.0);
    }

    peaks
}
