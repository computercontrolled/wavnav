use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::Duration;

use rodio::{OutputStream, Sink, Source};

use crate::models::PlaybackStatus;
use crate::waveform::decode_audio_interleaved;

enum PlayerCommand {
    Play {
        path: String,
        start_secs: Option<f64>,
        end_secs: Option<f64>,
        loop_enabled: bool,
        volume: f32,
    },
    TogglePause,
    Stop,
    Seek(f64),
    SetLoop(bool),
    SetVolume(f32),
}

#[derive(Default)]
struct PlaybackMeta {
    path: Option<String>,
    sample_rate: u32,
    channels: u16,
    total_samples: usize,
    start_sample: usize,
    end_sample: usize,
    duration_secs: f64,
    volume: f32,
    is_paused: bool,
    buffer: Option<Arc<Vec<f32>>>,
}

struct SharedBufferSource {
    samples: Arc<Vec<f32>>,
    sample_rate: u32,
    channels: u16,
    start_sample: usize,
    end_sample: usize,
    pos: Arc<AtomicUsize>,
    loop_enabled: Arc<AtomicBool>,
    finished: Arc<AtomicBool>,
}

impl Iterator for SharedBufferSource {
    type Item = f32;

    fn next(&mut self) -> Option<Self::Item> {
        let len = self.samples.len();
        let end = self.end_sample.min(len);
        let start = self.start_sample.min(end);
        if end <= start {
            self.finished.store(true, Ordering::Relaxed);
            return None;
        }

        let current = self.pos.load(Ordering::Relaxed);
        if current >= end {
            if self.loop_enabled.load(Ordering::Relaxed) {
                self.pos.store(start + 1, Ordering::Relaxed);
                return Some(self.samples[start]);
            } else {
                self.finished.store(true, Ordering::Relaxed);
                return None;
            }
        }

        let idx = current.max(start);
        self.pos.store(idx + 1, Ordering::Relaxed);
        Some(self.samples[idx])
    }
}

impl Source for SharedBufferSource {
    fn current_frame_len(&self) -> Option<usize> {
        None
    }

    fn channels(&self) -> u16 {
        self.channels
    }

    fn sample_rate(&self) -> u32 {
        self.sample_rate
    }

    fn total_duration(&self) -> Option<Duration> {
        None
    }
}

pub struct AudioPlayer {
    tx: mpsc::Sender<PlayerCommand>,
    meta: Arc<Mutex<PlaybackMeta>>,
    pos: Arc<AtomicUsize>,
    loop_enabled: Arc<AtomicBool>,
    finished: Arc<AtomicBool>,
}

impl AudioPlayer {
    pub fn new() -> Self {
        let (tx, rx) = mpsc::channel::<PlayerCommand>();
        let meta = Arc::new(Mutex::new(PlaybackMeta {
            volume: 0.85,
            ..Default::default()
        }));
        let pos = Arc::new(AtomicUsize::new(0));
        let loop_enabled = Arc::new(AtomicBool::new(false));
        let finished = Arc::new(AtomicBool::new(true));

        let meta_bg = Arc::clone(&meta);
        let pos_bg = Arc::clone(&pos);
        let loop_bg = Arc::clone(&loop_enabled);
        let finished_bg = Arc::clone(&finished);

        thread::spawn(move || {
            let stream_bundle = OutputStream::try_default().ok();
            let mut active_sink: Option<Sink> = None;

            while let Ok(cmd) = rx.recv() {
                match cmd {
                    PlayerCommand::Play {
                        path,
                        start_secs,
                        end_secs,
                        loop_enabled: do_loop,
                        volume,
                    } => {
                        if let Some(sink) = active_sink.take() {
                            sink.stop();
                        }

                        loop_bg.store(do_loop, Ordering::Relaxed);
                        finished_bg.store(false, Ordering::Relaxed);

                        // Reuse cached decoded buffer if re-playing / firing pads on the same file!
                        let cached_same = meta_bg.lock().ok().and_then(|m| {
                            if m.path.as_deref() == Some(path.as_str()) {
                                m.buffer.clone().map(|b| (b, m.sample_rate, m.channels, m.duration_secs))
                            } else {
                                None
                            }
                        });

                        let loaded = if let Some((buf, sr, ch, dur)) = cached_same {
                            Ok((buf, sr, ch, dur))
                        } else {
                            decode_audio_interleaved(Path::new(&path))
                                .map(|d| (Arc::new(d.samples), d.sample_rate, d.channels, d.duration_secs))
                        };

                        match loaded {
                            Ok((arc_samples, sr, ch, dur)) => {
                                let total_samples = arc_samples.len();
                                let ch_usize = ch.max(1) as usize;
                                let start_sample = start_secs
                                    .map(|s| ((s.max(0.0) * sr as f64) as usize) * ch_usize)
                                    .unwrap_or(0)
                                    .min(total_samples);
                                let end_sample = end_secs
                                    .map(|e| ((e.max(0.0) * sr as f64) as usize) * ch_usize)
                                    .unwrap_or(total_samples)
                                    .clamp(start_sample, total_samples);

                                pos_bg.store(start_sample, Ordering::Relaxed);

                                {
                                    if let Ok(mut m) = meta_bg.lock() {
                                        m.path = Some(path.clone());
                                        m.sample_rate = sr;
                                        m.channels = ch;
                                        m.total_samples = total_samples;
                                        m.start_sample = start_sample;
                                        m.end_sample = end_sample;
                                        m.duration_secs = dur;
                                        m.volume = volume.clamp(0.0, 1.5);
                                        m.is_paused = false;
                                        m.buffer = Some(Arc::clone(&arc_samples));
                                    }
                                }

                                if let Some((_, ref handle)) = stream_bundle {
                                    if let Ok(sink) = Sink::try_new(handle) {
                                        sink.set_volume(volume.clamp(0.0, 1.5));
                                        let src = SharedBufferSource {
                                            samples: arc_samples,
                                            sample_rate: sr,
                                            channels: ch,
                                            start_sample,
                                            end_sample,
                                            pos: Arc::clone(&pos_bg),
                                            loop_enabled: Arc::clone(&loop_bg),
                                            finished: Arc::clone(&finished_bg),
                                        };
                                        sink.append(src);
                                        active_sink = Some(sink);
                                    }
                                }
                            }
                            Err(_) => {
                                finished_bg.store(true, Ordering::Relaxed);
                            }
                        }
                    }
                    PlayerCommand::TogglePause => {
                        if let Some(ref sink) = active_sink {
                            if finished_bg.load(Ordering::Relaxed) {
                                // Replay from start_sample
                                let replay = meta_bg.lock().ok().and_then(|mut m| {
                                    m.is_paused = false;
                                    m.buffer.clone().map(|b| {
                                        (
                                            b,
                                            m.sample_rate,
                                            m.channels,
                                            m.start_sample,
                                            m.end_sample,
                                            m.volume,
                                        )
                                    })
                                });
                                if let (
                                    Some((buf, sr, ch, start_s, end_s, vol)),
                                    Some((_, ref handle)),
                                ) = (replay, &stream_bundle)
                                {
                                    pos_bg.store(start_s, Ordering::Relaxed);
                                    finished_bg.store(false, Ordering::Relaxed);
                                    sink.stop();
                                    if let Ok(new_sink) = Sink::try_new(handle) {
                                        new_sink.set_volume(vol);
                                        new_sink.append(SharedBufferSource {
                                            samples: buf,
                                            sample_rate: sr,
                                            channels: ch,
                                            start_sample: start_s,
                                            end_sample: end_s,
                                            pos: Arc::clone(&pos_bg),
                                            loop_enabled: Arc::clone(&loop_bg),
                                            finished: Arc::clone(&finished_bg),
                                        });
                                        active_sink = Some(new_sink);
                                    }
                                }
                            } else if sink.is_paused() {
                                sink.play();
                                if let Ok(mut m) = meta_bg.lock() {
                                    m.is_paused = false;
                                }
                            } else {
                                sink.pause();
                                if let Ok(mut m) = meta_bg.lock() {
                                    m.is_paused = true;
                                }
                            }
                        }
                    }
                    PlayerCommand::Stop => {
                        if let Some(sink) = active_sink.take() {
                            sink.stop();
                        }
                        pos_bg.store(0, Ordering::Relaxed);
                        finished_bg.store(true, Ordering::Relaxed);
                        if let Ok(mut m) = meta_bg.lock() {
                            m.is_paused = false;
                        }
                    }
                    PlayerCommand::Seek(secs) => {
                        let seek_info = meta_bg.lock().ok().and_then(|mut m| {
                            if m.total_samples == 0 || m.sample_rate == 0 || m.channels == 0 {
                                return None;
                            }
                            let frame = (secs.max(0.0) * m.sample_rate as f64) as usize;
                            let sample_idx = (frame * m.channels as usize)
                                .min(m.total_samples.saturating_sub(1));
                            let was_finished = finished_bg.load(Ordering::Relaxed);
                            let was_paused = m.is_paused;
                            m.is_paused = false;
                            // Seeking outside active range expands playback back to full file
                            if sample_idx < m.start_sample || sample_idx >= m.end_sample {
                                m.start_sample = 0;
                                m.end_sample = m.total_samples;
                            }
                            Some((
                                sample_idx,
                                was_finished,
                                was_paused,
                                m.buffer.clone(),
                                m.sample_rate,
                                m.channels,
                                m.start_sample,
                                m.end_sample,
                                m.volume,
                            ))
                        });

                        if let Some((
                            sample_idx,
                            was_finished,
                            was_paused,
                            maybe_buf,
                            sr,
                            ch,
                            start_s,
                            end_s,
                            vol,
                        )) = seek_info
                        {
                            pos_bg.store(sample_idx, Ordering::Relaxed);
                            if was_finished || active_sink.is_none() {
                                finished_bg.store(false, Ordering::Relaxed);
                                if let (Some(buf), Some((_, ref handle))) =
                                    (maybe_buf, &stream_bundle)
                                {
                                    if let Some(old) = active_sink.take() {
                                        old.stop();
                                    }
                                    if let Ok(new_sink) = Sink::try_new(handle) {
                                        new_sink.set_volume(vol);
                                        new_sink.append(SharedBufferSource {
                                            samples: buf,
                                            sample_rate: sr,
                                            channels: ch,
                                            start_sample: start_s,
                                            end_sample: end_s,
                                            pos: Arc::clone(&pos_bg),
                                            loop_enabled: Arc::clone(&loop_bg),
                                            finished: Arc::clone(&finished_bg),
                                        });
                                        active_sink = Some(new_sink);
                                    }
                                }
                            } else if was_paused {
                                if let Some(ref sink) = active_sink {
                                    sink.play();
                                }
                            }
                        }
                    }
                    PlayerCommand::SetLoop(val) => {
                        loop_bg.store(val, Ordering::Relaxed);
                    }
                    PlayerCommand::SetVolume(vol) => {
                        let clamped = vol.clamp(0.0, 1.5);
                        if let Ok(mut m) = meta_bg.lock() {
                            m.volume = clamped;
                        }
                        if let Some(ref sink) = active_sink {
                            sink.set_volume(clamped);
                        }
                    }
                }
            }
        });

        Self {
            tx,
            meta,
            pos,
            loop_enabled,
            finished,
        }
    }

    pub fn play(&self, path: String, loop_enabled: bool, volume: f32) {
        let _ = self.tx.send(PlayerCommand::Play {
            path,
            start_secs: None,
            end_secs: None,
            loop_enabled,
            volume,
        });
    }

    pub fn play_range(
        &self,
        path: String,
        start_secs: f64,
        end_secs: f64,
        loop_enabled: bool,
        volume: f32,
    ) {
        let _ = self.tx.send(PlayerCommand::Play {
            path,
            start_secs: Some(start_secs),
            end_secs: Some(end_secs),
            loop_enabled,
            volume,
        });
    }

    pub fn toggle_pause(&self) {
        let _ = self.tx.send(PlayerCommand::TogglePause);
    }

    pub fn stop(&self) {
        let _ = self.tx.send(PlayerCommand::Stop);
    }

    pub fn seek(&self, secs: f64) {
        let _ = self.tx.send(PlayerCommand::Seek(secs));
    }

    pub fn set_loop(&self, enabled: bool) {
        let _ = self.tx.send(PlayerCommand::SetLoop(enabled));
    }

    pub fn set_volume(&self, volume: f32) {
        let _ = self.tx.send(PlayerCommand::SetVolume(volume));
    }

    pub fn status(&self) -> PlaybackStatus {
        let m = self.meta.lock().unwrap();
        let finished = self.finished.load(Ordering::Relaxed);
        let sample_pos = self.pos.load(Ordering::Relaxed);
        let denom = (m.sample_rate as f64) * (m.channels.max(1) as f64);
        let position_secs = if denom > 0.0 && !finished {
            (sample_pos as f64 / denom).min(m.duration_secs)
        } else {
            0.0
        };

        PlaybackStatus {
            path: m.path.clone(),
            is_playing: m.path.is_some() && !finished && !m.is_paused,
            is_paused: m.path.is_some() && !finished && m.is_paused,
            position_secs,
            duration_secs: m.duration_secs,
            loop_enabled: self.loop_enabled.load(Ordering::Relaxed),
            volume: m.volume,
        }
    }
}
