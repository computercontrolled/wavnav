import React, { useState, useCallback } from "react";
import {
  ChevronRight,
  ChevronDown,
  Folder,
  FolderOpen,
  Pin,
  PinOff,
  Plus,
  HardDrive,
  Usb,
  RefreshCw,
} from "lucide-react";
import { DirectoryEntry, PinnedFolder } from "../types";
import { listSubdirectories } from "../hooks/useTauriBackend";

interface FolderSidebarProps {
  defaultRoots: DirectoryEntry[];
  mountedVolumes: DirectoryEntry[];
  pinnedFolders: PinnedFolder[];
  currentDir: string | null;
  onSelectDir: (path: string) => void;
  onPinFolderDialog: () => void;
  onTogglePin: (path: string, name: string) => void;
  onRefreshVolumes: () => void;
}

interface TreeNodeProps {
  entry: DirectoryEntry;
  depth: number;
  currentDir: string | null;
  isVolume?: boolean;
  onSelectDir: (path: string) => void;
  isPinned: (path: string) => boolean;
  onTogglePin: (path: string, name: string) => void;
}

const TreeNode: React.FC<TreeNodeProps> = ({
  entry,
  depth,
  currentDir,
  isVolume = false,
  onSelectDir,
  isPinned,
  onTogglePin,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<DirectoryEntry[] | null>(null);
  const [loading, setLoading] = useState(false);

  const handleToggleExpand = useCallback(
    async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!entry.hasSubdirs) return;
      if (expanded) {
        setExpanded(false);
        return;
      }
      setExpanded(true);
      if (children === null) {
        setLoading(true);
        try {
          const subs = await listSubdirectories(entry.path);
          setChildren(subs);
        } catch {
          setChildren([]);
        } finally {
          setLoading(false);
        }
      }
    },
    [entry.hasSubdirs, entry.path, expanded, children]
  );

  const active = currentDir === entry.path;
  const pinned = isPinned(entry.path);

  return (
    <div className="tree-node">
      <div
        className={`tree-row ${active ? "active" : ""}`}
        style={{ paddingLeft: `${8 + depth * 14}px` }}
        onClick={() => onSelectDir(entry.path)}
        title={entry.path}
      >
        <button
          className={`tree-chevron ${!entry.hasSubdirs ? "hidden" : ""}`}
          onClick={handleToggleExpand}
          tabIndex={-1}
          aria-label={expanded ? "Collapse folder" : "Expand folder"}
        >
          {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>

        {isVolume ? (
          <Usb size={14} className={`tree-folder-icon ${active ? "active-icon" : "volume-icon"}`} />
        ) : active || expanded ? (
          <FolderOpen size={14} className="tree-folder-icon active-icon" />
        ) : (
          <Folder size={14} className="tree-folder-icon" />
        )}

        <span className="tree-label">{entry.name}</span>

        <button
          className={`tree-pin-btn ${pinned ? "pinned" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            onTogglePin(entry.path, entry.name);
          }}
          title={pinned ? "Unpin folder" : "Pin library folder"}
          tabIndex={-1}
        >
          {pinned ? <PinOff size={12} /> : <Pin size={12} />}
        </button>
      </div>

      {expanded && (
        <div className="tree-children">
          {loading && (
            <div className="tree-loading" style={{ paddingLeft: `${26 + depth * 14}px` }}>
              Loading…
            </div>
          )}
          {!loading &&
            children &&
            children.map((child) => (
              <TreeNode
                key={child.path}
                entry={child}
                depth={depth + 1}
                currentDir={currentDir}
                onSelectDir={onSelectDir}
                isPinned={isPinned}
                onTogglePin={onTogglePin}
              />
            ))}
        </div>
      )}
    </div>
  );
};

export const FolderSidebar: React.FC<FolderSidebarProps> = ({
  defaultRoots,
  mountedVolumes,
  pinnedFolders,
  currentDir,
  onSelectDir,
  onPinFolderDialog,
  onTogglePin,
  onRefreshVolumes,
}) => {
  const isPinned = useCallback(
    (path: string) => pinnedFolders.some((p) => p.path === path),
    [pinnedFolders]
  );

  return (
    <aside className="sidebar">
      <div className="sidebar-section">
        <div className="sidebar-section-header">
          <span className="sidebar-section-title">Pinned Libraries</span>
          <button
            className="icon-btn-subtle"
            onClick={onPinFolderDialog}
            title="Pin a sample library folder"
          >
            <Plus size={14} />
          </button>
        </div>

        {pinnedFolders.length === 0 ? (
          <div className="sidebar-empty">
            <button className="btn-link" onClick={onPinFolderDialog}>
              + Pin a sample folder
            </button>
          </div>
        ) : (
          <div className="tree-list">
            {pinnedFolders.map((folder) => (
              <TreeNode
                key={`pin-${folder.path}`}
                entry={{ name: folder.name, path: folder.path, hasSubdirs: true }}
                depth={0}
                currentDir={currentDir}
                onSelectDir={onSelectDir}
                isPinned={isPinned}
                onTogglePin={onTogglePin}
              />
            ))}
          </div>
        )}
      </div>

      <div className="sidebar-section sidebar-grow">
        <div className="sidebar-section-header">
          <span className="sidebar-section-title">
            <HardDrive size={12} style={{ marginRight: 5 }} />
            Locations
          </span>
          <button
            className="icon-btn-subtle"
            onClick={onRefreshVolumes}
            title="Refresh mounted drives &amp; SD cards"
          >
            <RefreshCw size={12} />
          </button>
        </div>

        <div className="tree-list">
          {defaultRoots.map((root) => (
            <TreeNode
              key={root.path}
              entry={root}
              depth={0}
              currentDir={currentDir}
              onSelectDir={onSelectDir}
              isPinned={isPinned}
              onTogglePin={onTogglePin}
            />
          ))}

          <div className="sidebar-subsection-label">External Drives</div>
          {mountedVolumes.length === 0 ? (
            <div className="sidebar-muted-note">No external drives mounted</div>
          ) : (
            mountedVolumes.map((vol) => (
              <TreeNode
                key={`vol-${vol.path}`}
                entry={vol}
                depth={0}
                isVolume
                currentDir={currentDir}
                onSelectDir={onSelectDir}
                isPinned={isPinned}
                onTogglePin={onTogglePin}
              />
            ))
          )}
        </div>
      </div>
    </aside>
  );
};
