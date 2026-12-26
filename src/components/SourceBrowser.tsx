import React, { useMemo, useRef, useEffect } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Layers,
  Search,
  X,
  Plus,
  RefreshCw,
  Pin,
  PinOff,
  ArrowUp,
  ArrowDown,
  Volume2,
  AlertTriangle,
  FolderOpen,
  FileAudio,
  Scissors,
} from "lucide-react";
import { AudioFileInfo, FilterState, SortConfig, SortField } from "../types";
import {
  formatBitDepth,
  formatBitRate,
  formatBpm,
  formatBytes,
  formatChannels,
  formatDuration,
  formatSampleRate,
} from "../utils/format";

interface SourceBrowserProps {
  currentDir: string | null;
  isPinned: boolean;
  flatten: boolean;
  includeOtherFormats: boolean;
  files: AudioFileInfo[];
  isScanning: boolean;
  scannedCount: number;
  filters: FilterState;
  sort: SortConfig;
  selectedPaths: Set<string>;
  focusedPath: string | null;
  playingPath: string | null;
  isPlaying: boolean;
  searchInputRef: React.RefObject<HTMLInputElement>;
  onToggleFlatten: () => void;
  onToggleOtherFormats: () => void;
  onTogglePinCurrent: () => void;
  onRefresh: () => void;
  onCancelScan: () => void;
  onOpenFolder: () => void;
  onChangeFilters: (next: FilterState) => void;
  onChangeSort: (field: SortField) => void;
  onSelectRow: (
    file: AudioFileInfo,
    index: number,
    orderedFiles: AudioFileInfo[],
    opts: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }
  ) => void;
  onAddFilesToKit: (files: AudioFileInfo[]) => void;
  onOpenSlicer: (file: AudioFileInfo) => void;
  bpmOverrides: Record<string, number>;
  filteredFiles: AudioFileInfo[];
}

export const SourceBrowser: React.FC<SourceBrowserProps> = ({
  currentDir,
  isPinned,
  flatten,
  includeOtherFormats,
  files,
  isScanning,
  scannedCount,
  filters,
  sort,
  selectedPaths,
  focusedPath,
  playingPath,
  isPlaying,
  searchInputRef,
  onToggleFlatten,
  onToggleOtherFormats,
  onTogglePinCurrent,
  onRefresh,
  onCancelScan,
  onOpenFolder,
  onChangeFilters,
  onChangeSort,
  onSelectRow,
  onAddFilesToKit,
  onOpenSlicer,
  bpmOverrides,
  filteredFiles,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const rowVirtualizer = useVirtualizer({
    count: filteredFiles.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 34,
    overscan: 18,
  });

  // Auto-scroll focused row into view during arrow-key navigation
  useEffect(() => {
    if (!focusedPath) return;
    const idx = filteredFiles.findIndex((f) => f.path === focusedPath);
    if (idx >= 0) {
      rowVirtualizer.scrollToIndex(idx, { align: "auto" });
    }
  }, [focusedPath, filteredFiles, rowVirtualizer]);

  const hasActiveFilters = Boolean(
    filters.search ||
      filters.bpmRange !== "all" ||
      filters.sampleRate !== "all" ||
      filters.bitDepth !== "all" ||
      filters.channels !== "all" ||
      filters.maxDuration !== "all"
  );

  const selectedFileObjects = useMemo(() => {
    if (selectedPaths.size === 0) return [];
    return filteredFiles.filter((f) => selectedPaths.has(f.path));
  }, [filteredFiles, selectedPaths]);

  const renderSortIcon = (field: SortField) => {
    if (sort.field !== field) return null;
    return sort.dir === "asc" ? <ArrowUp size={11} /> : <ArrowDown size={11} />;
  };

  const handleDragStart = (e: React.DragEvent, file: AudioFileInfo) => {
    const dragPayload =
      selectedPaths.has(file.path) && selectedFileObjects.length > 1
        ? selectedFileObjects
        : [file];

    e.dataTransfer.setData("application/x-wavnav-files", JSON.stringify(dragPayload));
    e.dataTransfer.effectAllowed = "copy";
  };

  const pathLabel = currentDir || "No folder selected";

  return (
    <section className="browser-pane">
      {/* Top Toolbar */}
      <div className="browser-toolbar">
        <div className="browser-path-row">
          <div className="browser-path" title={pathLabel}>
            <FolderOpen size={14} className="muted-icon" />
            <span className="path-text">{pathLabel}</span>
          </div>

          <div className="browser-toolbar-controls">
            {currentDir && (
              <>
                <button
                  className={`btn-toggle-flatten ${flatten ? "active" : ""}`}
                  onClick={onToggleFlatten}
                  title="Flatten all nested subfolders into one browsable list"
                >
                  <Layers size={14} />
                  <span>Flatten Subfolders</span>
                </button>

                <button
                  className={`btn-pill-toggle ${includeOtherFormats ? "active" : ""}`}
                  onClick={onToggleOtherFormats}
                  title="Show AIFF, FLAC, and MP3 files alongside WAV (auto-converted to WAV on export)"
                >
                  <FileAudio size={13} />
                  <span>+ AIFF/FLAC/MP3</span>
                </button>

                <button
                  className="icon-btn"
                  onClick={onTogglePinCurrent}
                  title={isPinned ? "Unpin current folder" : "Pin current folder to sidebar"}
                >
                  {isPinned ? <PinOff size={14} /> : <Pin size={14} />}
                </button>

                <button className="icon-btn" onClick={onRefresh} title="Rescan folder">
                  <RefreshCw size={14} className={isScanning ? "spin" : ""} />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Search & Spec Filter Bar */}
        <div className="filter-bar">
          <div className="search-box">
            <Search size={14} className="search-icon" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder={
                flatten
                  ? "Filter filename or subfolder path… (⌘F)"
                  : "Filter filename… (⌘F)"
              }
              value={filters.search}
              onChange={(e) => onChangeFilters({ ...filters, search: e.target.value })}
            />
            {filters.search && (
              <button
                className="search-clear"
                onClick={() => onChangeFilters({ ...filters, search: "" })}
                tabIndex={-1}
              >
                <X size={13} />
              </button>
            )}
          </div>

          <select
            className="filter-select"
            value={filters.bpmRange}
            onChange={(e) => onChangeFilters({ ...filters, bpmRange: e.target.value })}
            title="Filter by tempo (BPM)"
          >
            <option value="all">Any BPM</option>
            <option value="has">Has BPM</option>
            <option value="lt100">&lt; 100 BPM</option>
            <option value="100-125">100–125 BPM</option>
            <option value="125-145">125–145 BPM</option>
            <option value="gt145">145+ BPM</option>
          </select>

          <select
            className="filter-select"
            value={filters.sampleRate}
            onChange={(e) => onChangeFilters({ ...filters, sampleRate: e.target.value })}
            title="Filter by sample rate"
          >
            <option value="all">Any Rate</option>
            <option value="44100">44.1 kHz</option>
            <option value="48000">48 kHz</option>
            <option value="96000">96 kHz</option>
            <option value="other">Other Rate</option>
          </select>

          <select
            className="filter-select"
            value={filters.bitDepth}
            onChange={(e) => onChangeFilters({ ...filters, bitDepth: e.target.value })}
            title="Filter by bit depth"
          >
            <option value="all">Any Bit</option>
            <option value="16">16-bit</option>
            <option value="24">24-bit</option>
            <option value="32">32-bit</option>
          </select>

          <select
            className="filter-select"
            value={filters.channels}
            onChange={(e) => onChangeFilters({ ...filters, channels: e.target.value })}
            title="Filter by channels"
          >
            <option value="all">Mono & Stereo</option>
            <option value="1">Mono</option>
            <option value="2">Stereo</option>
          </select>

          <select
            className="filter-select"
            value={filters.maxDuration}
            onChange={(e) => onChangeFilters({ ...filters, maxDuration: e.target.value })}
            title="Filter by duration"
          >
            <option value="all">Any Length</option>
            <option value="oneshot">One-shots (&lt; 2s)</option>
            <option value="short">Short (&lt; 5s)</option>
            <option value="long">Loops / Long (≥ 5s)</option>
          </select>

          {hasActiveFilters && (
            <button
              className="btn-text-clear"
              onClick={() =>
                onChangeFilters({
                  search: "",
                  bpmRange: "all",
                  sampleRate: "all",
                  bitDepth: "all",
                  channels: "all",
                  maxDuration: "all",
                })
              }
            >
              Reset
            </button>
          )}

          <div className="scan-status-pill">
            {isScanning ? (
              <>
                <span className="pulse-dot" />
                <span>Scanning {scannedCount.toLocaleString()}…</span>
                <button className="btn-cancel-scan" onClick={onCancelScan}>
                  Cancel
                </button>
              </>
            ) : (
              <span>
                {filteredFiles.length === files.length
                  ? `${files.length.toLocaleString()} files`
                  : `${filteredFiles.length.toLocaleString()} / ${files.length.toLocaleString()}`}
              </span>
            )}
          </div>
        </div>

        {/* Multi-selection Action Strip */}
        {selectedFileObjects.length > 1 && (
          <div className="bulk-action-bar">
            <span>{selectedFileObjects.length} samples selected</span>
            <button
              className="btn btn-primary btn-xs"
              onClick={() => onAddFilesToKit(selectedFileObjects)}
            >
              <Plus size={13} />
              Add {selectedFileObjects.length} to Active Kit
            </button>
          </div>
        )}
      </div>

      {/* Table Header */}
      <div className={`file-table-header ${flatten ? "with-subfolder" : ""}`}>
        <div className="col-play" />
        <button className="col-name sortable" onClick={() => onChangeSort("filename")}>
          <span>Name</span>
          {renderSortIcon("filename")}
        </button>
        {flatten && (
          <button className="col-subfolder sortable" onClick={() => onChangeSort("relativeDir")}>
            <span>Subfolder</span>
            {renderSortIcon("relativeDir")}
          </button>
        )}
        <button className="col-bpm sortable" onClick={() => onChangeSort("bpm")}>
          <span>BPM</span>
          {renderSortIcon("bpm")}
        </button>
        <button className="col-rate sortable" onClick={() => onChangeSort("sampleRate")}>
          <span>Rate</span>
          {renderSortIcon("sampleRate")}
        </button>
        <button className="col-bits sortable" onClick={() => onChangeSort("bitDepth")}>
          <span>Bits</span>
          {renderSortIcon("bitDepth")}
        </button>
        <button className="col-kbps sortable" onClick={() => onChangeSort("bitRateKbps")}>
          <span>Bitrate</span>
          {renderSortIcon("bitRateKbps")}
        </button>
        <button className="col-ch sortable" onClick={() => onChangeSort("channels")}>
          <span>Ch</span>
          {renderSortIcon("channels")}
        </button>
        <button className="col-dur sortable" onClick={() => onChangeSort("durationSecs")}>
          <span>Len</span>
          {renderSortIcon("durationSecs")}
        </button>
        <button className="col-size sortable" onClick={() => onChangeSort("sizeBytes")}>
          <span>Size</span>
          {renderSortIcon("sizeBytes")}
        </button>
        <div className="col-add" />
      </div>

      {/* Virtualized File Rows */}
      <div className="file-table-body" ref={scrollContainerRef}>
        {!currentDir ? (
          <div className="empty-state">
            <FolderOpen size={36} className="empty-icon" />
            <h3>Choose a Sample Folder</h3>
            <p>
              Select a directory from the sidebar or browse any folder on disk. Toggle{" "}
              <strong>Flatten Subfolders</strong> to preview every nested WAV in one list.
            </p>
            <button className="btn btn-primary" onClick={onOpenFolder}>
              <FolderOpen size={15} />
              Browse Folder
            </button>
          </div>
        ) : filteredFiles.length === 0 && !isScanning ? (
          <div className="empty-state">
            <FileAudio size={32} className="empty-icon" />
            <h3>{files.length === 0 ? "No audio files here" : "No matches for current filters"}</h3>
            <p>
              {files.length === 0 && !flatten
                ? "This folder has no WAV files at the top level. Try enabling Flatten Subfolders to search inside nested directories."
                : "Try clearing search terms or adjusting spec filters."}
            </p>
            {files.length === 0 && !flatten && (
              <button className="btn btn-primary" onClick={onToggleFlatten}>
                <Layers size={14} />
                Enable Flatten Subfolders
              </button>
            )}
          </div>
        ) : (
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: "100%",
              position: "relative",
            }}
          >
            {rowVirtualizer.getVirtualItems().map((vRow) => {
              const file = filteredFiles[vRow.index];
              const isSelected = selectedPaths.has(file.path);
              const isFocused = focusedPath === file.path;
              const isRowPlaying = playingPath === file.path && isPlaying;
              const effectiveBpm = bpmOverrides[file.path] ?? file.bpm;
              const effectiveSource = bpmOverrides[file.path]
                ? "manual"
                : file.bpmSource;

              return (
                <div
                  key={file.path}
                  className={`file-row ${flatten ? "with-subfolder" : ""} ${
                    isSelected ? "selected" : ""
                  } ${isFocused ? "focused" : ""} ${isRowPlaying ? "playing" : ""} ${
                    file.error ? "has-error" : ""
                  }`}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    height: `${vRow.size}px`,
                    transform: `translateY(${vRow.start}px)`,
                  }}
                  draggable
                  onDragStart={(e) => handleDragStart(e, file)}
                  onClick={(e) =>
                    onSelectRow(file, vRow.index, filteredFiles, {
                      shiftKey: e.shiftKey,
                      metaKey: e.metaKey,
                      ctrlKey: e.ctrlKey,
                    })
                  }
                  onDoubleClick={() => onAddFilesToKit([file])}
                >
                  <div className="col-play">
                    {file.error ? (
                      <span title={file.error}>
                        <AlertTriangle size={13} className="error-icon" />
                      </span>
                    ) : isRowPlaying ? (
                      <Volume2 size={13} className="playing-icon" />
                    ) : null}
                  </div>

                  <div className="col-name" title={file.filename}>
                    <span className="file-name-text">{file.filename}</span>
                    {file.extension !== "wav" && (
                      <span className="ext-tag">{file.extension.toUpperCase()}</span>
                    )}
                  </div>

                  {flatten && (
                    <div className="col-subfolder" title={file.relativeDir || "/"}>
                      {file.relativeDir ? (
                        <span className="subfolder-badge">{file.relativeDir}</span>
                      ) : (
                        <span className="subfolder-root">/</span>
                      )}
                    </div>
                  )}

                  <div
                    className={`col-bpm mono ${effectiveBpm ? "has-bpm" : ""}`}
                    title={
                      effectiveBpm
                        ? `${formatBpm(effectiveBpm, effectiveSource)} BPM (${effectiveSource || "detected"})`
                        : "No rhythmic tempo detected"
                    }
                  >
                    {formatBpm(effectiveBpm, effectiveSource)}
                  </div>

                  <div className="col-rate mono">{formatSampleRate(file.sampleRate)}</div>
                  <div className="col-bits mono">
                    {formatBitDepth(file.bitDepth, file.encoding)}
                  </div>
                  <div className="col-kbps mono">{formatBitRate(file.bitRateKbps)}</div>
                  <div className="col-ch mono">{formatChannels(file.channels)}</div>
                  <div className="col-dur mono">{formatDuration(file.durationSecs)}</div>
                  <div className="col-size mono">{formatBytes(file.sizeBytes)}</div>

                  <div className="col-add">
                    {!file.error && (
                      <button
                        className="row-slice-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenSlicer(file);
                        }}
                        title="Slice sample into up to 16 regions"
                        tabIndex={-1}
                      >
                        <Scissors size={12} />
                      </button>
                    )}
                    <button
                      className="row-add-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddFilesToKit([file]);
                      }}
                      title="Add to active kit (Enter)"
                      tabIndex={-1}
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
