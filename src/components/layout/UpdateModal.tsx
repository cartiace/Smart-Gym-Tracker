import React from 'react';
import { DownloadCloud, ExternalLink, SkipForward, X } from 'lucide-react';
import { Badge, Button, Modal } from '../ui/primitives';
import {
  APP_VERSION,
  formatReleaseNotesPreview,
  openUpdateDownload,
  type AvailableUpdateInfo,
} from '../../lib/app-updates';
import { formatShortDate } from '../../lib/utils';

interface UpdateModalProps {
  update: AvailableUpdateInfo | null;
  onClose: () => void;
  onSkip: (version: string) => void;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({ update, onClose, onSkip }) => {
  if (!update) return null;

  const previewLines = formatReleaseNotesPreview(update.notes, 8);
  const sizeMb =
    update.downloadSizeBytes && update.downloadSizeBytes > 0
      ? `${(update.downloadSizeBytes / (1024 * 1024)).toFixed(2)} MB`
      : null;

  return (
    <Modal
      open={Boolean(update)}
      onClose={onClose}
      title="Update Available"
      description={update.title}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--surface-2)] border border-[rgba(200,241,53,0.28)]">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <DownloadCloud className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs text-[var(--text-dim)]">Version</div>
              <div className="font-display font-bold text-base text-[var(--text)] tabular-nums">
                v{APP_VERSION} → <span className="text-[var(--accent)]">v{update.version}</span>
              </div>
            </div>
          </div>
          <div className="text-right space-y-0.5 shrink-0">
            {update.publishedAt && (
              <div className="text-[11px] text-[var(--text-muted)]">{formatShortDate(update.publishedAt)}</div>
            )}
            {sizeMb && <Badge variant="muted">{sizeMb}</Badge>}
          </div>
        </div>

        {previewLines.length > 0 && (
          <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--border)] p-3 space-y-1.5 max-h-48 overflow-y-auto">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-dim)]">
              What’s New
            </div>
            <ul className="space-y-1 text-xs text-[var(--text-muted)] leading-snug">
              {previewLines.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        )}

        <p className="text-[11px] text-[var(--text-dim)] leading-relaxed">
          Your workouts, splits, PRs, and progression history stay safe when updating over your current version.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
          <Button
            variant="primary"
            className="sm:col-span-3"
            onClick={() => {
              openUpdateDownload(update.downloadUrl);
              onClose();
            }}
          >
            <DownloadCloud className="h-4 w-4" /> Update
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="sm:col-span-1"
            onClick={onClose}
          >
            <X className="h-3.5 w-3.5" /> Close
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="sm:col-span-1"
            onClick={() => onSkip(update.version)}
          >
            <SkipForward className="h-3.5 w-3.5" /> Skip
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="sm:col-span-1"
            onClick={() => openUpdateDownload(update.releaseUrl)}
          >
            <ExternalLink className="h-3.5 w-3.5" /> Notes
          </Button>
        </div>
      </div>
    </Modal>
  );
};
