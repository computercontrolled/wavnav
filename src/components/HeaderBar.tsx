import React from "react";
import {
  FolderOpen,
  FolderPlus,
  Moon,
  Sliders,
  Sun,
  Monitor,
  AudioWaveform,
} from "lucide-react";
import { ThemeMode } from "../types";

interface HeaderBarProps {
  theme: ThemeMode;
  onCycleTheme: () => void;
  onOpenFolder: () => void;
  onOpenExistingKit: () => void;
  onOpenProfiles: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  theme,
  onCycleTheme,
  onOpenFolder,
  onOpenExistingKit,
  onOpenProfiles,
}) => {
  const themeIcon =
    theme === "dark" ? (
      <Moon size={15} />
    ) : theme === "light" ? (
      <Sun size={15} />
    ) : (
      <Monitor size={15} />
    );

  const themeLabel =
    theme === "dark" ? "Dark" : theme === "light" ? "Light" : "System";

  return (
    <header className="header-bar">
      <div className="header-brand">
        <div className="brand-icon">
          <AudioWaveform size={18} />
        </div>
        <span className="brand-title">WavNav</span>
        <span className="brand-subtitle">Sampler Kit Organizer</span>
      </div>

      <div className="header-actions">
        <button className="btn btn-secondary" onClick={onOpenFolder} title="Browse any folder on disk">
          <FolderOpen size={14} />
          <span>Browse Folder</span>
        </button>

        <button
          className="btn btn-secondary"
          onClick={onOpenExistingKit}
          title="Load an existing kit folder to inspect, tweak, and re-export"
        >
          <FolderPlus size={14} />
          <span>Open Kit Folder</span>
        </button>

        <button
          className="btn btn-secondary"
          onClick={onOpenProfiles}
          title="Manage built-in and custom hardware sampler profiles"
        >
          <Sliders size={14} />
          <span>Sampler Profiles</span>
        </button>

        <button
          className="btn btn-icon-label"
          onClick={onCycleTheme}
          title={`Theme: ${themeLabel} (click to switch)`}
        >
          {themeIcon}
          <span>{themeLabel}</span>
        </button>
      </div>
    </header>
  );
};
