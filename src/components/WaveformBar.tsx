import React, { useEffect, useRef } from "react";
import {
  Play,
  Pause,
  Square,
  Repeat,
  Volume2,
  VolumeX,
  Zap,
  AudioWaveform,
  Scissors,
} from "lucide-react";
import { AudioFileInfo, AudioPrefs, PlaybackStatus, SliceSpec, WaveformData } from "../types";
import {
  formatBitDepth,
  formatBitRate,
  formatBpm,
  formatBytes,
  formatChannels,
  formatDuration,
  formatMidiNote,
  formatSampleRate,
} from "../utils/format";

interface WaveformBarProps {
  activeFile: AudioFileInfo | null;
  activeSlice?: SliceSpec | null;
  effectiveBpm: number | null;
  bpmSource?: "metadata" | "filename" | "estimated" | "manual" | null;
  waveform: WaveformData | null;
  waveformLoading: boolean;
  playback: PlaybackStatus;
  audioPrefs: AudioPrefs;
  onTogglePlayPause: () => void;
  onStop: () => void;
  onSeek: (secs: number) => void;
  onToggleLoop: () => void;
  onToggleAutoPlay: () => void;
  onChangeVolume: (vol: number) => void;
  onOpenSlicer: () => void;
  onAdjustBpm: (multiplier: 0.5 | 2) => void;
}

export const WaveformBar: React.FC<WaveformBarProps> = ({
  activeFile,
  activeSlice,
  effectiveBpm,
  bpmSource,
  waveform,
  waveformLoading,
  playback,
  audioPrefs,
  onTogglePlayPause,
  onStop,
  onSeek,
  onToggleLoop,
  onToggleAutoPlay,
  onChangeVolume,
  onOpenSlicer,
  onAdjustBpm,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const isCurrentFileLoaded =
    Boolean(activeFile) && playback.path === activeFile?.path;
  const duration =
    waveform?.durationSecs ||
    activeFile?.durationSecs ||
    playback.durationSecs ||
    0;
  const position = isCurrentFileLoaded ? playback.positionSecs : 0;
  const progress = duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;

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
    const wavePlayed = styles.getPropertyValue("--accent-amber").trim() || "#f59e0b";
    const waveUnplayed = styles.getPropertyValue("--wave-unplayed").trim() || "#475569";
    const centerLine = styles.getPropertyValue("--border-subtle").trim() || "#2d3546";
    const playheadColor = styles.getPropertyValue("--accent-cyan").trim() || "#38bdf8";

    const midY = height / 2;

    // Highlight active kit slice window if auditioning a sliced kit item
    if (activeSlice && duration > 0) {
      const sx = (activeSlice.startSecs / duration) * width;
      const ex = (activeSlice.endSecs / duration) * width;
      ctx.fillStyle = "rgba(52, 211, 153, 0.16)";
      ctx.fillRect(sx, 0, Math.max(2, ex - sx), height);
      ctx.fillStyle = "#34d399";
      ctx.fillRect(sx, 0, 1.5, height);
      ctx.fillRect(ex - 1.5, 0, 1.5, height);
    }

    // Subtle center axis line
    ctx.strokeStyle = centerLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    const peaks = waveform?.peaks;
    if (!peaks || peaks.length === 0) return;

    const barCount = peaks.length;
    const step = width / barCount;
    const barW = Math.max(1, step - 0.8);
    const maxAmpH = height * 0.44;
    const playX = progress * width;

    for (let i = 0; i < barCount; i++) {
      const x = i * step;
      const amp = Math.max(0.03, peaks[i]) * maxAmpH;
      ctx.fillStyle = x <= playX && isCurrentFileLoaded && (playback.isPlaying || playback.isPaused)
        ? wavePlayed
        : waveUnplayed;
      ctx.fillRect(x, midY - amp, barW, amp * 2);
    }

    // Playhead hairline
    if (isCurrentFileLoaded && (playback.isPlaying || playback.isPaused || position > 0)) {
      ctx.fillStyle = playheadColor;
      ctx.fillRect(Math.min(width - 2, playX), 2, 2, height - 4);
    }
  }, [
    waveform,
    progress,
    isCurrentFileLoaded,
    playback.isPlaying,
    playback.isPaused,
    position,
    activeSlice,
    duration,
  ]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!activeFile || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    onSeek(frac * duration);
  };

  return (
    <footer className="waveform-bar">
      {/* Left: Transport Controls */}
      <div className="transport-controls">
        <button
          className="transport-play-btn"
          onClick={onTogglePlayPause}
          disabled={!activeFile || Boolean(activeFile.error)}
          title="Play / Pause / Replay (Space)"
        >
          {isCurrentFileLoaded && playback.isPlaying ? (
            <Pause size={16} />
          ) : (
            <Play size={16} style={{ marginLeft: 1 }} />
          )}
        </button>

        <button
          className="icon-btn"
          onClick={onStop}
          disabled={!isCurrentFileLoaded}
          title="Stop playback (Esc)"
        >
          <Square size={13} />
        </button>

        <button
          className={`btn-pill-toggle ${audioPrefs.loopEnabled ? "active" : ""}`}
          onClick={onToggleLoop}
          title="Loop sample playback (L)"
        >
          <Repeat size={13} />
          <span>Loop</span>
        </button>

        <button
          className={`btn-pill-toggle ${audioPrefs.autoPlayOnNav ? "active" : ""}`}
          onClick={onToggleAutoPlay}
          title="Auto-play immediately when selecting or navigating with arrow keys"
        >
          <Zap size={13} />
          <span>Auto-Play</span>
        </button>

        <button
          className="btn btn-secondary btn-xs"
          disabled={!activeFile || Boolean(activeFile.error)}
          onClick={onOpenSlicer}
          title="Open Sample Slicer (chop into up to 16 kit slices)"
        >
          <Scissors size={13} />
          <span>Slice</span>
        </button>

        <div className="volume-control" title={`Volume: ${Math.round(audioPrefs.volume * 100)}%`}>
          <button
            className="icon-btn-tiny"
            onClick={() => onChangeVolume(audioPrefs.volume > 0 ? 0 : 0.85)}
          >
            {audioPrefs.volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={audioPrefs.volume}
            onChange={(e) => onChangeVolume(parseFloat(e.target.value))}
          />
        </div>
      </div>

      {/* Center: Interactive Waveform */}
      <div className="waveform-stage">
        <div className="waveform-canvas-wrap">
          {!activeFile ? (
            <div className="waveform-placeholder">
              <AudioWaveform size={16} />
              <span>Select any sample to inspect waveform &amp; audition</span>
            </div>
          ) : activeFile.error ? (
            <div className="waveform-placeholder error-text">
              <span>Unreadable audio file: {activeFile.error}</span>
            </div>
          ) : (
            <>
              <canvas
                ref={canvasRef}
                className="waveform-canvas"
                onClick={handleCanvasClick}
                title="Click anywhere on waveform to seek"
              />
              {waveformLoading && <span className="waveform-loading-tag">Decoding…</span>}
            </>
          )}
        </div>
        <div className="waveform-time mono">
          <span>{formatDuration(position)}</span>
          <span className="time-sep">/</span>
          <span>{formatDuration(duration)}</span>
        </div>
      </div>

      {/* Right: Detailed WAV Inspector */}
      <div className="inspector-meta">
        {activeFile ? (
          <>
            <div className="inspector-title" title={activeFile.path}>
              <span className="inspector-filename">{activeFile.filename}</span>
              {activeFile.relativeDir && (
                <span className="inspector-subpath">{activeFile.relativeDir}</span>
              )}
            </div>
            <div className="inspector-chips mono">
              <span className="meta-chip">{formatSampleRate(activeFile.sampleRate)}</span>
              <span className="meta-chip">
                {formatBitDepth(activeFile.bitDepth, activeFile.encoding)} {activeFile.encoding}
              </span>
              <span className="meta-chip">{formatBitRate(activeFile.bitRateKbps)}</span>
              <span className="meta-chip">{formatChannels(activeFile.channels)}</span>
              <span className="meta-chip">{formatBytes(activeFile.sizeBytes)}</span>
              {effectiveBpm && (
                <span
                  className="meta-chip bpm-chip"
                  title={`Tempo (${bpmSource === "estimated" ? "estimated from audio" : bpmSource || "detected"})`}
                >
                  <span>{formatBpm(effectiveBpm, bpmSource)} BPM</span>
                  <button
                    className="bpm-adj-btn"
                    onClick={() => onAdjustBpm(0.5)}
                    title="Half-time (÷2)"
                  >
                    ÷2
                  </button>
                  <button
                    className="bpm-adj-btn"
                    onClick={() => onAdjustBpm(2)}
                    title="Double-time (×2)"
                  >
                    ×2
                  </button>
                </span>
              )}
              {activeFile.rootNote !== null && (
                <span className="meta-chip accent">Root {formatMidiNote(activeFile.rootNote)}</span>
              )}
              {activeFile.hasLoop && <span className="meta-chip accent">Loop Pts</span>}
            </div>
          </>
        ) : (
          <div className="inspector-empty">
            <span className="muted-text">
              Keys: <kbd>↑</kbd>/<kbd>↓</kbd> audition · <kbd>Space</kbd> replay ·{" "}
              <kbd>Enter</kbd> add to kit
            </span>
          </div>
        )}
      </div>
    </footer>
  );
};
