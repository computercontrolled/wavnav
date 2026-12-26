export interface AudioFileInfo {
  path: string;
  filename: string;
  relativeDir: string;
  extension: string;
  sizeBytes: number;
  modifiedMs: number;
  sampleRate: number;
  bitDepth: number | null;
  bitRateKbps: number;
  channels: number;
  durationSecs: number;
  encoding: string;
  bpm: number | null;
  bpmSource?: "metadata" | "filename" | "estimated" | null;
  bpmAnalyzed?: boolean;
  rootNote: number | null;
  hasLoop: boolean;
  error: string | null;
}

export interface BpmEntry {
  path: string;
  bpm: number | null;
  bpmSource: "metadata" | "filename" | "estimated" | null;
}

export interface BpmUpdateEvent {
  scanId: number;
  updates: BpmEntry[];
}

export interface SliceSpec {
  startSecs: number;
  endSecs: number;
  zeroCrossing: boolean;
  declickFadeMs: number;
}

export interface DirectoryEntry {
  name: string;
  path: string;
  hasSubdirs: boolean;
}

export interface ScanBatchEvent {
  scanId: number;
  files: AudioFileInfo[];
  scannedCount: number;
  done: boolean;
  cancelled: boolean;
}

export interface WaveformData {
  path: string;
  peaks: number[];
  durationSecs: number;
  sampleRate: number;
  channels: number;
}

export interface PlaybackStatus {
  path: string | null;
  isPlaying: boolean;
  isPaused: boolean;
  positionSecs: number;
  durationSecs: number;
  loopEnabled: boolean;
  volume: number;
}

export interface SamplerProfile {
  id: string;
  name: string;
  description: string;
  builtin: boolean;
  convertEnabled: boolean;
  targetSampleRate: number | null;
  targetBitDepth: number | null;
  targetChannels: number | null;
  normalizeDb: number | null;
  maxSlots: number | null;
  maxKitSizeMb: number | null;
  asciiOnly: boolean;
  maxFilenameLen: number | null;
  autoNumberPrefix: boolean;
}

export interface ExportItemSpec {
  sourcePath: string;
  exportFilename: string;
  slice?: SliceSpec | null;
}

export interface ExportKitRequest {
  kitName: string;
  destinationDir: string;
  conflictMode: "fail" | "overwrite" | "merge";
  profile: SamplerProfile;
  items: ExportItemSpec[];
}

export interface ExportProgressEvent {
  current: number;
  total: number;
  filename: string;
  action: "copying" | "converting";
}

export interface ExportItemOutcome {
  sourcePath: string;
  outputPath: string;
  converted: boolean;
  error: string | null;
}

export interface ExportKitResult {
  outputDir: string;
  copiedCount: number;
  convertedCount: number;
  failedCount: number;
  outcomes: ExportItemOutcome[];
}

export interface KitItem {
  uid: string;
  file: AudioFileInfo;
  customFilename?: string;
  slice?: SliceSpec;
}

export interface KitDraft {
  id: string;
  name: string;
  profileId: string;
  autoNumberPrefix?: boolean;
  items: KitItem[];
  sourceFolderPath?: string;
}

export interface PinnedFolder {
  name: string;
  path: string;
}

export interface AudioPrefs {
  autoPlayOnNav: boolean;
  loopEnabled: boolean;
  volume: number;
}

export type ThemeMode = "dark" | "light" | "system";

export type SortField =
  | "filename"
  | "relativeDir"
  | "bpm"
  | "sampleRate"
  | "bitDepth"
  | "bitRateKbps"
  | "channels"
  | "durationSecs"
  | "sizeBytes";

export interface SortConfig {
  field: SortField;
  dir: "asc" | "desc";
}

export interface FilterState {
  search: string;
  bpmRange: string;
  sampleRate: string;
  bitDepth: string;
  channels: string;
  maxDuration: string;
}
