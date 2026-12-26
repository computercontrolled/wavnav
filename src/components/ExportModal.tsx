import React, { useState, useEffect } from "react";
import { X, FolderOpen, Download, CheckCircle2, AlertTriangle } from "lucide-react";
import {
  ExportKitResult,
  ExportProgressEvent,
  KitDraft,
  SamplerProfile,
} from "../types";
import { analyzeKit } from "../utils/profileCheck";
import {
  checkExportDestination,
  exportKit,
  onExportProgress,
  pickFolderDialog,
} from "../hooks/useTauriBackend";

interface ExportModalProps {
  kit: KitDraft;
  profile: SamplerProfile;
  defaultDestination: string;
  onChangeKitName: (name: string) => void;
  onChangeDestination: (dest: string) => void;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  kit,
  profile,
  defaultDestination,
  onChangeKitName,
  onChangeDestination,
  onClose,
}) => {
  const [destination, setDestination] = useState(defaultDestination);
  const [kitName, setKitName] = useState(kit.name || "Untitled Kit");
  const [destExists, setDestExists] = useState(false);
  const [conflictMode, setConflictMode] = useState<"overwrite" | "merge">("overwrite");
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgressEvent | null>(null);
  const [result, setResult] = useState<ExportKitResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const summary = analyzeKit(kit.items, profile, kit.autoNumberPrefix);

  useEffect(() => {
    let active = true;
    if (!destination || !kitName.trim()) {
      setDestExists(false);
      return;
    }
    checkExportDestination(destination, kitName.trim())
      .then((exists) => {
        if (active) setDestExists(exists);
      })
      .catch(() => {
        if (active) setDestExists(false);
      });
    return () => {
      active = false;
    };
  }, [destination, kitName]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    onExportProgress((evt) => {
      if (!disposed) setProgress(evt);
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

  const handleBrowseDest = async () => {
    const picked = await pickFolderDialog("Select Export Destination Folder", destination);
    if (picked) {
      setDestination(picked);
      onChangeDestination(picked);
    }
  };

  const handleExport = async () => {
    if (!destination || !kitName.trim()) return;
    setErrorMsg(null);
    setIsExporting(true);
    setProgress(null);

    if (kitName.trim() !== kit.name) {
      onChangeKitName(kitName.trim());
    }

    try {
      const res = await exportKit({
        kitName: kitName.trim(),
        destinationDir: destination,
        conflictMode: destExists ? conflictMode : "fail",
        profile,
        items: summary.resolvedItems.map((r) => ({
          sourcePath: r.item.file.path,
          exportFilename: r.exportFilename,
          slice: r.item.slice ?? null,
        })),
      });
      setResult(res);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setIsExporting(false);
    }
  };

  const targetPreview = destination
    ? `${destination.replace(/\/$/, "")}/${kitName.trim() || "Untitled Kit"}`
    : "Choose a destination folder…";

  return (
    <div className="modal-backdrop" onClick={() => !isExporting && onClose()}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Save / Export Kit</h2>
            <p className="modal-subtitle">
              Profile: <strong>{profile.name}</strong> · {summary.copyCount} copy,{" "}
              {summary.convertCount} convert
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} disabled={isExporting}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {result ? (
            <div className="export-success-box">
              <CheckCircle2 size={36} className="success-icon" />
              <h3>Kit Exported!</h3>
              <p className="mono export-output-path">{result.outputDir}</p>
              <div className="export-result-stats">
                <span className="stat-pill">Copied: {result.copiedCount}</span>
                <span className="stat-pill">Converted: {result.convertedCount}</span>
                {result.failedCount > 0 && (
                  <span className="stat-pill warn">Failed: {result.failedCount}</span>
                )}
              </div>
              {result.failedCount > 0 && (
                <div className="export-error-list">
                  {result.outcomes
                    .filter((o) => o.error)
                    .map((o, i) => (
                      <div key={i} className="export-error-row">
                        {o.outputPath}: {o.error}
                      </div>
                    ))}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="form-grid">
                <label className="form-field full-width">
                  <span>Kit Folder Name</span>
                  <input
                    type="text"
                    value={kitName}
                    onChange={(e) => setKitName(e.target.value)}
                    disabled={isExporting}
                  />
                </label>

                <div className="form-field full-width">
                  <span>Destination Parent Folder (Local Drive or SD Card)</span>
                  <div className="dest-picker-row">
                    <input
                      type="text"
                      value={destination}
                      onChange={(e) => {
                        setDestination(e.target.value);
                        onChangeDestination(e.target.value);
                      }}
                      placeholder="/Volumes/SD_CARD/Kits"
                      disabled={isExporting}
                    />
                    <button
                      className="btn btn-secondary"
                      onClick={handleBrowseDest}
                      disabled={isExporting}
                    >
                      <FolderOpen size={14} />
                      Browse…
                    </button>
                  </div>
                  <div className="dest-preview mono">Output: {targetPreview}</div>
                </div>
              </div>

              {destExists && (
                <div className="conflict-box">
                  <div className="conflict-header">
                    <AlertTriangle size={15} />
                    <span>A folder named “{kitName.trim()}” already exists here.</span>
                  </div>
                  <div className="conflict-options">
                    <label>
                      <input
                        type="radio"
                        name="conflict"
                        checked={conflictMode === "overwrite"}
                        onChange={() => setConflictMode("overwrite")}
                      />
                      <span>Overwrite existing folder</span>
                    </label>
                    <label>
                      <input
                        type="radio"
                        name="conflict"
                        checked={conflictMode === "merge"}
                        onChange={() => setConflictMode("merge")}
                      />
                      <span>Merge into existing folder</span>
                    </label>
                  </div>
                  <p className="conflict-hint">Or edit the Kit Folder Name above to save separately.</p>
                </div>
              )}

              <div className="export-preview-list">
                <div className="export-preview-title">
                  Export Plan ({summary.resolvedItems.length} files)
                </div>
                <div className="export-preview-scroll">
                  {summary.resolvedItems.map((r) => (
                    <div key={r.item.uid} className="export-preview-row">
                      <span className="export-preview-name mono">{r.exportFilename}</span>
                      <span
                        className={`spec-badge ${
                          r.item.slice
                            ? "tone-slice"
                            : r.willConvert
                            ? "tone-convert"
                            : "tone-copy"
                        }`}
                      >
                        {r.item.slice
                          ? "Slice → WAV"
                          : r.willConvert
                          ? "Convert → WAV"
                          : "Copy as-is"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {isExporting && progress && (
                <div className="export-progress-wrap">
                  <div className="export-progress-label">
                    <span>
                      {progress.action === "converting" ? "Converting" : "Copying"}{" "}
                      {progress.filename}
                    </span>
                    <span className="mono">
                      {progress.current} / {progress.total}
                    </span>
                  </div>
                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${Math.round(
                          (progress.current / Math.max(1, progress.total)) * 100
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {errorMsg && <div className="export-error-banner">{errorMsg}</div>}
            </>
          )}
        </div>

        <div className="modal-footer">
          {result ? (
            <button className="btn btn-primary" onClick={onClose}>
              Done
            </button>
          ) : (
            <>
              <button className="btn btn-secondary" onClick={onClose} disabled={isExporting}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                onClick={handleExport}
                disabled={isExporting || !destination || !kitName.trim() || kit.items.length === 0}
              >
                <Download size={14} />
                <span>{isExporting ? "Exporting…" : "Export Kit"}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
