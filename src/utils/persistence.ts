import { BUILTIN_PROFILES } from "../constants/profiles";
import { AudioPrefs, KitDraft, PinnedFolder, SamplerProfile, ThemeMode } from "../types";

const STORAGE_KEY = "wavnav_persisted_state_v1";

export interface PersistedState {
  pinnedFolders: PinnedFolder[];
  profiles: SamplerProfile[];
  kits: KitDraft[];
  activeKitId: string;
  theme: ThemeMode;
  audioPrefs: AudioPrefs;
  lastDestinationDir: string;
  includeOtherFormats: boolean;
  bpmOverrides: Record<string, number>;
}

export function createInitialKit(index = 1): KitDraft {
  return {
    id: `kit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: `New Kit ${index}`,
    profileId: "generic-asis",
    items: [],
  };
}

export function getDefaultPersistedState(): PersistedState {
  const firstKit = createInitialKit(1);
  return {
    pinnedFolders: [],
    profiles: BUILTIN_PROFILES,
    kits: [firstKit],
    activeKitId: firstKit.id,
    theme: "dark",
    audioPrefs: {
      autoPlayOnNav: true,
      loopEnabled: false,
      volume: 0.85,
    },
    lastDestinationDir: "",
    includeOtherFormats: false,
    bpmOverrides: {},
  };
}

export function loadPersistedState(): PersistedState {
  const fallback = getDefaultPersistedState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;

    // Ensure all builtin profile IDs exist unless user explicitly kept custom edits
    const profiles =
      Array.isArray(parsed.profiles) && parsed.profiles.length > 0
        ? parsed.profiles
        : BUILTIN_PROFILES;

    const kits =
      Array.isArray(parsed.kits) && parsed.kits.length > 0 ? parsed.kits : fallback.kits;

    const activeKitId =
      parsed.activeKitId && kits.some((k) => k.id === parsed.activeKitId)
        ? parsed.activeKitId
        : kits[0].id;

    return {
      pinnedFolders: Array.isArray(parsed.pinnedFolders) ? parsed.pinnedFolders : [],
      profiles,
      kits,
      activeKitId,
      theme: parsed.theme === "light" || parsed.theme === "system" ? parsed.theme : "dark",
      audioPrefs: {
        autoPlayOnNav: parsed.audioPrefs?.autoPlayOnNav ?? true,
        loopEnabled: parsed.audioPrefs?.loopEnabled ?? false,
        volume:
          typeof parsed.audioPrefs?.volume === "number" ? parsed.audioPrefs.volume : 0.85,
      },
      lastDestinationDir:
        typeof parsed.lastDestinationDir === "string" ? parsed.lastDestinationDir : "",
      includeOtherFormats: Boolean(parsed.includeOtherFormats),
      bpmOverrides:
        parsed.bpmOverrides && typeof parsed.bpmOverrides === "object"
          ? parsed.bpmOverrides
          : {},
    };
  } catch {
    return fallback;
  }
}

export function savePersistedState(state: PersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}
