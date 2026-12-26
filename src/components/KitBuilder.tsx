import React, { useState } from "react";
import {
  Plus,
  X,
  GripVertical,
  Download,
  Sliders,
  Hash,
  Trash2,
  AlertTriangle,
  Pencil,
  Check,
  Volume2,
  Music,
  Scissors,
} from "lucide-react";
import { AudioFileInfo, KitDraft, KitItem, SamplerProfile } from "../types";
import { analyzeKit } from "../utils/profileCheck";
import { formatBitDepth, formatBytes, formatChannels, formatDuration, formatSampleRate } from "../utils/format";

interface KitBuilderProps {
  kits: KitDraft[];
  activeKitId: string;
  profiles: SamplerProfile[];
  focusedPath: string | null;
  playingPath: string | null;
  isPlaying: boolean;
  onSelectKitTab: (id: string) => void;
  onAddKitTab: () => void;
  onCloseKitTab: (id: string) => void;
  onUpdateKit: (id: string, updater: (kit: KitDraft) => KitDraft) => void;
  onDropFilesIntoKit: (files: AudioFileInfo[]) => void;
  onReorderKitItems: (fromIdx: number, toIdx: number) => void;
  onAuditionKitItem: (item: KitItem) => void;
  onEditKitItemSlice: (item: KitItem) => void;
  onOpenProfiles: (profileId?: string) => void;
  onOpenExportModal: () => void;
}

export const KitBuilder: React.FC<KitBuilderProps> = ({
  kits,
  activeKitId,
  profiles,
  focusedPath,
  playingPath,
  isPlaying,
  onSelectKitTab,
  onAddKitTab,
  onCloseKitTab,
  onUpdateKit,
  onDropFilesIntoKit,
  onReorderKitItems,
  onAuditionKitItem,
  onEditKitItemSlice,
  onOpenProfiles,
  onOpenExportModal,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const [draggedItemIdx, setDraggedItemIdx] = useState<number | null>(null);
  const [dragOverItemIdx, setDragOverItemIdx] = useState<number | null>(null);
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");

  const activeKit = kits.find((k) => k.id === activeKitId) || kits[0];
  const activeProfile =
    profiles.find((p) => p.id === activeKit.profileId) || profiles[0];

  const autoNumberEnabled =
    activeKit.autoNumberPrefix !== undefined
      ? activeKit.autoNumberPrefix
      : activeProfile.autoNumberPrefix;

  const summary = analyzeKit(activeKit.items, activeProfile, activeKit.autoNumberPrefix);

  const handleContainerDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes("application/x-wavnav-files")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      setIsDragOver(true);
    }
  };

  const handleContainerDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragOver(false);
    }
  };

  const handleContainerDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const raw = e.dataTransfer.getData("application/x-wavnav-files");
    if (!raw) return;
    try {
      const dropped = JSON.parse(raw) as AudioFileInfo[];
      if (Array.isArray(dropped) && dropped.length > 0) {
        onDropFilesIntoKit(dropped);
      }
    } catch {
      // ignore invalid drag payload
    }
  };

  const startInlineRename = (uid: string, currentName: string) => {
    setEditingUid(uid);
    setEditValue(currentName);
  };

  const commitInlineRename = (uid: string) => {
    const trimmed = editValue.trim();
    onUpdateKit(activeKit.id, (k) => ({
      ...k,
      items: k.items.map((it) =>
        it.uid === uid ? { ...it, customFilename: trimmed || undefined } : it
      ),
    }));
    setEditingUid(null);
  };

  const handleItemDragStart = (e: React.DragEvent, idx: number) => {
    setDraggedItemIdx(idx);
    e.dataTransfer.setData("application/x-wavnav-kit-reorder", String(idx));
    e.dataTransfer.effectAllowed = "move";
  };

  const handleItemDragOver = (e: React.DragEvent, idx: number) => {
    if (e.dataTransfer.types.includes("application/x-wavnav-kit-reorder")) {
      e.preventDefault();
      e.stopPropagation();
      setDragOverItemIdx(idx);
    }
  };

  const handleItemDrop = (e: React.DragEvent, idx: number) => {
    const rawIdx = e.dataTransfer.getData("application/x-wavnav-kit-reorder");
    if (rawIdx !== "") {
      e.preventDefault();
      e.stopPropagation();
      const from = Number(rawIdx);
      if (!Number.isNaN(from) && from !== idx) {
        onReorderKitItems(from, idx);
      }
      setDraggedItemIdx(null);
      setDragOverItemIdx(null);
    }
  };

  const overSlotLimit =
    activeProfile.maxSlots !== null && activeKit.items.length > activeProfile.maxSlots;

  return (
    <section
      className={`kit-pane ${isDragOver ? "drag-over" : ""}`}
      onDragOver={handleContainerDragOver}
      onDragLeave={handleContainerDragLeave}
      onDrop={handleContainerDrop}
    >
      {/* Kit Tabs */}
      <div className="kit-tabs-bar">
        <div className="kit-tabs-scroll">
          {kits.map((kit) => {
            const isActive = kit.id === activeKit.id;
            return (
              <div
                key={kit.id}
                className={`kit-tab ${isActive ? "active" : ""}`}
                onClick={() => onSelectKitTab(kit.id)}
              >
                <span className="kit-tab-name">{kit.name || "Untitled Kit"}</span>
                <span className="kit-tab-count">{kit.items.length}</span>
                {kits.length > 1 && (
                  <button
                    className="kit-tab-close"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseKitTab(kit.id);
                    }}
                    title="Close kit tab"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <button className="kit-tab-add" onClick={onAddKitTab} title="New Kit Tab">
          <Plus size={14} />
        </button>
      </div>

      {/* Kit Metadata & Profile Controls */}
      <div className="kit-header-controls">
        <div className="kit-name-row">
          <input
            type="text"
            className="kit-name-input"
            value={activeKit.name}
            onChange={(e) =>
              onUpdateKit(activeKit.id, (k) => ({ ...k, name: e.target.value }))
            }
            placeholder="Kit Folder Name"
            aria-label="Kit Name"
          />

          <div className="kit-stats-badges">
            <span className={`stat-pill ${overSlotLimit ? "warn" : ""}`}>
              {activeProfile.maxSlots
                ? `${activeKit.items.length} / ${activeProfile.maxSlots} slots`
                : `${activeKit.items.length} samples`}
            </span>
            <span className="stat-pill mono">{formatBytes(summary.totalBytes)}</span>
          </div>
        </div>

        <div className="kit-profile-row">
          <select
            className="profile-select"
            value={activeProfile.id}
            onChange={(e) =>
              onUpdateKit(activeKit.id, (k) => ({
                ...k,
                profileId: e.target.value,
                autoNumberPrefix: undefined,
              }))
            }
            title="Active sampler profile for this kit"
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            className="icon-btn"
            onClick={() => onOpenProfiles(activeProfile.id)}
            title="Edit sampler profile rules"
          >
            <Sliders size={14} />
          </button>

          <button
            className={`btn-pill-toggle ${autoNumberEnabled ? "active" : ""}`}
            onClick={() =>
              onUpdateKit(activeKit.id, (k) => ({
                ...k,
                autoNumberPrefix: !autoNumberEnabled,
              }))
            }
            title="Prefix exported files with slot numbers (01_, 02_, …)"
          >
            <Hash size={12} />
            <span>01_</span>
          </button>

          {activeKit.items.length > 0 && (
            <button
              className="icon-btn danger-hover"
              onClick={() =>
                onUpdateKit(activeKit.id, (k) => ({ ...k, items: [] }))
              }
              title="Clear all samples from this kit"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Non-blocking Warnings */}
      {summary.warnings.length > 0 && (
        <div className="kit-warnings">
          {summary.warnings.map((w, i) => (
            <div key={i} className="kit-warning-line">
              <AlertTriangle size={13} />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Kit Items List / Drop Target */}
      <div className="kit-items-list">
        {summary.resolvedItems.length === 0 ? (
          <div className="kit-empty-drop">
            <Music size={30} className="empty-icon" />
            <h4>Drop WAV files here</h4>
            <p>
              Drag samples from the browser on the left, double-click a file, or press{" "}
              <kbd>Enter</kbd> while auditioning to add them to{" "}
              <strong>{activeKit.name || "this kit"}</strong>.
            </p>
          </div>
        ) : (
          summary.resolvedItems.map((res, idx) => {
            const { item, exportFilename, badges } = res;
            const isOverSlot =
              activeProfile.maxSlots !== null && idx >= activeProfile.maxSlots;
            const isEditing = editingUid === item.uid;
            const isRowFocused = focusedPath === item.file.path;
            const isRowPlaying = playingPath === item.file.path && isPlaying;

            return (
              <div
                key={item.uid}
                className={`kit-item-row ${isOverSlot ? "over-slot" : ""} ${
                  isRowFocused ? "focused" : ""
                } ${dragOverItemIdx === idx ? "drag-target-row" : ""} ${
                  draggedItemIdx === idx ? "dragging-row" : ""
                }`}
                draggable={!isEditing}
                onDragStart={(e) => handleItemDragStart(e, idx)}
                onDragOver={(e) => handleItemDragOver(e, idx)}
                onDragLeave={() => setDragOverItemIdx(null)}
                onDrop={(e) => handleItemDrop(e, idx)}
                onDragEnd={() => {
                  setDraggedItemIdx(null);
                  setDragOverItemIdx(null);
                }}
                onClick={() => onAuditionKitItem(item)}
              >
                <div className="kit-item-grip" title="Drag to reorder">
                  <GripVertical size={13} />
                </div>

                <div className={`kit-slot-num mono ${isOverSlot ? "warn" : ""}`}>
                  {String(idx + 1).padStart(2, "0")}
                </div>

                <div className="kit-item-main">
                  <div className="kit-item-top">
                    {isRowPlaying && <Volume2 size={12} className="playing-icon" />}
                    {isEditing ? (
                      <div
                        className="inline-rename-wrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          className="inline-rename-input"
                          value={editValue}
                          autoFocus
                          onChange={(e) => setEditValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitInlineRename(item.uid);
                            if (e.key === "Escape") setEditingUid(null);
                          }}
                          onBlur={() => commitInlineRename(item.uid)}
                        />
                        <button
                          className="icon-btn-tiny"
                          onClick={() => commitInlineRename(item.uid)}
                        >
                          <Check size={12} />
                        </button>
                      </div>
                    ) : (
                      <span
                        className="kit-item-name"
                        title={`Export as: ${exportFilename}\nSource: ${item.file.path}`}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          startInlineRename(
                            item.uid,
                            item.customFilename || item.file.filename
                          );
                        }}
                      >
                        {exportFilename}
                      </span>
                    )}
                  </div>

                  <div className="kit-item-sub">
                    <span className="mono kit-item-specs">
                      {formatSampleRate(item.file.sampleRate)} ·{" "}
                      {formatBitDepth(item.file.bitDepth, item.file.encoding)} ·{" "}
                      {formatChannels(item.file.channels)} ·{" "}
                      {formatDuration(
                        item.slice
                          ? item.slice.endSecs - item.slice.startSecs
                          : item.file.durationSecs
                      )}
                    </span>

                    {badges.length > 0 && (
                      <div className="badge-row">
                        {badges.map((b, bi) => (
                          <span key={bi} className={`spec-badge tone-${b.tone}`}>
                            {b.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="kit-item-actions" onClick={(e) => e.stopPropagation()}>
                  {!isEditing && !item.file.error && (
                    <button
                      className={`icon-btn-tiny ${item.slice ? "slice-edit-active" : ""}`}
                      onClick={() => onEditKitItemSlice(item)}
                      title={
                        item.slice
                          ? "Fine-tune slice start/end points"
                          : "Slice this sample"
                      }
                    >
                      <Scissors size={12} />
                    </button>
                  )}
                  {!isEditing && (
                    <button
                      className="icon-btn-tiny"
                      onClick={() =>
                        startInlineRename(
                          item.uid,
                          item.customFilename || item.file.filename
                        )
                      }
                      title="Rename exported filename"
                    >
                      <Pencil size={12} />
                    </button>
                  )}
                  <button
                    className="icon-btn-tiny danger-hover"
                    onClick={() =>
                      onUpdateKit(activeKit.id, (k) => ({
                        ...k,
                        items: k.items.filter((it) => it.uid !== item.uid),
                      }))
                    }
                    title="Remove from kit"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Export Bar */}
      <div className="kit-footer">
        <div className="kit-export-summary">
          {activeKit.items.length === 0 ? (
            <span className="muted-text">Add samples to export a kit folder</span>
          ) : (
            <span className="mono">
              {summary.copyCount > 0 && `${summary.copyCount} copy`}
              {summary.copyCount > 0 && summary.convertCount > 0 && " · "}
              {summary.convertCount > 0 && `${summary.convertCount} convert`}
            </span>
          )}
        </div>

        <button
          className="btn btn-primary"
          disabled={activeKit.items.length === 0}
          onClick={onOpenExportModal}
        >
          <Download size={14} />
          <span>Save / Export Kit…</span>
        </button>
      </div>
    </section>
  );
};
