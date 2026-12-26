use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioFileInfo {
    pub path: String,
    pub filename: String,
    pub relative_dir: String,
    pub extension: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
    pub sample_rate: u32,
    pub bit_depth: Option<u16>,
    pub bit_rate_kbps: u32,
    pub channels: u16,
    pub duration_secs: f64,
    pub encoding: String,
    pub bpm: Option<f32>,
    #[serde(default)]
    pub bpm_source: Option<String>, // "metadata" | "filename" | "estimated"
    #[serde(default)]
    pub bpm_analyzed: bool,
    pub root_note: Option<u8>,
    pub has_loop: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BpmEntry {
    pub path: String,
    pub bpm: Option<f32>,
    pub bpm_source: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BpmUpdateEvent {
    pub scan_id: u64,
    pub updates: Vec<BpmEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectoryEntry {
    pub name: String,
    pub path: String,
    pub has_subdirs: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanBatchEvent {
    pub scan_id: u64,
    pub files: Vec<AudioFileInfo>,
    pub scanned_count: usize,
    pub done: bool,
    pub cancelled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WaveformData {
    pub path: String,
    pub peaks: Vec<f32>,
    pub duration_secs: f64,
    pub sample_rate: u32,
    pub channels: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackStatus {
    pub path: Option<String>,
    pub is_playing: bool,
    pub is_paused: bool,
    pub position_secs: f64,
    pub duration_secs: f64,
    pub loop_enabled: bool,
    pub volume: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SamplerProfile {
    pub id: String,
    pub name: String,
    pub description: String,
    pub builtin: bool,
    pub convert_enabled: bool,
    pub target_sample_rate: Option<u32>,
    pub target_bit_depth: Option<u16>,
    pub target_channels: Option<u16>,
    pub normalize_db: Option<f32>,
    pub max_slots: Option<usize>,
    pub max_kit_size_mb: Option<f64>,
    pub ascii_only: bool,
    pub max_filename_len: Option<usize>,
    pub auto_number_prefix: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SliceRange {
    pub start_secs: f64,
    pub end_secs: f64,
    #[serde(default = "default_true")]
    pub zero_crossing: bool,
    #[serde(default)]
    pub declick_fade_ms: f32,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportItemSpec {
    pub source_path: String,
    pub export_filename: String,
    #[serde(default)]
    pub slice: Option<SliceRange>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportKitRequest {
    pub kit_name: String,
    pub destination_dir: String,
    pub conflict_mode: String, // "fail" | "overwrite" | "merge"
    pub profile: SamplerProfile,
    pub items: Vec<ExportItemSpec>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportProgressEvent {
    pub current: usize,
    pub total: usize,
    pub filename: String,
    pub action: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportItemOutcome {
    pub source_path: String,
    pub output_path: String,
    pub converted: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportKitResult {
    pub output_dir: String,
    pub copied_count: usize,
    pub converted_count: usize,
    pub failed_count: usize,
    pub outcomes: Vec<ExportItemOutcome>,
}
