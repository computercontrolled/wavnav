use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use crate::models::AudioFileInfo;

pub struct MetadataCache {
    cache_path: PathBuf,
    entries: Mutex<HashMap<String, AudioFileInfo>>,
    dirty: Mutex<bool>,
}

impl MetadataCache {
    pub fn load_default() -> Self {
        let base = dirs::cache_dir().unwrap_or_else(std::env::temp_dir);
        let dir = base.join("wavnav");
        let _ = fs::create_dir_all(&dir);
        let cache_path = dir.join("metadata_cache_v2.json");
        Self::load_from(cache_path)
    }

    pub fn load_from(cache_path: PathBuf) -> Self {
        let entries = fs::read_to_string(&cache_path)
            .ok()
            .and_then(|s| serde_json::from_str::<HashMap<String, AudioFileInfo>>(&s).ok())
            .unwrap_or_default();

        Self {
            cache_path,
            entries: Mutex::new(entries),
            dirty: Mutex::new(false),
        }
    }

    pub fn get_if_fresh(&self, path: &str, size_bytes: u64, modified_ms: u64) -> Option<AudioFileInfo> {
        let guard = self.entries.lock().ok()?;
        let item = guard.get(path)?;
        if item.size_bytes == size_bytes && item.modified_ms == modified_ms {
            Some(item.clone())
        } else {
            None
        }
    }

    pub fn insert_batch(&self, items: &[AudioFileInfo]) {
        if items.is_empty() {
            return;
        }
        if let Ok(mut guard) = self.entries.lock() {
            for item in items {
                guard.insert(item.path.clone(), item.clone());
            }
            if let Ok(mut dirty) = self.dirty.lock() {
                *dirty = true;
            }
        }
    }

    pub fn update_bpm_batch(&self, updates: &[(String, Option<f32>, Option<String>)]) {
        if updates.is_empty() {
            return;
        }
        if let Ok(mut guard) = self.entries.lock() {
            let mut changed = false;
            for (path, bpm, bpm_source) in updates {
                if let Some(entry) = guard.get_mut(path) {
                    entry.bpm = *bpm;
                    entry.bpm_source = bpm_source.clone();
                    entry.bpm_analyzed = true;
                    changed = true;
                }
            }
            if changed {
                if let Ok(mut dirty) = self.dirty.lock() {
                    *dirty = true;
                }
            }
        }
    }

    pub fn flush(&self) {
        let should_flush = self
            .dirty
            .lock()
            .map(|mut d| {
                let was = *d;
                *d = false;
                was
            })
            .unwrap_or(false);

        if !should_flush {
            return;
        }

        let snapshot = match self.entries.lock() {
            Ok(guard) => {
                // Cap cache at 100k entries to prevent unbounded disk growth
                if guard.len() > 100_000 {
                    guard
                        .iter()
                        .take(80_000)
                        .map(|(k, v)| (k.clone(), v.clone()))
                        .collect::<HashMap<_, _>>()
                } else {
                    guard.clone()
                }
            }
            Err(_) => return,
        };

        if let Some(parent) = self.cache_path.parent() {
            let _ = fs::create_dir_all(parent);
        }

        let tmp_path = self.cache_path.with_extension("json.tmp");
        if let Ok(serialized) = serde_json::to_string(&snapshot) {
            if fs::write(&tmp_path, serialized).is_ok() {
                let _ = fs::rename(&tmp_path, &self.cache_path);
            }
        }
    }
}
