import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  X,
  Scissors,
  Minus,
  Plus,
  Play,
  Square,
  Link2,
  Unlink2,
  Sparkles,
  Grid,
  ZoomIn,
  ZoomOut,
  FolderPlus,
  Check,
  Waves,
} from "lucide-react";
import { AudioFileInfo, KitItem, PlaybackStatus, SliceSpec, WaveformData } from "../types";
import {
  detectTransients,
  getWaveform,
  playAudio,
  playAudioRange,
  stopAudio,
} from "../hooks/useTauriBackend";
import { formatDuration } from "../utils/format";

interface EditableSlice {
  id: string;
  startSecs: number;
  endSecs: number;
  selected: boolean;
  customName?: string;
}

export interface SliceCreationResult {
  file: AudioFileInfo;
  customFilename: string;
  slice: SliceSpec;
}

interface SlicerModalProps {
  file: AudioFileInfo;
  editingItem?: KitItem | null;
  volume: number;
  loopEnabled: boolean;
  playback: PlaybackStatus;
  onAddSlicesToKit: (slices: SliceCreationResult[]) => void;
  onCreateKitFromSlices: (kitName: string, slices: SliceCreationResult[]) => void;
  onUpdateExistingSlice?: (uid: string, customFilename: string, slice: SliceSpec) => void;
  onClose: () => void;
}

const PAD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "q", "w", "e", "r", "t", "y", "u", "i"];
const PAD_KEY_LABELS = ["1", "2", "3", "4", "5", "6", "7", "8", "Q", "W", "E", "R", "T", "Y", "U", "I"];

const SLICE_COLORS = [
  "rgba(245, 158, 11, 0.16)",
  "rgba(56, 189, 248, 0.15)",
  "rgba(52, 211, 153, 0.15)",
  "rgba(192, 132, 252, 0.15)",
];

function stripExt(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx > 0 ? filename.slice(0, idx) : filename;
}

function buildEqualSlices(duration: number, count: number): EditableSlice[] {
  const n = Math.max(1, Math.min(16, count));
  const len = Math.max(0.05, duration);
  return Array.from({ length: n }, (_, i) => ({
    id: `sl-${i}-${Date.now()}`,
    startSecs: (i / n) * len,
    endSecs: ((i + 1) / n) * len,
    selected: true,
  }));
}

function buildSlicesFromStarts(starts: number[], duration: number): EditableSlice[] {
  const len = Math.max(0.05, duration);
  const clean = starts
    .map((t) => Math.max(0, Math.min(len - 0.015, t)))
    .sort((a, b) => a - b);
  if (clean.length === 0) {
    return buildEqualSlices(len, 1);
  }
  return clean.slice(0, 16).map((start, i) => {
    const end = i + 1 < clean.length ? clean[i + 1] : len;
    return {
      id: `sl-tr-${i}-${Date.now()}`,
      startSecs: start,
      endSecs: Math.max(start + 0.015, end),
      selected: true,
    };
  });
}

export const SlicerModal: React.FC<SlicerModalProps> = ({
  file,
  editingItem,
  volume,
  loopEnabled,
  playback,
  onAddSlicesToKit,
  onCreateKitFromSlices,
  onUpdateExistingSlice,
  onClose,
}) => {
  const isEditingSingle = Boolean(editingItem?.slice);
  const initialDuration = Math.max(0.05, file.durationSecs || 1);

  const [waveform, setWaveform] = useState<WaveformData | null>(null);
  const [loadingWf, setLoadingWf] = useState(true);
  const [mode, setMode] = useState<"equal" | "transients">("equal");
  const [sliceCount, setSliceCount] = useState<number>(isEditingSingle ? 1 : 8);
  const [sensitivity, setSensitivity] = useState<number>(0.6);
  const [detectingTransients, setDetectingTransients] = useState(false);

  const [linkAdjacent, setLinkAdjacent] = useState<boolean>(!isEditingSingle);
  const [zeroCrossing, setZeroCrossing] = useState<boolean>(
    editingItem?.slice?.zeroCrossing ?? true
  );
  const [declickFade, setDeclickFade] = useState<boolean>(
    editingItem?.slice ? editingItem.slice.declickFadeMs > 0 : true
  );

  const [zoom, setZoom] = useState<number>(1);
  const [viewStart, setViewStart] = useState<number>(0); // 0..1 normalized
  const [baseName, setBaseName] = useState<string>(() => stripExt(file.filename));

  const [slices, setSlices] = useState<EditableSlice[]>(() => {
    if (editingItem?.slice) {
      return [
        {
          id: "edit-single",
          startSecs: editingItem.slice.startSecs,
          endSecs: editingItem.slice.endSecs,
          selected: true,
          customName: editingItem.customFilename || undefined,
        },
      ];
    }
    return buildEqualSlices(initialDuration, 8);
  });

  const [activeSliceIdx, setActiveSliceIdx] = useState<number>(0);
  const [hoverCursor, setHoverCursor] = useState<"default" | "ew-resize" | "pointer">("default");

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{
    sliceIdx: number;
    edge: "start" | "end";
    linkedNeighborIdx: number | null;
  } | null>(null);

  const duration = Math.max(0.05, waveform?.durationSecs || file.durationSecs || 1);
  const viewSpan = 1 / zoom;
  const clampedViewStart = Math.max(0, Math.min(1 - viewSpan, viewStart));
  const viewEnd = clampedViewStart + viewSpan;

  // Fetch high-res waveform (1200 buckets) for crisp zoomed slicing
  useEffect(() => {
    let cancelled = false;
    setLoadingWf(true);
    getWaveform(file.path, 1200)
      .then((wf) => {
        if (!cancelled) {
          setWaveform(wf);
          setLoadingWf(false);
          if (!isEditingSingle && wf.durationSecs > 0 && Math.abs(wf.durationSecs - initialDuration) > 0.05) {
            setSlices(buildEqualSlices(wf.durationSecs, sliceCount));
          }
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingWf(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.path]);

  // Apply equal divisions or transient detection when user adjusts mode / count / sensitivity
  const applySliceCount = useCallback(
    async (nextCount: number, nextMode: "equal" | "transients", nextSens: number) => {
      const clamped = Math.max(1, Math.min(16, nextCount));
      setSliceCount(clamped);
      setActiveSliceIdx((prev) => Math.min(prev, clamped - 1));

      if (nextMode === "equal") {
        setSlices(buildEqualSlices(duration, clamped));
      } else {
        setDetectingTransients(true);
        try {
          const starts = await detectTransients(file.path, clamped, nextSens);
          const next = buildSlicesFromStarts(starts, duration);
          setSlices(next);
          setSliceCount(next.length);
          setActiveSliceIdx(0);
        } catch {
          setSlices(buildEqualSlices(duration, clamped));
        } finally {
          setDetectingTransients(false);
        }
      }
    },
    [duration, file.path]
  );

  const previewSlice = useCallback(
    (idx: number, sliceList?: EditableSlice[]) => {
      const list = sliceList || slices;
      const sl = list[idx];
      if (!sl) return;
      setActiveSliceIdx(idx);
      playAudioRange(file.path, sl.startSecs, sl.endSecs, loopEnabled, volume);
    },
    [file.path, loopEnabled, slices, volume]
  );

  const previewFull = useCallback(() => {
    playAudio(file.path, loopEnabled, volume);
  }, [file.path, loopEnabled, volume]);

  // Keyboard shortcuts inside slicer: 1-8, Q-I fire pads; Space replays active slice; Esc closes
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT");

      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (isInput) return;

      if (e.key === " ") {
        e.preventDefault();
        if (e.shiftKey) {
          previewFull();
        } else {
          previewSlice(activeSliceIdx);
        }
        return;
      }

      const keyLower = e.key.toLowerCase();
      const padIdx = PAD_KEYS.indexOf(keyLower);
      if (padIdx >= 0 && padIdx < slices.length && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        previewSlice(padIdx);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeSliceIdx, onClose, previewFull, previewSlice, slices.length]);

  // Coordinate conversions between canvas X and audio seconds
  const timeToX = useCallback(
    (secs: number, width: number) => {
      const norm = secs / duration;
      return ((norm - clampedViewStart) / viewSpan) * width;
    },
    [clampedViewStart, duration, viewSpan]
  );

  const xToTime = useCallback(
    (x: number, width: number) => {
      const frac = x / Math.max(1, width);
      const norm = clampedViewStart + frac * viewSpan;
      return Math.max(0, Math.min(duration, norm * duration));
    },
    [clampedViewStart, duration, viewSpan]
  );

  // Draw zoomable waveform + shaded slice regions + Start/End handles + live playhead
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));

    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const styles = getComputedStyle(document.documentElement);
    const waveColor = styles.getPropertyValue("--wave-unplayed").trim() || "#556480";
    const activeWaveColor = styles.getPropertyValue("--accent-amber").trim() || "#f59e0b";
    const startColor = styles.getPropertyValue("--accent-green").trim() || "#34d399";
    const endColor = styles.getPropertyValue("--accent-amber").trim() || "#f59e0b";
    const playheadColor = styles.getPropertyValue("--accent-cyan").trim() || "#38bdf8";
    const borderColor = styles.getPropertyValue("--border-subtle").trim() || "#242b3b";
    const textColor = styles.getPropertyValue("--text-primary").trim() || "#eef2f8";

    const midY = height / 2;

    // 1. Shaded slice regions
    slices.forEach((sl, idx) => {
      const x1 = timeToX(sl.startSecs, width);
      const x2 = timeToX(sl.endSecs, width);
      if (x2 < 0 || x1 > width) return;
      const drawX1 = Math.max(0, x1);
      const drawX2 = Math.min(width, x2);
      const isAct = idx === activeSliceIdx;

      ctx.fillStyle = isAct
        ? "rgba(245, 158, 11, 0.22)"
        : sl.selected
        ? SLICE_COLORS[idx % SLICE_COLORS.length]
        : "rgba(100, 116, 139, 0.08)";
      ctx.fillRect(drawX1, 0, Math.max(1, drawX2 - drawX1), height);

      // Slice number tag at top-left of region
      if (drawX2 - drawX1 >= 22) {
        ctx.fillStyle = isAct ? activeWaveColor : textColor;
        ctx.font = "600 11px 'SF Mono', ui-monospace, monospace";
        ctx.fillText(String(idx + 1).padStart(2, "0"), drawX1 + 6, 16);
      }
    });

    // 2. Center line
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    // 3. Waveform peaks within [clampedViewStart, viewEnd]
    const peaks = waveform?.peaks;
    if (peaks && peaks.length > 0) {
      const startIdx = Math.floor(clampedViewStart * peaks.length);
      const endIdx = Math.min(peaks.length, Math.ceil(viewEnd * peaks.length));
      const visibleCount = Math.max(1, endIdx - startIdx);
      const step = width / visibleCount;
      const barW = Math.max(1, step - 0.6);
      const maxAmpH = height * 0.40;
      const actSlice = slices[activeSliceIdx];

      for (let i = startIdx; i < endIdx; i++) {
        const t = (i / peaks.length) * duration;
        const x = (i - startIdx) * step;
        const amp = Math.max(0.025, peaks[i]) * maxAmpH;
        const inActive = actSlice && t >= actSlice.startSecs && t <= actSlice.endSecs;
        ctx.fillStyle = inActive ? activeWaveColor : waveColor;
        ctx.fillRect(x, midY - amp, barW, amp * 2);
      }
    }

    // 4. Slice Start (top flag, green) & End (bottom flag, amber) draggable handles
    slices.forEach((sl, idx) => {
      const isAct = idx === activeSliceIdx;
      const sx = timeToX(sl.startSecs, width);
      const ex = timeToX(sl.endSecs, width);

      // Start line & top handle
      if (sx >= -10 && sx <= width + 10) {
        ctx.strokeStyle = isAct ? startColor : "rgba(52, 211, 153, 0.75)";
        ctx.lineWidth = isAct ? 2 : 1.25;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, height);
        ctx.stroke();

        // Top-pointing handle flag for Start
        ctx.fillStyle = startColor;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx + 10, 0);
        ctx.lineTo(sx, 11);
        ctx.closePath();
        ctx.fill();
      }

      // End line & bottom handle
      if (ex >= -10 && ex <= width + 10) {
        ctx.strokeStyle = isAct ? endColor : "rgba(245, 158, 11, 0.72)";
        ctx.lineWidth = isAct ? 2 : 1.25;
        ctx.setLineDash(isAct ? [] : [4, 3]);
        ctx.beginPath();
        ctx.moveTo(ex, 0);
        ctx.lineTo(ex, height);
        ctx.stroke();
        ctx.setLineDash([]);

        // Bottom-left pointing handle flag for End
        ctx.fillStyle = endColor;
        ctx.beginPath();
        ctx.moveTo(ex, height);
        ctx.lineTo(ex - 10, height);
        ctx.lineTo(ex, height - 11);
        ctx.closePath();
        ctx.fill();
      }
    });

    // 5. Live playhead
    if (playback.path === file.path && (playback.isPlaying || playback.isPaused)) {
      const px = timeToX(playback.positionSecs, width);
      if (px >= 0 && px <= width) {
        ctx.fillStyle = playheadColor;
        ctx.fillRect(px - 1, 0, 2, height);
      }
    }
  }, [
    waveform,
    slices,
    activeSliceIdx,
    clampedViewStart,
    viewEnd,
    duration,
    playback.path,
    playback.isPlaying,
    playback.isPaused,
    playback.positionSecs,
    file.path,
    timeToX,
  ]);

  // Hit-test mouse position against slice Start/End handles
  const hitTestHandle = useCallback(
    (x: number, y: number, width: number, height: number) => {
      const tol = 9;
      // Check active slice first so overlapping boundaries prioritize the selected slice
      const order = [
        activeSliceIdx,
        ...slices.map((_, i) => i).filter((i) => i !== activeSliceIdx),
      ];

      for (const idx of order) {
        const sl = slices[idx];
        if (!sl) continue;
        const sx = timeToX(sl.startSecs, width);
        const ex = timeToX(sl.endSecs, width);

        const distS = Math.abs(x - sx);
        const distE = Math.abs(x - ex);

        if (distS <= tol && distE <= tol) {
          return { sliceIdx: idx, edge: y < height / 2 ? ("start" as const) : ("end" as const) };
        }
        if (distS <= tol) {
          return { sliceIdx: idx, edge: "start" as const };
        }
        if (distE <= tol) {
          return { sliceIdx: idx, edge: "end" as const };
        }
      }
      return null;
    },
    [activeSliceIdx, slices, timeToX]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const hit = hitTestHandle(x, y, rect.width, rect.height);
    if (hit) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setActiveSliceIdx(hit.sliceIdx);

      // Detect if adjacent slice shares this boundary for Link Adjacent mode
      let linkedNeighborIdx: number | null = null;
      if (linkAdjacent) {
        const cur = slices[hit.sliceIdx];
        if (hit.edge === "end" && hit.sliceIdx + 1 < slices.length) {
          if (Math.abs(slices[hit.sliceIdx + 1].startSecs - cur.endSecs) < 0.025) {
            linkedNeighborIdx = hit.sliceIdx + 1;
          }
        } else if (hit.edge === "start" && hit.sliceIdx > 0) {
          if (Math.abs(slices[hit.sliceIdx - 1].endSecs - cur.startSecs) < 0.025) {
            linkedNeighborIdx = hit.sliceIdx - 1;
          }
        }
      }

      dragRef.current = {
        sliceIdx: hit.sliceIdx,
        edge: hit.edge,
        linkedNeighborIdx,
      };
      return;
    }

    // Otherwise click inside a slice region to select & audition it
    const t = xToTime(x, rect.width);
    const hitIdx = slices.findIndex((sl) => t >= sl.startSecs && t <= sl.endSecs);
    if (hitIdx >= 0) {
      previewSlice(hitIdx);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (dragRef.current) {
      const { sliceIdx, edge, linkedNeighborIdx } = dragRef.current;
      const t = xToTime(x, rect.width);
      const minLen = 0.015;

      setSlices((prev) =>
        prev.map((sl, i) => {
          if (i === sliceIdx) {
            if (edge === "start") {
              const minBound =
                linkedNeighborIdx !== null ? prev[linkedNeighborIdx].startSecs + minLen : 0;
              const nextStart = Math.max(minBound, Math.min(sl.endSecs - minLen, t));
              return { ...sl, startSecs: nextStart };
            } else {
              const maxBound =
                linkedNeighborIdx !== null ? prev[linkedNeighborIdx].endSecs - minLen : duration;
              const nextEnd = Math.min(maxBound, Math.max(sl.startSecs + minLen, t));
              return { ...sl, endSecs: nextEnd };
            }
          }
          if (linkedNeighborIdx !== null && i === linkedNeighborIdx) {
            if (edge === "end") {
              const clamped = Math.min(
                sl.endSecs - minLen,
                Math.max(prev[sliceIdx].startSecs + minLen, t)
              );
              return { ...sl, startSecs: clamped };
            } else {
              const clamped = Math.max(
                sl.startSecs + minLen,
                Math.min(prev[sliceIdx].endSecs - minLen, t)
              );
              return { ...sl, endSecs: clamped };
            }
          }
          return sl;
        })
      );
      return;
    }

    const hit = hitTestHandle(x, y, rect.width, rect.height);
    if (hit) {
      setHoverCursor("ew-resize");
    } else {
      const t = xToTime(x, rect.width);
      const inside = slices.some((sl) => t >= sl.startSecs && t <= sl.endSecs);
      setHoverCursor(inside ? "pointer" : "default");
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current) return;
    const idx = dragRef.current.sliceIdx;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    // Audition the freshly adjusted slice so you immediately hear the new start/end
    previewSlice(idx);
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const cursorFrac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const focusNorm = clampedViewStart + cursorFrac * viewSpan;

    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && zoom > 1) {
      const panDelta = (e.deltaX / rect.width) * viewSpan;
      setViewStart((prev) => Math.max(0, Math.min(1 - viewSpan, prev + panDelta)));
      return;
    }

    const factor = e.deltaY < 0 ? 1.25 : 0.8;
    const nextZoom = Math.max(1, Math.min(16, zoom * factor));
    const nextSpan = 1 / nextZoom;
    const nextStart = Math.max(0, Math.min(1 - nextSpan, focusNorm - cursorFrac * nextSpan));
    setZoom(nextZoom);
    setViewStart(nextStart);
  };

  const resolveSliceFilename = (sl: EditableSlice, idx: number): string => {
    if (sl.customName && sl.customName.trim()) {
      const n = sl.customName.trim();
      return n.toLowerCase().endsWith(".wav") ? n : `${n}.wav`;
    }
    const cleanBase = baseName.trim() || stripExt(file.filename);
    const num = String(idx + 1).padStart(2, "0");
    return `${cleanBase}_${num}.wav`;
  };

  const buildPayload = (onlySelected: boolean): SliceCreationResult[] => {
    return slices
      .map((sl, idx) => ({ sl, idx }))
      .filter(({ sl }) => (!onlySelected ? true : sl.selected))
      .map(({ sl, idx }) => ({
        file,
        customFilename: resolveSliceFilename(sl, idx),
        slice: {
          startSecs: Number(sl.startSecs.toFixed(4)),
          endSecs: Number(sl.endSecs.toFixed(4)),
          zeroCrossing,
          declickFadeMs: declickFade ? 2 : 0,
        },
      }));
  };

  const selectedCount = slices.filter((s) => s.selected).length;
  const activeSlice = slices[activeSliceIdx] || slices[0];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-slicer" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="modal-header">
          <div>
            <h2 className="slicer-title">
              <Scissors size={16} className="accent-icon" />
              <span>
                {isEditingSingle ? "Fine-Tune Kit Slice" : "Sample Slicer"} — {file.filename}
              </span>
            </h2>
            <p className="modal-subtitle">
              Drag <span className="legend-start">green Start</span> and{" "}
              <span className="legend-end">amber End</span> markers on the waveform. Scroll to zoom.
              Press <kbd>1</kbd>–<kbd>8</kbd> / <kbd>Q</kbd>–<kbd>I</kbd> to trigger pads.
            </p>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {/* Slicer Controls Toolbar */}
        <div className="slicer-toolbar">
          {!isEditingSingle && (
            <>
              <div className="segmented-group">
                <button
                  className={`seg-btn ${mode === "equal" ? "active" : ""}`}
                  onClick={() => {
                    setMode("equal");
                    applySliceCount(sliceCount, "equal", sensitivity);
                  }}
                >
                  <Grid size={13} />
                  <span>Equal Grid</span>
                </button>
                <button
                  className={`seg-btn ${mode === "transients" ? "active" : ""}`}
                  onClick={() => {
                    setMode("transients");
                    applySliceCount(sliceCount, "transients", sensitivity);
                  }}
                >
                  <Sparkles size={13} />
                  <span>{detectingTransients ? "Detecting…" : "Auto-Transients"}</span>
                </button>
              </div>

              <div className="slice-stepper">
                <span className="stepper-label">Slices</span>
                <button
                  className="icon-btn-tiny"
                  disabled={sliceCount <= 1}
                  onClick={() => applySliceCount(sliceCount - 1, mode, sensitivity)}
                  title="Remove slice"
                >
                  <Minus size={13} />
                </button>
                <span className="stepper-value mono">{sliceCount}</span>
                <button
                  className="icon-btn-tiny"
                  disabled={sliceCount >= 16}
                  onClick={() => applySliceCount(sliceCount + 1, mode, sensitivity)}
                  title="Add slice (max 16)"
                >
                  <Plus size={13} />
                </button>
                <div className="preset-pills">
                  {[2, 4, 8, 16].map((n) => (
                    <button
                      key={n}
                      className={`mini-preset ${sliceCount === n ? "active" : ""}`}
                      onClick={() => applySliceCount(n, mode, sensitivity)}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              {mode === "transients" && (
                <div className="sensitivity-wrap">
                  <span className="stepper-label">Sens</span>
                  <input
                    type="range"
                    min={0.1}
                    max={0.95}
                    step={0.05}
                    value={sensitivity}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setSensitivity(val);
                      applySliceCount(sliceCount, "transients", val);
                    }}
                  />
                </div>
              )}
            </>
          )}

          <div className="slicer-toggles-right">
            {!isEditingSingle && (
              <button
                className={`btn-pill-toggle ${linkAdjacent ? "active" : ""}`}
                onClick={() => setLinkAdjacent((v) => !v)}
                title="When on, dragging a shared boundary moves adjacent slice Start and End together"
              >
                {linkAdjacent ? <Link2 size={13} /> : <Unlink2 size={13} />}
                <span>Link Adjacent</span>
              </button>
            )}

            <button
              className={`btn-pill-toggle ${zeroCrossing ? "active" : ""}`}
              onClick={() => setZeroCrossing((v) => !v)}
              title="Snap exported slice boundaries to nearest zero-crossing to avoid clicks"
            >
              <Waves size={13} />
              <span>Zero-Cross</span>
            </button>

            <button
              className={`btn-pill-toggle ${declickFade ? "active" : ""}`}
              onClick={() => setDeclickFade((v) => !v)}
              title="Apply a clean 2ms de-click fade-in and fade-out when exporting slices"
            >
              <span>2ms Fade</span>
            </button>
          </div>
        </div>

        {/* Zoomable Waveform Canvas */}
        <div className="slicer-canvas-section">
          <div className="slicer-canvas-top">
            <div className="slicer-active-readout mono">
              {activeSlice && (
                <>
                  <strong>Slice {String(activeSliceIdx + 1).padStart(2, "0")}:</strong>{" "}
                  <span className="legend-start">S {formatDuration(activeSlice.startSecs)}</span>
                  {" → "}
                  <span className="legend-end">E {formatDuration(activeSlice.endSecs)}</span>
                  {" · "}
                  <span>Len {formatDuration(activeSlice.endSecs - activeSlice.startSecs)}</span>
                </>
              )}
            </div>
            <div className="slicer-zoom-controls">
              <button className="btn btn-secondary btn-xs" onClick={previewFull}>
                <Play size={11} />
                <span>Play Full</span>
              </button>
              <button
                className="icon-btn-tiny"
                onClick={() => stopAudio()}
                title="Stop playback"
              >
                <Square size={11} />
              </button>
              <span className="zoom-sep" />
              <button
                className="icon-btn-tiny"
                disabled={zoom <= 1}
                onClick={() => {
                  const nz = Math.max(1, zoom / 1.5);
                  setZoom(nz);
                  setViewStart((prev) => Math.max(0, Math.min(1 - 1 / nz, prev)));
                }}
                title="Zoom out"
              >
                <ZoomOut size={13} />
              </button>
              <span className="mono zoom-label">{zoom.toFixed(1)}×</span>
              <button
                className="icon-btn-tiny"
                disabled={zoom >= 16}
                onClick={() => setZoom((z) => Math.min(16, z * 1.5))}
                title="Zoom in"
              >
                <ZoomIn size={13} />
              </button>
              {zoom > 1 && (
                <button
                  className="mini-preset"
                  onClick={() => {
                    setZoom(1);
                    setViewStart(0);
                  }}
                >
                  Fit
                </button>
              )}
            </div>
          </div>

          <div className="slicer-canvas-wrap">
            <canvas
              ref={canvasRef}
              className="slicer-canvas"
              style={{ cursor: hoverCursor }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onWheel={handleWheelZoom}
            />
            {loadingWf && <span className="waveform-loading-tag">Decoding high-res waveform…</span>}
          </div>

          {zoom > 1 && (
            <div className="slicer-pan-bar">
              <input
                type="range"
                min={0}
                max={Math.max(0.0001, 1 - viewSpan)}
                step={0.002}
                value={clampedViewStart}
                onChange={(e) => setViewStart(parseFloat(e.target.value))}
                aria-label="Pan waveform"
              />
            </div>
          )}

          {/* 1-16 Mini Pad Audition Strip */}
          {!isEditingSingle && (
            <div className="slicer-pad-strip">
              {slices.map((sl, idx) => {
                const isAct = idx === activeSliceIdx;
                return (
                  <button
                    key={sl.id}
                    className={`slice-pad ${isAct ? "active" : ""} ${
                      !sl.selected ? "muted" : ""
                    }`}
                    onClick={() => previewSlice(idx)}
                    title={`Preview Slice ${idx + 1} (${formatDuration(sl.startSecs)}–${formatDuration(sl.endSecs)}) · Key: ${PAD_KEY_LABELS[idx]}`}
                  >
                    <span className="pad-num mono">{String(idx + 1).padStart(2, "0")}</span>
                    <span className="pad-key">{PAD_KEY_LABELS[idx]}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Naming & Per-Slice List */}
        <div className="slicer-list-section">
          <div className="slicer-list-header">
            {!isEditingSingle ? (
              <>
                <div className="slicer-prefix-box">
                  <span>Base Name:</span>
                  <input
                    type="text"
                    value={baseName}
                    onChange={(e) => setBaseName(e.target.value)}
                    placeholder="Slice prefix"
                  />
                </div>
                <div className="slicer-select-btns">
                  <button
                    className="btn-link"
                    onClick={() =>
                      setSlices((prev) => prev.map((s) => ({ ...s, selected: true })))
                    }
                  >
                    Select All
                  </button>
                  <span className="muted-text">·</span>
                  <button
                    className="btn-link"
                    onClick={() =>
                      setSlices((prev) => prev.map((s) => ({ ...s, selected: false })))
                    }
                  >
                    None
                  </button>
                </div>
              </>
            ) : (
              <div className="slicer-prefix-box">
                <span>Slice Filename:</span>
                <input
                  type="text"
                  value={slices[0]?.customName ?? resolveSliceFilename(slices[0], 0)}
                  onChange={(e) =>
                    setSlices((prev) =>
                      prev.map((s, i) =>
                        i === 0 ? { ...s, customName: e.target.value } : s
                      )
                    )
                  }
                />
              </div>
            )}
          </div>

          {!isEditingSingle && (
            <div className="slicer-rows-scroll">
              {slices.map((sl, idx) => (
                <div
                  key={sl.id}
                  className={`slicer-item-row ${idx === activeSliceIdx ? "active" : ""}`}
                  onClick={() => setActiveSliceIdx(idx)}
                >
                  <input
                    type="checkbox"
                    checked={sl.selected}
                    onChange={(e) => {
                      e.stopPropagation();
                      setSlices((prev) =>
                        prev.map((s, i) =>
                          i === idx ? { ...s, selected: e.target.checked } : s
                        )
                      );
                    }}
                  />
                  <span className="slice-idx mono">{String(idx + 1).padStart(2, "0")}</span>
                  <input
                    type="text"
                    className="slice-name-input"
                    value={sl.customName ?? resolveSliceFilename(sl, idx)}
                    onChange={(e) =>
                      setSlices((prev) =>
                        prev.map((s, i) =>
                          i === idx ? { ...s, customName: e.target.value } : s
                        )
                      )
                    }
                    onClick={(e) => e.stopPropagation()}
                  />
                  <span className="slice-range mono">
                    {formatDuration(sl.startSecs)} – {formatDuration(sl.endSecs)} (
                    {formatDuration(sl.endSecs - sl.startSecs)})
                  </span>
                  <button
                    className="icon-btn-tiny"
                    onClick={(e) => {
                      e.stopPropagation();
                      previewSlice(idx);
                    }}
                    title="Audition slice"
                  >
                    <Play size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="modal-footer slicer-footer">
          <button className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>

          {isEditingSingle && editingItem && onUpdateExistingSlice ? (
            <button
              className="btn btn-primary"
              onClick={() => {
                const sl = slices[0];
                onUpdateExistingSlice(editingItem.uid, resolveSliceFilename(sl, 0), {
                  startSecs: Number(sl.startSecs.toFixed(4)),
                  endSecs: Number(sl.endSecs.toFixed(4)),
                  zeroCrossing,
                  declickFadeMs: declickFade ? 2 : 0,
                });
                onClose();
              }}
            >
              <Check size={14} />
              <span>Update Slice in Kit</span>
            </button>
          ) : (
            <div className="slicer-footer-actions">
              <button
                className="btn btn-secondary"
                disabled={selectedCount === 0}
                onClick={() => {
                  onCreateKitFromSlices(
                    `${baseName.trim() || stripExt(file.filename)} Kit`,
                    buildPayload(true)
                  );
                  onClose();
                }}
                title="Create a new Kit tab populated with the selected slices"
              >
                <FolderPlus size={14} />
                <span>New Kit from Slices ({selectedCount})</span>
              </button>

              {selectedCount > 0 && selectedCount < slices.length && (
                <button
                  className="btn btn-secondary"
                  onClick={() => {
                    onAddSlicesToKit(buildPayload(true));
                    onClose();
                  }}
                >
                  <Plus size={14} />
                  <span>Add Selected ({selectedCount})</span>
                </button>
              )}

              <button
                className="btn btn-primary"
                disabled={slices.length === 0}
                onClick={() => {
                  onAddSlicesToKit(buildPayload(false));
                  onClose();
                }}
              >
                <Plus size={14} />
                <span>Add All {slices.length} to Active Kit</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
