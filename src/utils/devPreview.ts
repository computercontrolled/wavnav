import {
  AudioFileInfo,
  DirectoryEntry,
  PlaybackStatus,
  ScanBatchEvent,
  WaveformData,
} from "../types";

export const DEMO_ROOTS: DirectoryEntry[] = [
  { name: "Home", path: "/Users/producer", hasSubdirs: true },
  { name: "Music", path: "/Users/producer/Music", hasSubdirs: true },
  { name: "Desktop", path: "/Users/producer/Desktop", hasSubdirs: true },
  { name: "Documents", path: "/Users/producer/Documents", hasSubdirs: true },
  { name: "Downloads", path: "/Users/producer/Downloads", hasSubdirs: true },
];

export const DEMO_VOLUMES: DirectoryEntry[] = [
  { name: "SP404_SD", path: "/Volumes/SP404_SD", hasSubdirs: true },
  { name: "Elektron_SSD", path: "/Volumes/Elektron_SSD", hasSubdirs: true },
];

export const DEMO_SUBDIRS: Record<string, DirectoryEntry[]> = {
  "/Users/producer/Music": [
    { name: "Drum_Packs", path: "/Users/producer/Music/Drum_Packs", hasSubdirs: true },
    { name: "Hardware_Exports", path: "/Users/producer/Music/Hardware_Exports", hasSubdirs: false },
  ],
  "/Users/producer/Music/Drum_Packs": [
    { name: "808_Analog", path: "/Users/producer/Music/Drum_Packs/808_Analog", hasSubdirs: false },
    { name: "909_House", path: "/Users/producer/Music/Drum_Packs/909_House", hasSubdirs: false },
    { name: "Breaks_Vinyl", path: "/Users/producer/Music/Drum_Packs/Breaks_Vinyl", hasSubdirs: false },
    { name: "Modular_Percs", path: "/Users/producer/Music/Drum_Packs/Modular_Percs", hasSubdirs: false },
  ],
  "/Volumes/SP404_SD": [
    { name: "Kits", path: "/Volumes/SP404_SD/Kits", hasSubdirs: false },
    { name: "ROLAND", path: "/Volumes/SP404_SD/ROLAND", hasSubdirs: false },
  ],
};

export const DEMO_FILES: AudioFileInfo[] = [
  {
    path: "/Users/producer/Music/Drum_Packs/Breaks_Vinyl/Amen_128bpm_Full.wav",
    filename: "Amen_128bpm_Full.wav",
    relativeDir: "Breaks_Vinyl",
    extension: "wav",
    sizeBytes: 1_058_444,
    modifiedMs: 1735000000000,
    sampleRate: 44100,
    bitDepth: 24,
    bitRateKbps: 2116,
    channels: 2,
    durationSecs: 3.75,
    encoding: "PCM",
    bpm: 128,
    bpmSource: "filename",
    bpmAnalyzed: true,
    rootNote: null,
    hasLoop: true,
    error: null,
  },
  {
    path: "/Users/producer/Music/Drum_Packs/Breaks_Vinyl/Dusty_Funk_Break.wav",
    filename: "Dusty_Funk_Break.wav",
    relativeDir: "Breaks_Vinyl",
    extension: "wav",
    sizeBytes: 942_080,
    modifiedMs: 1735000000000,
    sampleRate: 48000,
    bitDepth: 24,
    bitRateKbps: 2304,
    channels: 2,
    durationSecs: 3.87,
    encoding: "PCM",
    bpm: 124,
    bpmSource: "estimated",
    bpmAnalyzed: true,
    rootNote: null,
    hasLoop: false,
    error: null,
  },
  {
    path: "/Users/producer/Music/Drum_Packs/909_House/TopLoop_130_Swing.wav",
    filename: "TopLoop_130_Swing.wav",
    relativeDir: "909_House",
    extension: "wav",
    sizeBytes: 706_560,
    modifiedMs: 1735000000000,
    sampleRate: 48000,
    bitDepth: 16,
    bitRateKbps: 1536,
    channels: 2,
    durationSecs: 3.69,
    encoding: "PCM",
    bpm: 130,
    bpmSource: "metadata",
    bpmAnalyzed: true,
    rootNote: null,
    hasLoop: true,
    error: null,
  },
  {
    path: "/Users/producer/Music/Drum_Packs/808_Analog/BD_808_SubLong.wav",
    filename: "BD_808_SubLong.wav",
    relativeDir: "808_Analog",
    extension: "wav",
    sizeBytes: 184_320,
    modifiedMs: 1735000000000,
    sampleRate: 48000,
    bitDepth: 24,
    bitRateKbps: 1152,
    channels: 1,
    durationSecs: 1.28,
    encoding: "PCM",
    bpm: null,
    bpmSource: null,
    bpmAnalyzed: true,
    rootNote: 36,
    hasLoop: false,
    error: null,
  },
  {
    path: "/Users/producer/Music/Drum_Packs/808_Analog/SD_808_Snappy.wav",
    filename: "SD_808_Snappy.wav",
    relativeDir: "808_Analog",
    extension: "wav",
    sizeBytes: 68_400,
    modifiedMs: 1735000000000,
    sampleRate: 44100,
    bitDepth: 24,
    bitRateKbps: 2116,
    channels: 2,
    durationSecs: 0.26,
    encoding: "PCM",
    bpm: null,
    bpmSource: null,
    bpmAnalyzed: true,
    rootNote: null,
    hasLoop: false,
    error: null,
  },
  {
    path: "/Users/producer/Music/Drum_Packs/808_Analog/CH_808_Crisp.wav",
    filename: "CH_808_Crisp.wav",
    relativeDir: "808_Analog",
    extension: "wav",
    sizeBytes: 24_800,
    modifiedMs: 1735000000000,
    sampleRate: 48000,
    bitDepth: 16,
    bitRateKbps: 768,
    channels: 1,
    durationSecs: 0.25,
    encoding: "PCM",
    bpm: null,
    bpmSource: null,
    bpmAnalyzed: true,
    rootNote: null,
    hasLoop: false,
    error: null,
  },
  {
    path: "/Users/producer/Music/Drum_Packs/909_House/OH_909_TapeSat.wav",
    filename: "OH_909_TapeSat.wav",
    relativeDir: "909_House",
    extension: "wav",
    sizeBytes: 112_640,
    modifiedMs: 1735000000000,
    sampleRate: 48000,
    bitDepth: 24,
    bitRateKbps: 2304,
    channels: 2,
    durationSecs: 0.39,
    encoding: "PCM",
    bpm: null,
    bpmSource: null,
    bpmAnalyzed: true,
    rootNote: null,
    hasLoop: false,
    error: null,
  },
  {
    path: "/Users/producer/Music/Drum_Packs/909_House/CP_909_RoomClap.wav",
    filename: "CP_909_RoomClap.wav",
    relativeDir: "909_House",
    extension: "wav",
    sizeBytes: 98_200,
    modifiedMs: 1735000000000,
    sampleRate: 44100,
    bitDepth: 16,
    bitRateKbps: 1411,
    channels: 2,
    durationSecs: 0.55,
    encoding: "PCM",
    bpm: null,
    bpmSource: null,
    bpmAnalyzed: true,
    rootNote: null,
    hasLoop: false,
    error: null,
  },
  {
    path: "/Users/producer/Music/Drum_Packs/Modular_Percs/FM_Rim_Metallic.wav",
    filename: "FM_Rim_Metallic.wav",
    relativeDir: "Modular_Percs",
    extension: "wav",
    sizeBytes: 54_120,
    modifiedMs: 1735000000000,
    sampleRate: 48000,
    bitDepth: 32,
    bitRateKbps: 1536,
    channels: 1,
    durationSecs: 0.28,
    encoding: "IEEE Float",
    bpm: null,
    bpmSource: null,
    bpmAnalyzed: true,
    rootNote: 60,
    hasLoop: false,
    error: null,
  },
  {
    path: "/Users/producer/Music/Drum_Packs/Modular_Percs/Buchla_Bongo_Seq.wav",
    filename: "Buchla_Bongo_Seq.wav",
    relativeDir: "Modular_Percs",
    extension: "wav",
    sizeBytes: 614_400,
    modifiedMs: 1735000000000,
    sampleRate: 48000,
    bitDepth: 24,
    bitRateKbps: 1152,
    channels: 1,
    durationSecs: 4.17,
    encoding: "PCM",
    bpm: 115,
    bpmSource: "estimated",
    bpmAnalyzed: true,
    rootNote: null,
    hasLoop: false,
    error: null,
  },
  {
    path: "/Users/producer/Music/Drum_Packs/Modular_Percs/Chord_Stab_Minor7.flac",
    filename: "Chord_Stab_Minor7.flac",
    relativeDir: "Modular_Percs",
    extension: "flac",
    sizeBytes: 142_900,
    modifiedMs: 1735000000000,
    sampleRate: 44100,
    bitDepth: 24,
    bitRateKbps: 920,
    channels: 2,
    durationSecs: 1.24,
    encoding: "FLAC",
    bpm: null,
    bpmSource: null,
    bpmAnalyzed: true,
    rootNote: 57,
    hasLoop: false,
    error: null,
  },
];

let demoScanHandler: ((evt: ScanBatchEvent) => void) | null = null;
let demoPlayback: PlaybackStatus = {
  path: null,
  isPlaying: false,
  isPaused: false,
  positionSecs: 0,
  durationSecs: 0,
  loopEnabled: false,
  volume: 0.85,
};

export function registerDemoScanHandler(fn: (evt: ScanBatchEvent) => void): () => void {
  demoScanHandler = fn;
  return () => {
    if (demoScanHandler === fn) demoScanHandler = null;
  };
}

export function triggerDemoScan(
  dirPath: string,
  flatten: boolean,
  includeOtherFormats: boolean,
  scanId: number
): number {
  const matched = DEMO_FILES.filter((f) => {
    if (!includeOtherFormats && f.extension !== "wav") return false;
    if (!flatten && dirPath.endsWith("Drum_Packs")) return false;
    return true;
  });

  window.setTimeout(() => {
    demoScanHandler?.({
      scanId,
      files: matched,
      scannedCount: matched.length,
      done: true,
      cancelled: false,
    });
  }, 20);
  return scanId;
}

export function buildDemoWaveform(path: string, buckets = 320): WaveformData {
  const found = DEMO_FILES.find((f) => f.path === path) || DEMO_FILES[0];
  const peaks: number[] = [];
  const isBreak = found.durationSecs > 2.5;
  const hitCount = isBreak ? 8 : 1;

  for (let i = 0; i < buckets; i++) {
    const u = i / buckets;
    let amp = 0.06;
    if (isBreak) {
      const beatPhase = (u * hitCount) % 1;
      const hitIndex = Math.floor(u * hitCount);
      const accent = hitIndex % 2 === 0 ? 0.96 : 0.78;
      const decay = Math.exp(-beatPhase * 5.2);
      const ripple = 0.72 + 0.28 * Math.abs(Math.sin(i * 1.7 + hitIndex));
      amp = Math.min(1, 0.08 + accent * decay * ripple);
    } else {
      const decay = Math.exp(-u * 4.5);
      amp = Math.min(1, 0.04 + 0.94 * decay * (0.75 + 0.25 * Math.abs(Math.sin(i * 0.9))));
    }
    peaks.push(amp);
  }

  return {
    path,
    peaks,
    durationSecs: found.durationSecs,
    sampleRate: found.sampleRate,
    channels: found.channels,
  };
}

export function demoDetectTransients(path: string, maxSlices: number): number[] {
  const found = DEMO_FILES.find((f) => f.path === path) || DEMO_FILES[0];
  const n = Math.min(maxSlices, 8);
  return Array.from({ length: n }, (_, i) => (i / n) * found.durationSecs);
}

export function demoPlay(path: string, startSecs = 0, loopEnabled = false, volume = 0.85): void {
  const found = DEMO_FILES.find((f) => f.path === path);
  demoPlayback = {
    path,
    isPlaying: true,
    isPaused: false,
    positionSecs: startSecs + (found ? found.durationSecs * 0.28 : 0.3),
    durationSecs: found?.durationSecs || 1,
    loopEnabled,
    volume,
  };
}

export function demoGetStatus(): PlaybackStatus {
  return demoPlayback;
}

export function getDevShotMode(): "workspace" | "slicer" | "profiles" | "export" | null {
  if (!import.meta.env.DEV || typeof window === "undefined" || "__TAURI_INTERNALS__" in window) {
    return null;
  }
  const param = new URLSearchParams(window.location.search).get("shot");
  if (param === "workspace" || param === "slicer" || param === "profiles" || param === "export") {
    return param;
  }
  return null;
}

export function buildDemoKitItems() {
  const byName = (name: string) =>
    DEMO_FILES.find((f) => f.filename === name) || DEMO_FILES[0];
  const breakFile = byName("Amen_128bpm_Full.wav");
  return [
    { uid: "demo-1", file: byName("BD_808_SubLong.wav") },
    { uid: "demo-2", file: byName("SD_808_Snappy.wav") },
    { uid: "demo-3", file: byName("CH_808_Crisp.wav") },
    { uid: "demo-4", file: byName("OH_909_TapeSat.wav") },
    { uid: "demo-5", file: byName("Chord_Stab_Minor7.flac") },
    {
      uid: "demo-6",
      file: breakFile,
      customFilename: "Amen_128bpm_Full_01.wav",
      slice: { startSecs: 0.0, endSecs: 0.4688, zeroCrossing: true, declickFadeMs: 2 },
    },
    {
      uid: "demo-7",
      file: breakFile,
      customFilename: "Amen_128bpm_Full_02.wav",
      slice: { startSecs: 0.4688, endSecs: 0.9375, zeroCrossing: true, declickFadeMs: 2 },
    },
  ];
}
