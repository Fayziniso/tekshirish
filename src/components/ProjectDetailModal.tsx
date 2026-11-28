import { Check, Copy, ExternalLink, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { StudentProject } from '../types';
import { extractHostname, formatUzDate, getSafeExternalUrl } from '../lib/utils';
import { ProjectVisual } from './ProjectVisual';

interface ProjectDetailModalProps {
  project: StudentProject | null;
  imageIndex?: number;
  onClose: () => void;
}

export function ProjectDetailModal({ project, imageIndex, onClose }: ProjectDetailModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!project) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [project, onClose]);

  useEffect(() => {
    setCopied(false);
  }, [project?.id]);

  if (!project) return null;

  const safeUrl = getSafeExternalUrl(project.site_url);
  const hostname = extractHostname(project.site_url);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(project.site_url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in iframe context
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-2xl border border-sky-100 shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative">
          <ProjectVisual project={project} imageIndex={imageIndex} />
          <button
            type="button"
            onClick={onClose}
            aria-label="Yopish"
            className="absolute top-3 right-3 w-10 h-10 rounded-xl bg-white/95 hover:bg-white text-slate-800 border border-sky-100 flex items-center justify-center shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 sm:p-7 overflow-y-auto space-y-5">
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span className="font-semibold text-sky-700">{project.group_name}</span>
              <span aria-hidden="true">·</span>
              <span>{project.student_name}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{formatUzDate(project.created_at)}</span>
              {project.source === 'telegram' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Telegram bot</span>
                </>
              )}
            </div>

            <h2
              id="project-modal-title"
              className="mt-2 font-display text-2xl font-bold text-slate-900 tracking-tight"
            >
              {project.site_name}
            </h2>

            {project.description && (
              <p className="mt-2.5 text-sm sm:text-base text-slate-600 leading-relaxed">
                {project.description}
              </p>
            )}
          </div>

          <div className="pt-4 border-t border-sky-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-slate-500">Sayt havolasi</p>
              <p className="mt-0.5 text-sm font-mono text-slate-800 truncate" title={project.site_url}>
                {hostname}
              </p>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
              >
                {copied ? <Check className="w-4 h-4 text-sky-700" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Nusxalandi' : 'Havolani nusxalash'}</span>
              </button>

              {safeUrl && (
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  <span>Saytni ochish</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
