import React, { useState, useEffect } from "react";
import { X, Plus, Copy, Trash2, RotateCcw, Save } from "lucide-react";
import { SamplerProfile } from "../types";
import { BUILTIN_PROFILES } from "../constants/profiles";

interface ProfileModalProps {
  profiles: SamplerProfile[];
  initialProfileId?: string;
  onSaveProfiles: (next: SamplerProfile[]) => void;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  profiles,
  initialProfileId,
  onSaveProfiles,
  onClose,
}) => {
  const [list, setList] = useState<SamplerProfile[]>(profiles);
  const [selectedId, setSelectedId] = useState<string>(
    initialProfileId && profiles.some((p) => p.id === initialProfileId)
      ? initialProfileId
      : profiles[0]?.id || ""
  );

  const selected = list.find((p) => p.id === selectedId) || list[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const updateSelected = (patch: Partial<SamplerProfile>) => {
    if (!selected) return;
    setList((prev) => prev.map((p) => (p.id === selected.id ? { ...p, ...patch } : p)));
  };

  const handleCreateNew = () => {
    const newProfile: SamplerProfile = {
      id: `custom-${Date.now()}`,
      name: "Custom Sampler Profile",
      description: "Custom hardware sampler export settings.",
      builtin: false,
      convertEnabled: true,
      targetSampleRate: 48000,
      targetBitDepth: 16,
      targetChannels: 1,
      normalizeDb: null,
      maxSlots: 16,
      maxKitSizeMb: null,
      asciiOnly: true,
      maxFilenameLen: 32,
      autoNumberPrefix: false,
    };
    setList((prev) => [...prev, newProfile]);
    setSelectedId(newProfile.id);
  };

  const handleDuplicate = () => {
    if (!selected) return;
    const copy: SamplerProfile = {
      ...selected,
      id: `custom-${Date.now()}`,
      name: `${selected.name} (Copy)`,
      builtin: false,
    };
    setList((prev) => [...prev, copy]);
    setSelectedId(copy.id);
  };

  const handleDelete = () => {
    if (!selected || list.length <= 1) return;
    const next = list.filter((p) => p.id !== selected.id);
    setList(next);
    setSelectedId(next[0].id);
  };

  const handleResetBuiltins = () => {
    const customOnly = list.filter((p) => !p.builtin);
    const next = [...BUILTIN_PROFILES, ...customOnly];
    setList(next);
    if (!next.some((p) => p.id === selectedId)) {
      setSelectedId(next[0].id);
    }
  };

  const handleSaveAndClose = () => {
    onSaveProfiles(list);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Sampler Profiles</h2>
            <p className="modal-subtitle">
              Configure format rules, slot limits, and optional on-export audio conversion.
            </p>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="profile-modal-body">
          {/* Profile List */}
          <div className="profile-list-col">
            <div className="profile-list-actions">
              <button className="btn btn-primary btn-xs" onClick={handleCreateNew}>
                <Plus size={13} />
                New Profile
              </button>
              <button
                className="btn btn-secondary btn-xs"
                onClick={handleResetBuiltins}
                title="Restore built-in starter presets to defaults"
              >
                <RotateCcw size={12} />
                Reset Defaults
              </button>
            </div>

            <div className="profile-list-items">
              {list.map((p) => (
                <button
                  key={p.id}
                  className={`profile-list-item ${p.id === selected?.id ? "active" : ""}`}
                  onClick={() => setSelectedId(p.id)}
                >
                  <div className="profile-item-title">
                    <span>{p.name}</span>
                    {p.builtin && <span className="tiny-tag">Built-in</span>}
                  </div>
                  <div className="profile-item-meta mono">
                    {p.convertEnabled ? "Auto-convert" : "Copy as-is"}
                    {p.maxSlots ? ` · ${p.maxSlots} slots` : ""}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Profile Editor */}
          {selected && (
            <div className="profile-editor-col">
              <div className="form-grid">
                <label className="form-field full-width">
                  <span>Profile Name</span>
                  <input
                    type="text"
                    value={selected.name}
                    onChange={(e) => updateSelected({ name: e.target.value })}
                  />
                </label>

                <label className="form-field full-width">
                  <span>Description</span>
                  <input
                    type="text"
                    value={selected.description}
                    onChange={(e) => updateSelected({ description: e.target.value })}
                  />
                </label>

                <label className="form-checkbox full-width">
                  <input
                    type="checkbox"
                    checked={selected.convertEnabled}
                    onChange={(e) => updateSelected({ convertEnabled: e.target.checked })}
                  />
                  <span>
                    <strong>Convert mismatched audio on export</strong> (when unchecked, WAV files
                    copy untouched and rules below act as visual warnings only)
                  </span>
                </label>

                <label className="form-field">
                  <span>Sample Rate</span>
                  <select
                    value={selected.targetSampleRate ?? ""}
                    onChange={(e) =>
                      updateSelected({
                        targetSampleRate: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  >
                    <option value="">Keep Original</option>
                    <option value="22050">22.05 kHz</option>
                    <option value="32000">32 kHz</option>
                    <option value="44100">44.1 kHz</option>
                    <option value="48000">48 kHz</option>
                    <option value="96000">96 kHz</option>
                  </select>
                </label>

                <label className="form-field">
                  <span>Bit Depth</span>
                  <select
                    value={selected.targetBitDepth ?? ""}
                    onChange={(e) =>
                      updateSelected({
                        targetBitDepth: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  >
                    <option value="">Keep Original</option>
                    <option value="16">16-bit PCM</option>
                    <option value="24">24-bit PCM</option>
                    <option value="32">32-bit Float</option>
                  </select>
                </label>

                <label className="form-field">
                  <span>Channels</span>
                  <select
                    value={selected.targetChannels ?? ""}
                    onChange={(e) =>
                      updateSelected({
                        targetChannels: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  >
                    <option value="">Keep Original</option>
                    <option value="1">Mono (downmix)</option>
                    <option value="2">Stereo</option>
                  </select>
                </label>

                <label className="form-field">
                  <span>Peak Normalize</span>
                  <select
                    value={selected.normalizeDb ?? ""}
                    onChange={(e) =>
                      updateSelected({
                        normalizeDb: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                  >
                    <option value="">Off</option>
                    <option value="-0.1">-0.1 dBFS</option>
                    <option value="-0.3">-0.3 dBFS</option>
                    <option value="-0.5">-0.5 dBFS</option>
                    <option value="-1">-1.0 dBFS</option>
                  </select>
                </label>

                <label className="form-field">
                  <span>Slot / Pad Limit (optional)</span>
                  <input
                    type="number"
                    min={1}
                    max={1024}
                    placeholder="Unlimited"
                    value={selected.maxSlots ?? ""}
                    onChange={(e) =>
                      updateSelected({
                        maxSlots: e.target.value ? Math.max(1, Number(e.target.value)) : null,
                      })
                    }
                  />
                </label>

                <label className="form-field">
                  <span>Kit Size Warning (MB)</span>
                  <input
                    type="number"
                    min={1}
                    placeholder="None"
                    value={selected.maxKitSizeMb ?? ""}
                    onChange={(e) =>
                      updateSelected({
                        maxKitSizeMb: e.target.value ? Math.max(1, Number(e.target.value)) : null,
                      })
                    }
                  />
                </label>

                <label className="form-field">
                  <span>Max Filename Length (incl. .wav)</span>
                  <input
                    type="number"
                    min={6}
                    max={255}
                    placeholder="Unlimited (12 = 8.3)"
                    value={selected.maxFilenameLen ?? ""}
                    onChange={(e) =>
                      updateSelected({
                        maxFilenameLen: e.target.value
                          ? Math.max(6, Number(e.target.value))
                          : null,
                      })
                    }
                  />
                </label>

                <div className="form-checkbox-group">
                  <label className="form-checkbox">
                    <input
                      type="checkbox"
                      checked={selected.asciiOnly}
                      onChange={(e) => updateSelected({ asciiOnly: e.target.checked })}
                    />
                    <span>Sanitize filenames to ASCII only</span>
                  </label>
                  <label className="form-checkbox">
                    <input
                      type="checkbox"
                      checked={selected.autoNumberPrefix}
                      onChange={(e) => updateSelected({ autoNumberPrefix: e.target.checked })}
                    />
                    <span>Auto-number filenames by default (01_, 02_, …)</span>
                  </label>
                </div>
              </div>

              <div className="profile-editor-footer">
                <div className="profile-editor-left-btns">
                  <button className="btn btn-secondary btn-xs" onClick={handleDuplicate}>
                    <Copy size={13} />
                    Duplicate
                  </button>
                  {!selected.builtin && list.length > 1 && (
                    <button className="btn btn-danger btn-xs" onClick={handleDelete}>
                      <Trash2 size={13} />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={handleSaveAndClose}>
            <Save size={14} />
            Save Profiles
          </button>
        </div>
      </div>
    </div>
  );
};
