import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AudioFileInfo,
  BpmUpdateEvent,
  DirectoryEntry,
  ExportKitRequest,
  ExportKitResult,
  ExportProgressEvent,
  PlaybackStatus,
  ScanBatchEvent,
  WaveformData,
} from "../types";
import {
  buildDemoWaveform,
  DEMO_FILES,
  DEMO_ROOTS,
  DEMO_SUBDIRS,
  DEMO_VOLUMES,
  demoDetectTransients,
  demoGetStatus,
  demoPlay,
  registerDemoScanHandler,
  triggerDemoScan,
} from "../utils/devPreview";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function useBrowserDemo(): boolean {
  return import.meta.env.DEV && !isTauriRuntime();
}

export async function pickFolderDialog(title: string, defaultPath?: string): Promise<string | null> {
  if (useBrowserDemo()) {
    return "/Volumes/SP404_SD/Kits";
  }
  const selected = await open({
    directory: true,
    multiple: false,
    title,
    defaultPath: defaultPath || undefined,
  });
  if (typeof selected === "string") {
    return selected;
  }
  return null;
}

export async function getDefaultRoots(): Promise<DirectoryEntry[]> {
  if (useBrowserDemo()) return DEMO_ROOTS;
  return invoke<DirectoryEntry[]>("get_default_roots");
}

export async function getMountedVolumes(): Promise<DirectoryEntry[]> {
  if (useBrowserDemo()) return DEMO_VOLUMES;
  return invoke<DirectoryEntry[]>("get_mounted_volumes");
}

export async function listSubdirectories(path: string): Promise<DirectoryEntry[]> {
  if (useBrowserDemo()) return DEMO_SUBDIRS[path] || [];
  return invoke<DirectoryEntry[]>("list_subdirectories", { path });
}

export async function startScan(
  dirPath: string,
  flatten: boolean,
  includeOtherFormats: boolean,
  scanId: number
): Promise<number> {
  if (useBrowserDemo()) {
    return triggerDemoScan(dirPath, flatten, includeOtherFormats, scanId);
  }
  return invoke<number>("start_scan", { dirPath, flatten, includeOtherFormats, scanId });
}

export async function cancelScan(): Promise<void> {
  if (useBrowserDemo()) return;
  return invoke<void>("cancel_scan");
}

export async function loadExistingKitFolder(folderPath: string): Promise<AudioFileInfo[]> {
  if (useBrowserDemo()) return DEMO_FILES.slice(3, 8);
  return invoke<AudioFileInfo[]>("load_existing_kit_folder", { folderPath });
}

export async function getWaveform(path: string, buckets = 320): Promise<WaveformData> {
  if (useBrowserDemo()) return buildDemoWaveform(path, buckets);
  return invoke<WaveformData>("get_waveform", { path, buckets });
}

export async function detectTransients(
  path: string,
  maxSlices: number,
  sensitivity: number
): Promise<number[]> {
  if (useBrowserDemo()) return demoDetectTransients(path, maxSlices);
  return invoke<number[]>("detect_transients", { path, maxSlices, sensitivity });
}

export async function playAudio(path: string, loopEnabled: boolean, volume: number): Promise<void> {
  if (useBrowserDemo()) {
    demoPlay(path, 0, loopEnabled, volume);
    return;
  }
  return invoke<void>("play_audio", { path, loopEnabled, volume });
}

export async function playAudioRange(
  path: string,
  startSecs: number,
  endSecs: number,
  loopEnabled: boolean,
  volume: number
): Promise<void> {
  if (useBrowserDemo()) {
    demoPlay(path, startSecs, loopEnabled, volume);
    return;
  }
  return invoke<void>("play_audio_range", {
    path,
    startSecs,
    endSecs,
    loopEnabled,
    volume,
  });
}

export async function togglePauseAudio(): Promise<void> {
  if (useBrowserDemo()) return;
  return invoke<void>("toggle_pause_audio");
}

export async function stopAudio(): Promise<void> {
  if (useBrowserDemo()) return;
  return invoke<void>("stop_audio");
}

export async function seekAudio(positionSecs: number): Promise<void> {
  if (useBrowserDemo()) return;
  return invoke<void>("seek_audio", { positionSecs });
}

export async function setAudioLoop(loopEnabled: boolean): Promise<void> {
  if (useBrowserDemo()) return;
  return invoke<void>("set_audio_loop", { loopEnabled });
}

export async function setAudioVolume(volume: number): Promise<void> {
  if (useBrowserDemo()) return;
  return invoke<void>("set_audio_volume", { volume });
}

export async function getPlaybackStatus(): Promise<PlaybackStatus> {
  if (useBrowserDemo()) return demoGetStatus();
  return invoke<PlaybackStatus>("get_playback_status");
}

export async function checkExportDestination(
  destinationDir: string,
  kitName: string
): Promise<boolean> {
  if (useBrowserDemo()) return false;
  return invoke<boolean>("check_export_destination", { destinationDir, kitName });
}

export async function exportKit(request: ExportKitRequest): Promise<ExportKitResult> {
  if (useBrowserDemo()) {
    return {
      outputDir: `${request.destinationDir}/${request.kitName}`,
      copiedCount: request.items.length,
      convertedCount: 0,
      failedCount: 0,
      outcomes: [],
    };
  }
  return invoke<ExportKitResult>("export_kit", { request });
}

export function onScanBatch(handler: (evt: ScanBatchEvent) => void): Promise<UnlistenFn> {
  if (useBrowserDemo()) {
    return Promise.resolve(registerDemoScanHandler(handler));
  }
  return listen<ScanBatchEvent>("scan-batch", (event) => handler(event.payload));
}

export function onBpmUpdate(handler: (evt: BpmUpdateEvent) => void): Promise<UnlistenFn> {
  if (useBrowserDemo()) {
    return Promise.resolve(() => {});
  }
  return listen<BpmUpdateEvent>("bpm-update", (event) => handler(event.payload));
}

export function onExportProgress(handler: (evt: ExportProgressEvent) => void): Promise<UnlistenFn> {
  if (useBrowserDemo()) {
    return Promise.resolve(() => {});
  }
  return listen<ExportProgressEvent>("export-progress", (event) => handler(event.payload));
}
