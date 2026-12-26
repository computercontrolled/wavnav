import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  AudioFileInfo,
  DirectoryEntry,
  FilterState,
  KitDraft,
  KitItem,
  PlaybackStatus,
  SamplerProfile,
  SliceSpec,
  SortConfig,
  SortField,
  WaveformData,
} from "./types";
import {
  createInitialKit,
  loadPersistedState,
  PersistedState,
  savePersistedState,
} from "./utils/persistence";
import {
  cancelScan,
  getDefaultRoots,
  getMountedVolumes,
  getPlaybackStatus,
  getWaveform,
  loadExistingKitFolder,
  onBpmUpdate,
  onScanBatch,
  pickFolderDialog,
  playAudio,
  playAudioRange,
  seekAudio,
  setAudioLoop,
  setAudioVolume,
  startScan,
  stopAudio,
  togglePauseAudio,
} from "./hooks/useTauriBackend";
import { HeaderBar } from "./components/HeaderBar";
import { FolderSidebar } from "./components/FolderSidebar";
import { SourceBrowser } from "./components/SourceBrowser";
import { KitBuilder } from "./components/KitBuilder";
import { WaveformBar } from "./components/WaveformBar";
import { ProfileModal } from "./components/ProfileModal";
import { ExportModal } from "./components/ExportModal";
import { SliceCreationResult, SlicerModal } from "./components/SlicerModal";
import { buildDemoKitItems, DEMO_FILES, demoPlay, getDevShotMode } from "./utils/devPreview";

const DEFAULT_FILTERS: FilterState = {
  search: "",
  bpmRange: "all",
  sampleRate: "all",
  bitDepth: "all",
  channels: "all",
  maxDuration: "all",
};

const EMPTY_PLAYBACK: PlaybackStatus = {
  path: null,
  isPlaying: false,
  isPaused: false,
  positionSecs: 0,
  durationSecs: 0,
  loopEnabled: false,
  volume: 0.85,
};

function basename(path: string): string {
  const normalized = path.replace(/[\\/]+$/, "");
  const parts = normalized.split(/[\\/]/);
  return parts[parts.length - 1] || normalized;
}

export function App() {
  const [persisted, setPersisted] = useState<PersistedState>(() => loadPersistedState());
  const [defaultRoots, setDefaultRoots] = useState<DirectoryEntry[]>([]);
  const [mountedVolumes, setMountedVolumes] = useState<DirectoryEntry[]>([]);
  const [currentDir, setCurrentDir] = useState<string | null>(null);
  const [flatten, setFlatten] = useState<boolean>(true);
  const [files, setFiles] = useState<AudioFileInfo[]>([]);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scannedCount, setScannedCount] = useState<number>(0);

  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [sort, setSort] = useState<SortConfig>({ field: "filename", dir: "asc" });

  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [focusedFile, setFocusedFile] = useState<AudioFileInfo | null>(null);
  const [activeSlice, setActiveSlice] = useState<SliceSpec | null>(null);
  const [activePane, setActivePane] = useState<"browser" | "kit">("browser");
  const lastClickedIdxRef = useRef<number | null>(null);

  const [waveform, setWaveform] = useState<WaveformData | null>(null);
  const [waveformLoading, setWaveformLoading] = useState<boolean>(false);
  const [playback, setPlayback] = useState<PlaybackStatus>(EMPTY_PLAYBACK);

  const [showProfileModal, setShowProfileModal] = useState<boolean>(false);
  const [editingProfileId, setEditingProfileId] = useState<string | undefined>(undefined);
  const [showExportModal, setShowExportModal] = useState<boolean>(false);
  const [slicerTarget, setSlicerTarget] = useState<{
    file: AudioFileInfo;
    editingItem?: KitItem | null;
  } | null>(null);

  const activeScanIdRef = useRef<number>(0);
  const scanRequestSeqRef = useRef<number>(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeKit = useMemo(
    () => persisted.kits.find((k) => k.id === persisted.activeKitId) || persisted.kits[0],
    [persisted.kits, persisted.activeKitId]
  );

  const activeProfile = useMemo(
    () =>
      persisted.profiles.find((p) => p.id === activeKit.profileId) || persisted.profiles[0],
    [persisted.profiles, activeKit.profileId]
  );

  // Persist user state on change
  useEffect(() => {
    const timer = window.setTimeout(() => {
      savePersistedState(persisted);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [persisted]);

  // Apply Dark / Light / System theme
  useEffect(() => {
    const applyTheme = () => {
      if (persisted.theme === "system") {
        const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
        document.documentElement.dataset.theme = prefersDark ? "dark" : "light";
      } else {
        document.documentElement.dataset.theme = persisted.theme;
      }
    };
    applyTheme();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", applyTheme);
    return () => mq.removeEventListener("change", applyTheme);
  }, [persisted.theme]);

  const refreshVolumes = useCallback(() => {
    getMountedVolumes()
      .then(setMountedVolumes)
      .catch(() => {});
  }, []);

  // Load default roots and mounted external drives on startup & window focus
  useEffect(() => {
    getDefaultRoots()
      .then((roots) => {
        setDefaultRoots(roots);
        if (!currentDir && persisted.pinnedFolders.length > 0) {
          setCurrentDir(persisted.pinnedFolders[0].path);
        }
      })
      .catch(() => {});
    refreshVolumes();
    window.addEventListener("focus", refreshVolumes);
    return () => window.removeEventListener("focus", refreshVolumes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Dev-only browser screenshot state loader (?shot=workspace|slicer|profiles|export)
  useEffect(() => {
    const shot = getDevShotMode();
    if (!shot) return;
    const demoKit: KitDraft = {
      id: "demo-kit-1",
      name: "Techno_808_Kit",
      profileId: "elektron-48-mono",
      autoNumberPrefix: true,
      items: buildDemoKitItems(),
    };
    const secondKit: KitDraft = {
      id: "demo-kit-2",
      name: "House_Breaks_Bank",
      profileId: "pads-16-sp404",
      items: [
        { uid: "demo-b1", file: DEMO_FILES[0] },
        { uid: "demo-b2", file: DEMO_FILES[1] },
        { uid: "demo-b3", file: DEMO_FILES[2] },
      ],
    };
    setPersisted((prev) => ({
      ...prev,
      theme: "dark",
      includeOtherFormats: true,
      lastDestinationDir: "/Volumes/SP404_SD/Kits",
      pinnedFolders: [
        { name: "Drum_Packs", path: "/Users/producer/Music/Drum_Packs" },
        { name: "Hardware_Exports", path: "/Users/producer/Music/Hardware_Exports" },
      ],
      kits: [demoKit, secondKit],
      activeKitId: demoKit.id,
    }));
    setCurrentDir("/Users/producer/Music/Drum_Packs");
    setFlatten(true);
    const amen = DEMO_FILES[0];
    setSelectedPaths(new Set([amen.path]));
    setFocusedFile(amen);
    demoPlay(amen.path, 0, true, 0.85);
    setPlayback({
      path: amen.path,
      isPlaying: true,
      isPaused: false,
      positionSecs: 1.18,
      durationSecs: amen.durationSecs,
      loopEnabled: true,
      volume: 0.85,
    });
    if (shot === "slicer") {
      setSlicerTarget({ file: amen, editingItem: null });
    } else if (shot === "profiles") {
      setEditingProfileId("elektron-48-mono");
      setShowProfileModal(true);
    } else if (shot === "export") {
      setShowExportModal(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Subscribe to streaming scan batches from Rust (StrictMode-safe async cleanup)
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    onScanBatch((evt) => {
      if (disposed || evt.scanId !== activeScanIdRef.current) return;
      if (evt.files.length > 0) {
        setFiles((prev) => {
          const seen = new Set(prev.map((f) => f.path));
          const uniqueNew = evt.files.filter((f) => !seen.has(f.path));
          return uniqueNew.length > 0 ? [...prev, ...uniqueNew] : prev;
        });
      }
      setScannedCount(evt.scannedCount);
      if (evt.done) {
        setIsScanning(false);
      }
    }).then((fn) => {
      if (disposed) {
        fn();
      } else {
        unlisten = fn;
      }
    });
    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, []);

  // Subscribe to background Rust BPM updates (Phase 2 of scan)
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    onBpmUpdate((evt) => {
      if (disposed || evt.scanId !== activeScanIdRef.current || evt.updates.length === 0) return;
      const map = new Map(evt.updates.map((u) => [u.path, u]));
      setFiles((prev) =>
        prev.map((f) => {
          const hit = map.get(f.path);
          return hit ? { ...f, bpm: hit.bpm, bpmSource: hit.bpmSource, bpmAnalyzed: true } : f;
        })
      );
      setFocusedFile((prev) => {
        if (!prev) return prev;
        const hit = map.get(prev.path);
        return hit ? { ...prev, bpm: hit.bpm, bpmSource: hit.bpmSource, bpmAnalyzed: true } : prev;
      });
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, []);

  // Trigger directory scan whenever currentDir, flatten, or includeOtherFormats changes
  const runScan = useCallback(
    async (dir: string, flat: boolean, otherFmt: boolean) => {
      const scanId = ++scanRequestSeqRef.current;
      activeScanIdRef.current = scanId;
      setFiles([]);
      setSelectedPaths(new Set());
      lastClickedIdxRef.current = null;
      setScannedCount(0);
      setIsScanning(true);
      try {
        await startScan(dir, flat, otherFmt, scanId);
      } catch {
        if (scanId === scanRequestSeqRef.current) {
          setIsScanning(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (currentDir) {
      runScan(currentDir, flatten, persisted.includeOtherFormats);
    }
  }, [currentDir, flatten, persisted.includeOtherFormats, runScan]);

  // Fetch waveform whenever focusedFile changes
  useEffect(() => {
    if (!focusedFile || focusedFile.error) {
      setWaveform(null);
      setWaveformLoading(false);
      return;
    }
    let cancelled = false;
    setWaveformLoading(true);
    getWaveform(focusedFile.path, 320)
      .then((wf) => {
        if (!cancelled) {
          setWaveform(wf);
          setWaveformLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWaveform(null);
          setWaveformLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [focusedFile]);

  // Poll playback status smoothly while playing, paused, or while Slicer is open
  useEffect(() => {
    if (!playback.isPlaying && !playback.isPaused && !slicerTarget) return;
    const interval = window.setInterval(() => {
      getPlaybackStatus()
        .then((status) => setPlayback(status))
        .catch(() => {});
    }, 45);
    return () => window.clearInterval(interval);
  }, [playback.isPlaying, playback.isPaused, slicerTarget]);

  const triggerAudition = useCallback(
    (file: AudioFileInfo, forcePlay = false, slice?: SliceSpec | null) => {
      setFocusedFile(file);
      setActiveSlice(slice ?? null);
      if (file.error) return;
      if (forcePlay || persisted.audioPrefs.autoPlayOnNav) {
        const startPromise = slice
          ? playAudioRange(
              file.path,
              slice.startSecs,
              slice.endSecs,
              persisted.audioPrefs.loopEnabled,
              persisted.audioPrefs.volume
            )
          : playAudio(
              file.path,
              persisted.audioPrefs.loopEnabled,
              persisted.audioPrefs.volume
            );
        startPromise.then(() => {
          setPlayback({
            path: file.path,
            isPlaying: true,
            isPaused: false,
            positionSecs: slice ? slice.startSecs : 0,
            durationSecs: file.durationSecs,
            loopEnabled: persisted.audioPrefs.loopEnabled,
            volume: persisted.audioPrefs.volume,
          });
        });
      }
    },
    [persisted.audioPrefs]
  );

  // Filtered and sorted files
  const filteredFiles = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const overrides = persisted.bpmOverrides;
    const list = files.filter((f) => {
      if (q) {
        const hay = `${f.filename} ${f.relativeDir}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filters.bpmRange !== "all") {
        const bpm = overrides[f.path] ?? f.bpm;
        if (!bpm) return false;
        if (filters.bpmRange === "lt100" && bpm >= 100) return false;
        if (filters.bpmRange === "100-125" && (bpm < 100 || bpm > 125)) return false;
        if (filters.bpmRange === "125-145" && (bpm < 125 || bpm > 145)) return false;
        if (filters.bpmRange === "gt145" && bpm <= 145) return false;
      }
      if (filters.sampleRate !== "all") {
        if (filters.sampleRate === "other") {
          if ([44100, 48000, 96000].includes(f.sampleRate)) return false;
        } else if (f.sampleRate !== Number(filters.sampleRate)) {
          return false;
        }
      }
      if (filters.bitDepth !== "all") {
        if (f.bitDepth !== Number(filters.bitDepth)) return false;
      }
      if (filters.channels !== "all") {
        if (f.channels !== Number(filters.channels)) return false;
      }
      if (filters.maxDuration !== "all") {
        if (filters.maxDuration === "oneshot" && f.durationSecs >= 2) return false;
        if (filters.maxDuration === "short" && f.durationSecs >= 5) return false;
        if (filters.maxDuration === "long" && f.durationSecs < 5) return false;
      }
      return true;
    });

    const mult = sort.dir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      switch (sort.field) {
        case "filename":
          return a.filename.localeCompare(b.filename, undefined, { numeric: true }) * mult;
        case "relativeDir":
          return a.relativeDir.localeCompare(b.relativeDir, undefined, { numeric: true }) * mult;
        case "bpm": {
          const ba = overrides[a.path] ?? a.bpm ?? -1;
          const bb = overrides[b.path] ?? b.bpm ?? -1;
          return (ba - bb) * mult;
        }
        case "sampleRate":
          return (a.sampleRate - b.sampleRate) * mult;
        case "bitDepth":
          return ((a.bitDepth || 0) - (b.bitDepth || 0)) * mult;
        case "bitRateKbps":
          return (a.bitRateKbps - b.bitRateKbps) * mult;
        case "channels":
          return (a.channels - b.channels) * mult;
        case "durationSecs":
          return (a.durationSecs - b.durationSecs) * mult;
        case "sizeBytes":
          return (a.sizeBytes - b.sizeBytes) * mult;
      }
    });
    return list;
  }, [files, filters, sort, persisted.bpmOverrides]);

  // Add files to active kit
  const handleAddFilesToKit = useCallback(
    (toAdd: AudioFileInfo[]) => {
      if (toAdd.length === 0) return;
      const newItems: KitItem[] = toAdd.map((file) => ({
        uid: `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
      }));
      setPersisted((prev) => ({
        ...prev,
        kits: prev.kits.map((k) =>
          k.id === prev.activeKitId ? { ...k, items: [...k.items, ...newItems] } : k
        ),
      }));
    },
    []
  );

  // Add virtual slices to active kit
  const handleAddSlicesToKit = useCallback((slicesToAdd: SliceCreationResult[]) => {
    if (slicesToAdd.length === 0) return;
    const newItems: KitItem[] = slicesToAdd.map((s) => ({
      uid: `slice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file: s.file,
      customFilename: s.customFilename,
      slice: s.slice,
    }));
    setPersisted((prev) => ({
      ...prev,
      kits: prev.kits.map((k) =>
        k.id === prev.activeKitId ? { ...k, items: [...k.items, ...newItems] } : k
      ),
    }));
  }, []);

  // Create a brand new Kit tab populated with slices
  const handleCreateKitFromSlices = useCallback(
    (kitName: string, slicesToAdd: SliceCreationResult[]) => {
      if (slicesToAdd.length === 0) return;
      const newKit: KitDraft = {
        id: `kit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: kitName || "Sliced Kit",
        profileId: activeKit.profileId,
        items: slicesToAdd.map((s) => ({
          uid: `slice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file: s.file,
          customFilename: s.customFilename,
          slice: s.slice,
        })),
      };
      setPersisted((prev) => ({
        ...prev,
        kits: [...prev.kits, newKit],
        activeKitId: newKit.id,
      }));
    },
    [activeKit.profileId]
  );

  // Update an existing sliced item inside the active kit
  const handleUpdateExistingSlice = useCallback(
    (uid: string, customFilename: string, slice: SliceSpec) => {
      setPersisted((prev) => ({
        ...prev,
        kits: prev.kits.map((k) =>
          k.id === prev.activeKitId
            ? {
                ...k,
                items: k.items.map((it) =>
                  it.uid === uid ? { ...it, customFilename, slice } : it
                ),
              }
            : k
        ),
      }));
      setActiveSlice(slice);
    },
    []
  );

  // Row selection in Browser (supports Shift range and Cmd/Ctrl multi-select)
  const handleSelectBrowserRow = useCallback(
    (
      file: AudioFileInfo,
      index: number,
      orderedFiles: AudioFileInfo[],
      opts: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }
    ) => {
      setActivePane("browser");
      if (opts.shiftKey && lastClickedIdxRef.current !== null) {
        const start = Math.min(lastClickedIdxRef.current, index);
        const end = Math.max(lastClickedIdxRef.current, index);
        const rangeSet = new Set<string>();
        for (let i = start; i <= end; i++) {
          rangeSet.add(orderedFiles[i].path);
        }
        setSelectedPaths(rangeSet);
      } else if (opts.metaKey || opts.ctrlKey) {
        setSelectedPaths((prev) => {
          const next = new Set(prev);
          if (next.has(file.path)) next.delete(file.path);
          else next.add(file.path);
          return next;
        });
        lastClickedIdxRef.current = index;
      } else {
        setSelectedPaths(new Set([file.path]));
        lastClickedIdxRef.current = index;
      }

      triggerAudition(file, false);
    },
    [triggerAudition]
  );

  // Global keyboard shortcuts for rapid auditioning & kit assembly
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (showProfileModal || showExportModal || slicerTarget) return;

      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      // Cmd/Ctrl+F focuses search from anywhere
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (isInput) return;

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const delta = e.key === "ArrowDown" ? 1 : -1;

        if (activePane === "kit" && activeKit.items.length > 0) {
          const curIdx = activeKit.items.findIndex(
            (it) => it.file.path === focusedFile?.path
          );
          const nextIdx =
            curIdx < 0
              ? 0
              : Math.min(activeKit.items.length - 1, Math.max(0, curIdx + delta));
          const kitItem = activeKit.items[nextIdx];
          triggerAudition(kitItem.file, false, kitItem.slice ?? null);
        } else if (filteredFiles.length > 0) {
          const curIdx = filteredFiles.findIndex((f) => f.path === focusedFile?.path);
          const nextIdx =
            curIdx < 0
              ? 0
              : Math.min(filteredFiles.length - 1, Math.max(0, curIdx + delta));
          const nextFile = filteredFiles[nextIdx];
          setSelectedPaths(new Set([nextFile.path]));
          lastClickedIdxRef.current = nextIdx;
          triggerAudition(nextFile, false);
        }
        return;
      }

      if (e.key === " ") {
        e.preventDefault();
        if (!focusedFile || focusedFile.error) return;
        if (playback.path === focusedFile.path && (playback.isPlaying || playback.isPaused)) {
          togglePauseAudio().then(() => getPlaybackStatus().then(setPlayback));
        } else {
          triggerAudition(focusedFile, true, activeSlice);
        }
        return;
      }

      if (e.key === "Enter" && activePane === "browser") {
        e.preventDefault();
        if (selectedPaths.size > 0) {
          const selected = filteredFiles.filter((f) => selectedPaths.has(f.path));
          handleAddFilesToKit(selected);
        } else if (focusedFile) {
          handleAddFilesToKit([focusedFile]);
        }
        return;
      }

      if (e.key.toLowerCase() === "l" && !e.metaKey && !e.ctrlKey) {
        const nextLoop = !persisted.audioPrefs.loopEnabled;
        setPersisted((prev) => ({
          ...prev,
          audioPrefs: { ...prev.audioPrefs, loopEnabled: nextLoop },
        }));
        setAudioLoop(nextLoop);
        return;
      }

      if (e.key === "Escape") {
        stopAudio().then(() => setPlayback((p) => ({ ...p, isPlaying: false, isPaused: false, positionSecs: 0 })));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    showProfileModal,
    showExportModal,
    slicerTarget,
    activePane,
    activeKit.items,
    activeSlice,
    filteredFiles,
    focusedFile,
    selectedPaths,
    playback.path,
    playback.isPlaying,
    playback.isPaused,
    persisted.audioPrefs.loopEnabled,
    triggerAudition,
    handleAddFilesToKit,
  ]);

  // Actions
  const handleOpenFolderDialog = async () => {
    const picked = await pickFolderDialog("Choose Sample Directory", currentDir || undefined);
    if (picked) {
      setCurrentDir(picked);
    }
  };

  const handlePinFolderDialog = async () => {
    const picked = await pickFolderDialog("Pin Sample Library Folder");
    if (picked) {
      setPersisted((prev) => {
        if (prev.pinnedFolders.some((f) => f.path === picked)) return prev;
        return {
          ...prev,
          pinnedFolders: [...prev.pinnedFolders, { name: basename(picked), path: picked }],
        };
      });
      setCurrentDir(picked);
    }
  };

  const handleTogglePin = (path: string, name: string) => {
    setPersisted((prev) => {
      const exists = prev.pinnedFolders.some((f) => f.path === path);
      return {
        ...prev,
        pinnedFolders: exists
          ? prev.pinnedFolders.filter((f) => f.path !== path)
          : [...prev.pinnedFolders, { name: name || basename(path), path }],
      };
    });
  };

  const handleOpenExistingKitFolder = async () => {
    const picked = await pickFolderDialog("Open Existing Kit Folder");
    if (!picked) return;
    try {
      const kitFiles = await loadExistingKitFolder(picked);
      const newKit: KitDraft = {
        id: `kit-${Date.now()}`,
        name: basename(picked),
        profileId: activeKit.profileId,
        sourceFolderPath: picked,
        items: kitFiles.map((file) => ({
          uid: `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
        })),
      };
      setPersisted((prev) => ({
        ...prev,
        kits: [...prev.kits, newKit],
        activeKitId: newKit.id,
      }));
    } catch {
      // ignore error
    }
  };

  const handleChangeSort = (field: SortField) => {
    setSort((prev) =>
      prev.field === field
        ? { field, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { field, dir: "asc" }
    );
  };

  const handleReorderKitItems = (fromIdx: number, toIdx: number) => {
    setPersisted((prev) => ({
      ...prev,
      kits: prev.kits.map((k) => {
        if (k.id !== prev.activeKitId) return k;
        const copy = [...k.items];
        const [moved] = copy.splice(fromIdx, 1);
        copy.splice(toIdx, 0, moved);
        return { ...k, items: copy };
      }),
    }));
  };

  const handleTogglePlayPause = () => {
    if (!focusedFile || focusedFile.error) return;
    if (playback.path === focusedFile.path && (playback.isPlaying || playback.isPaused)) {
      togglePauseAudio().then(() => getPlaybackStatus().then(setPlayback));
    } else {
      triggerAudition(focusedFile, true, activeSlice);
    }
  };

  const handleAdjustBpm = (multiplier: 0.5 | 2) => {
    if (!focusedFile) return;
    const current = persisted.bpmOverrides[focusedFile.path] ?? focusedFile.bpm;
    if (!current) return;
    const next = Math.round(current * multiplier * 2) / 2;
    if (next < 30 || next > 320) return;
    setPersisted((prev) => ({
      ...prev,
      bpmOverrides: { ...prev.bpmOverrides, [focusedFile.path]: next },
    }));
  };

  const handleSeek = (secs: number) => {
    if (!focusedFile || focusedFile.error) return;
    if (playback.path !== focusedFile.path) {
      playAudio(
        focusedFile.path,
        persisted.audioPrefs.loopEnabled,
        persisted.audioPrefs.volume
      ).then(() => {
        setTimeout(() => {
          seekAudio(secs);
          setPlayback((p) => ({
            ...p,
            path: focusedFile.path,
            isPlaying: true,
            isPaused: false,
            positionSecs: secs,
            durationSecs: focusedFile.durationSecs,
          }));
        }, 25);
      });
    } else {
      seekAudio(secs);
      setPlayback((p) => ({ ...p, isPlaying: true, isPaused: false, positionSecs: secs }));
    }
  };

  const isCurrentPinned = Boolean(
    currentDir && persisted.pinnedFolders.some((f) => f.path === currentDir)
  );

  return (
    <div className="app-shell">
      <HeaderBar
        theme={persisted.theme}
        onCycleTheme={() =>
          setPersisted((prev) => ({
            ...prev,
            theme:
              prev.theme === "dark"
                ? "light"
                : prev.theme === "light"
                ? "system"
                : "dark",
          }))
        }
        onOpenFolder={handleOpenFolderDialog}
        onOpenExistingKit={handleOpenExistingKitFolder}
        onOpenProfiles={() => {
          setEditingProfileId(activeProfile.id);
          setShowProfileModal(true);
        }}
      />

      <main className="workspace-grid">
        <FolderSidebar
          defaultRoots={defaultRoots}
          mountedVolumes={mountedVolumes}
          pinnedFolders={persisted.pinnedFolders}
          currentDir={currentDir}
          onSelectDir={(path) => setCurrentDir(path)}
          onPinFolderDialog={handlePinFolderDialog}
          onTogglePin={handleTogglePin}
          onRefreshVolumes={refreshVolumes}
        />

        <SourceBrowser
          currentDir={currentDir}
          isPinned={isCurrentPinned}
          flatten={flatten}
          includeOtherFormats={persisted.includeOtherFormats}
          files={files}
          filteredFiles={filteredFiles}
          isScanning={isScanning}
          scannedCount={scannedCount}
          filters={filters}
          sort={sort}
          selectedPaths={selectedPaths}
          focusedPath={focusedFile?.path || null}
          playingPath={playback.path}
          isPlaying={playback.isPlaying}
          searchInputRef={searchInputRef}
          onToggleFlatten={() => setFlatten((v) => !v)}
          onToggleOtherFormats={() =>
            setPersisted((prev) => ({
              ...prev,
              includeOtherFormats: !prev.includeOtherFormats,
            }))
          }
          onTogglePinCurrent={() => {
            if (currentDir) handleTogglePin(currentDir, basename(currentDir));
          }}
          onRefresh={() => {
            if (currentDir) runScan(currentDir, flatten, persisted.includeOtherFormats);
          }}
          onCancelScan={() => {
            cancelScan();
            setIsScanning(false);
          }}
          onOpenFolder={handleOpenFolderDialog}
          onChangeFilters={setFilters}
          onChangeSort={handleChangeSort}
          onSelectRow={handleSelectBrowserRow}
          onAddFilesToKit={handleAddFilesToKit}
          onOpenSlicer={(file) => setSlicerTarget({ file, editingItem: null })}
          bpmOverrides={persisted.bpmOverrides}
        />

        <KitBuilder
          kits={persisted.kits}
          activeKitId={activeKit.id}
          profiles={persisted.profiles}
          focusedPath={focusedFile?.path || null}
          playingPath={playback.path}
          isPlaying={playback.isPlaying}
          onSelectKitTab={(id) =>
            setPersisted((prev) => ({ ...prev, activeKitId: id }))
          }
          onAddKitTab={() => {
            const next = createInitialKit(persisted.kits.length + 1);
            setPersisted((prev) => ({
              ...prev,
              kits: [...prev.kits, next],
              activeKitId: next.id,
            }));
          }}
          onCloseKitTab={(id) => {
            setPersisted((prev) => {
              if (prev.kits.length <= 1) return prev;
              const remaining = prev.kits.filter((k) => k.id !== id);
              return {
                ...prev,
                kits: remaining,
                activeKitId:
                  prev.activeKitId === id ? remaining[0].id : prev.activeKitId,
              };
            });
          }}
          onUpdateKit={(id, updater) =>
            setPersisted((prev) => ({
              ...prev,
              kits: prev.kits.map((k) => (k.id === id ? updater(k) : k)),
            }))
          }
          onDropFilesIntoKit={handleAddFilesToKit}
          onReorderKitItems={handleReorderKitItems}
          onAuditionKitItem={(item) => {
            setActivePane("kit");
            triggerAudition(item.file, false, item.slice ?? null);
          }}
          onEditKitItemSlice={(item) =>
            setSlicerTarget({
              file: item.file,
              editingItem: item.slice ? item : null,
            })
          }
          onOpenProfiles={(profileId) => {
            setEditingProfileId(profileId);
            setShowProfileModal(true);
          }}
          onOpenExportModal={() => setShowExportModal(true)}
        />
      </main>

      <WaveformBar
        activeFile={focusedFile}
        activeSlice={activeSlice}
        effectiveBpm={
          focusedFile
            ? persisted.bpmOverrides[focusedFile.path] ?? focusedFile.bpm
            : null
        }
        bpmSource={
          focusedFile
            ? persisted.bpmOverrides[focusedFile.path]
              ? "manual"
              : focusedFile.bpmSource
            : null
        }
        waveform={waveform}
        waveformLoading={waveformLoading}
        playback={playback}
        audioPrefs={persisted.audioPrefs}
        onTogglePlayPause={handleTogglePlayPause}
        onStop={() => {
          stopAudio();
          setPlayback((p) => ({
            ...p,
            isPlaying: false,
            isPaused: false,
            positionSecs: 0,
          }));
        }}
        onSeek={handleSeek}
        onToggleLoop={() => {
          const next = !persisted.audioPrefs.loopEnabled;
          setPersisted((prev) => ({
            ...prev,
            audioPrefs: { ...prev.audioPrefs, loopEnabled: next },
          }));
          setAudioLoop(next);
        }}
        onToggleAutoPlay={() =>
          setPersisted((prev) => ({
            ...prev,
            audioPrefs: {
              ...prev.audioPrefs,
              autoPlayOnNav: !prev.audioPrefs.autoPlayOnNav,
            },
          }))
        }
        onChangeVolume={(vol) => {
          setPersisted((prev) => ({
            ...prev,
            audioPrefs: { ...prev.audioPrefs, volume: vol },
          }));
          setAudioVolume(vol);
        }}
        onOpenSlicer={() => {
          if (focusedFile && !focusedFile.error) {
            setSlicerTarget({ file: focusedFile, editingItem: null });
          }
        }}
        onAdjustBpm={handleAdjustBpm}
      />

      {slicerTarget && (
        <SlicerModal
          file={slicerTarget.file}
          editingItem={slicerTarget.editingItem}
          volume={persisted.audioPrefs.volume}
          loopEnabled={persisted.audioPrefs.loopEnabled}
          playback={playback}
          onAddSlicesToKit={handleAddSlicesToKit}
          onCreateKitFromSlices={handleCreateKitFromSlices}
          onUpdateExistingSlice={handleUpdateExistingSlice}
          onClose={() => setSlicerTarget(null)}
        />
      )}

      {showProfileModal && (
        <ProfileModal
          profiles={persisted.profiles}
          initialProfileId={editingProfileId}
          onSaveProfiles={(nextProfiles: SamplerProfile[]) =>
            setPersisted((prev) => ({
              ...prev,
              profiles: nextProfiles,
            }))
          }
          onClose={() => setShowProfileModal(false)}
        />
      )}

      {showExportModal && (
        <ExportModal
          kit={activeKit}
          profile={activeProfile}
          defaultDestination={persisted.lastDestinationDir}
          onChangeKitName={(name) =>
            setPersisted((prev) => ({
              ...prev,
              kits: prev.kits.map((k) =>
                k.id === activeKit.id ? { ...k, name } : k
              ),
            }))
          }
          onChangeDestination={(dest) =>
            setPersisted((prev) => ({ ...prev, lastDestinationDir: dest }))
          }
          onClose={() => setShowExportModal(false)}
        />
      )}
    </div>
  );
}

export default App;
