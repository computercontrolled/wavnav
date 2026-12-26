import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AudioFileInfo,
  DirectoryEntry,
  ExportKitRequest,
  ExportKitResult,
  ExportProgressEvent,
  PlaybackStatus,
  ScanBatchEvent,
  WaveformData,
} from "../types";

export async function pickFolderDialog(title: string, defaultPath?: string): Promise<string | null> {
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
  return invoke<DirectoryEntry[]>("get_default_roots");
}

export async function getMountedVolumes(): Promise<DirectoryEntry[]> {
  return invoke<DirectoryEntry[]>("get_mounted_volumes");
}

export async function listSubdirectories(path: string): Promise<DirectoryEntry[]> {
  return invoke<DirectoryEntry[]>("list_subdirectories", { path });
}

export async function startScan(
  dirPath: string,
  flatten: boolean,
  includeOtherFormats: boolean,
  scanId: number
): Promise<number> {
  return invoke<number>("start_scan", { dirPath, flatten, includeOtherFormats, scanId });
}

export async function cancelScan(): Promise<void> {
  return invoke<void>("cancel_scan");
}

export async function loadExistingKitFolder(folderPath: string): Promise<AudioFileInfo[]> {
  return invoke<AudioFileInfo[]>("load_existing_kit_folder", { folderPath });
}

export async function getWaveform(path: string, buckets = 320): Promise<WaveformData> {
  return invoke<WaveformData>("get_waveform", { path, buckets });
}

export async function playAudio(path: string, loopEnabled: boolean, volume: number): Promise<void> {
  return invoke<void>("play_audio", { path, loopEnabled, volume });
}

export async function togglePauseAudio(): Promise<void> {
  return invoke<void>("toggle_pause_audio");
}

export async function stopAudio(): Promise<void> {
  return invoke<void>("stop_audio");
}

export async function seekAudio(positionSecs: number): Promise<void> {
  return invoke<void>("seek_audio", { positionSecs });
}

export async function setAudioLoop(loopEnabled: boolean): Promise<void> {
  return invoke<void>("set_audio_loop", { loopEnabled });
}

export async function setAudioVolume(volume: number): Promise<void> {
  return invoke<void>("set_audio_volume", { volume });
}

export async function getPlaybackStatus(): Promise<PlaybackStatus> {
  return invoke<PlaybackStatus>("get_playback_status");
}

export async function checkExportDestination(
  destinationDir: string,
  kitName: string
): Promise<boolean> {
  return invoke<boolean>("check_export_destination", { destinationDir, kitName });
}

export async function exportKit(request: ExportKitRequest): Promise<ExportKitResult> {
  return invoke<ExportKitResult>("export_kit", { request });
}

export function onScanBatch(handler: (evt: ScanBatchEvent) => void): Promise<UnlistenFn> {
  return listen<ScanBatchEvent>("scan-batch", (event) => handler(event.payload));
}

export function onExportProgress(handler: (evt: ExportProgressEvent) => void): Promise<UnlistenFn> {
  return listen<ExportProgressEvent>("export-progress", (event) => handler(event.payload));
}
