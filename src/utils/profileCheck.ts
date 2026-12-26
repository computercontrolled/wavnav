import { AudioFileInfo, KitItem, SamplerProfile } from "../types";
import { formatChannels, formatDuration, formatSampleRate } from "./format";

export interface ItemBadge {
  label: string;
  tone: "convert" | "warn" | "error" | "collision" | "slice";
}

export interface ResolvedKitItem {
  item: KitItem;
  exportFilename: string;
  willConvert: boolean;
  hadCollision: boolean;
  badges: ItemBadge[];
}

export interface KitSummary {
  resolvedItems: ResolvedKitItem[];
  totalBytes: number;
  convertCount: number;
  copyCount: number;
  collisionCount: number;
  warnings: string[];
}

function splitNameAndExt(filename: string): { stem: string; ext: string } {
  const idx = filename.lastIndexOf(".");
  if (idx <= 0) {
    return { stem: filename, ext: "" };
  }
  return {
    stem: filename.slice(0, idx),
    ext: filename.slice(idx),
  };
}

function sanitizeStem(stem: string, asciiOnly: boolean): string {
  let cleaned = stem.replace(/[\\/:*?"<>|]/g, "_").trim();
  if (asciiOnly) {
    cleaned = cleaned
      .normalize("NFKD")
      .replace(/[^\x20-\x7E]/g, "")
      .replace(/[^A-Za-z0-9._\- ]/g, "_")
      .replace(/\s+/g, "_");
  }
  cleaned = cleaned.replace(/_+/g, "_").replace(/^_+|_+$/g, "");
  return cleaned || "sample";
}

export function willFileConvert(file: AudioFileInfo, profile: SamplerProfile): boolean {
  if (file.extension.toLowerCase() !== "wav") {
    return true;
  }
  if (!profile.convertEnabled) {
    return false;
  }
  if (profile.targetSampleRate && file.sampleRate !== profile.targetSampleRate) {
    return true;
  }
  if (profile.targetBitDepth) {
    if (file.bitDepth !== profile.targetBitDepth) return true;
    if (profile.targetBitDepth === 32 && file.encoding !== "IEEE Float") return true;
    if (profile.targetBitDepth !== 32 && file.encoding !== "PCM") return true;
  }
  if (profile.targetChannels && file.channels !== profile.targetChannels) {
    return true;
  }
  if (profile.normalizeDb !== null) {
    return true;
  }
  return false;
}

export function computeItemBadges(file: AudioFileInfo, profile: SamplerProfile): ItemBadge[] {
  const badges: ItemBadge[] = [];
  if (file.error) {
    badges.push({ label: "Unreadable", tone: "error" });
    return badges;
  }

  const ext = file.extension.toLowerCase();
  if (ext !== "wav") {
    badges.push({ label: `${ext.toUpperCase()} → WAV`, tone: "convert" });
  }

  const tone: "convert" | "warn" = profile.convertEnabled ? "convert" : "warn";

  if (profile.targetSampleRate && file.sampleRate && file.sampleRate !== profile.targetSampleRate) {
    badges.push({
      label: profile.convertEnabled
        ? `${formatSampleRate(file.sampleRate)} → ${formatSampleRate(profile.targetSampleRate)}`
        : `${formatSampleRate(file.sampleRate)} ≠ ${formatSampleRate(profile.targetSampleRate)}`,
      tone,
    });
  }

  if (profile.targetBitDepth) {
    const bitMismatch =
      file.bitDepth !== profile.targetBitDepth ||
      (profile.targetBitDepth === 32 && file.encoding !== "IEEE Float") ||
      (profile.targetBitDepth !== 32 && file.encoding !== "PCM");
    if (bitMismatch) {
      const fromLabel = file.bitDepth
        ? file.bitDepth === 32 && file.encoding === "IEEE Float"
          ? "32f"
          : `${file.bitDepth}b`
        : "?";
      const toLabel = profile.targetBitDepth === 32 ? "32f" : `${profile.targetBitDepth}b`;
      badges.push({
        label: profile.convertEnabled ? `${fromLabel} → ${toLabel}` : `${fromLabel} ≠ ${toLabel}`,
        tone,
      });
    }
  }

  if (profile.targetChannels && file.channels && file.channels !== profile.targetChannels) {
    badges.push({
      label: profile.convertEnabled
        ? `${formatChannels(file.channels)} → ${formatChannels(profile.targetChannels)}`
        : `${formatChannels(file.channels)} ≠ ${formatChannels(profile.targetChannels)}`,
      tone,
    });
  }

  if (profile.convertEnabled && profile.normalizeDb !== null) {
    badges.push({
      label: `Norm ${profile.normalizeDb} dB`,
      tone: "convert",
    });
  }

  return badges;
}

export function analyzeKit(
  items: KitItem[],
  profile: SamplerProfile,
  autoNumberOverride?: boolean
): KitSummary {
  const usePrefix =
    autoNumberOverride !== undefined ? autoNumberOverride : profile.autoNumberPrefix;
  const padDigits = items.length >= 100 ? 3 : 2;
  const seenLower = new Map<string, number>();

  let totalBytes = 0;
  let convertCount = 0;
  let copyCount = 0;
  let collisionCount = 0;
  let errorCount = 0;

  const resolvedItems: ResolvedKitItem[] = items.map((item, idx) => {
    const sliceRatio =
      item.slice && item.file.durationSecs > 0
        ? Math.min(1, Math.max(0.01, (item.slice.endSecs - item.slice.startSecs) / item.file.durationSecs))
        : 1;
    totalBytes += Math.round(item.file.sizeBytes * sliceRatio);
    if (item.file.error) errorCount += 1;

    const convert = Boolean(item.slice) || willFileConvert(item.file, profile);
    if (convert) convertCount += 1;
    else copyCount += 1;

    const rawName = item.customFilename?.trim() || item.file.filename;
    const { stem: rawStem, ext: rawExt } = splitNameAndExt(rawName);
    const outExt = convert || !rawExt ? ".wav" : rawExt.toLowerCase();

    let stem = sanitizeStem(rawStem, profile.asciiOnly);
    if (usePrefix) {
      const prefix = `${String(idx + 1).padStart(padDigits, "0")}_`;
      if (!stem.startsWith(prefix)) {
        stem = `${prefix}${stem}`;
      }
    }

    const maxStemLen = profile.maxFilenameLen
      ? Math.max(2, profile.maxFilenameLen - outExt.length)
      : null;

    if (maxStemLen && stem.length > maxStemLen) {
      stem = stem.slice(0, maxStemLen);
    }

    let candidate = `${stem}${outExt}`;
    let hadCollision = false;

    if (seenLower.has(candidate.toLowerCase())) {
      hadCollision = true;
      collisionCount += 1;

      // Try parent folder hint first if no tight length cap
      const parentHint = item.file.relativeDir
        ? sanitizeStem(item.file.relativeDir.split("/").pop() || "", profile.asciiOnly)
        : "";

      let resolved = false;
      if (parentHint && !maxStemLen) {
        const withParent = `${stem}_${parentHint}${outExt}`;
        if (!seenLower.has(withParent.toLowerCase())) {
          candidate = withParent;
          resolved = true;
        }
      }

      if (!resolved) {
        let suffix = 2;
        while (true) {
          const suffixStr = `_${suffix}`;
          const base = maxStemLen
            ? stem.slice(0, Math.max(1, maxStemLen - suffixStr.length))
            : stem;
          const nextCandidate = `${base}${suffixStr}${outExt}`;
          if (!seenLower.has(nextCandidate.toLowerCase())) {
            candidate = nextCandidate;
            break;
          }
          suffix += 1;
        }
      }
    }

    seenLower.set(candidate.toLowerCase(), 1);

    const badges = computeItemBadges(item.file, profile);
    if (item.slice) {
      badges.unshift({
        label: `Slice ${formatDuration(item.slice.startSecs)}–${formatDuration(item.slice.endSecs)}`,
        tone: "slice",
      });
    }
    if (hadCollision) {
      badges.push({ label: "Renamed (collision)", tone: "collision" });
    }

    return {
      item,
      exportFilename: candidate,
      willConvert: convert,
      hadCollision,
      badges,
    };
  });

  const warnings: string[] = [];
  if (profile.maxSlots && items.length > profile.maxSlots) {
    warnings.push(
      `Kit has ${items.length} samples — exceeds ${profile.name} limit of ${profile.maxSlots} slots.`
    );
  }
  if (profile.maxKitSizeMb && totalBytes > profile.maxKitSizeMb * 1024 * 1024) {
    warnings.push(
      `Estimated kit size (${(totalBytes / (1024 * 1024)).toFixed(1)} MB) exceeds ${profile.maxKitSizeMb} MB guideline.`
    );
  }
  if (errorCount > 0) {
    warnings.push(`${errorCount} sample(s) could not be read and may fail on export.`);
  }

  return {
    resolvedItems,
    totalBytes,
    convertCount,
    copyCount,
    collisionCount,
    warnings,
  };
}
