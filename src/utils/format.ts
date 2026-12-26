export function formatSampleRate(hz: number): string {
  if (!hz) return "—";
  if (hz >= 1000) {
    const khz = hz / 1000;
    return Number.isInteger(khz) ? `${khz} kHz` : `${khz.toFixed(1)} kHz`;
  }
  return `${hz} Hz`;
}

export function formatBitDepth(bits: number | null, encoding?: string): string {
  if (!bits) return "—";
  if (bits === 32 && encoding === "IEEE Float") return "32f";
  return `${bits}-bit`;
}

export function formatChannels(ch: number): string {
  if (!ch) return "—";
  if (ch === 1) return "Mono";
  if (ch === 2) return "Stereo";
  return `${ch}ch`;
}

export function formatDuration(secs: number): string {
  if (!Number.isFinite(secs) || secs <= 0) return "0.00s";
  if (secs < 10) return `${secs.toFixed(2)}s`;
  if (secs < 60) return `${secs.toFixed(1)}s`;
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}:${rem.toFixed(1).padStart(4, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatBitRate(kbps: number): string {
  if (!kbps) return "—";
  return `${kbps.toLocaleString()} kbps`;
}

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function formatMidiNote(note: number | null): string {
  if (note === null || note === undefined || note > 127) return "—";
  const octave = Math.floor(note / 12) - 1;
  return `${NOTE_NAMES[note % 12]}${octave}`;
}

export function formatBpm(
  bpm: number | null | undefined,
  source?: "metadata" | "filename" | "estimated" | "manual" | null
): string {
  if (!bpm || !Number.isFinite(bpm) || bpm <= 0) return "—";
  const rounded = Number.isInteger(bpm) ? String(bpm) : bpm.toFixed(1).replace(/\.0$/, "");
  return source === "estimated" ? `~${rounded}` : rounded;
}
