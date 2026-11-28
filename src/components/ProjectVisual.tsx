import { Globe } from 'lucide-react';
import { useState } from 'react';
import type { StudentProject } from '../types';
import { extractHostname, FEATURED_PREVIEW_IMAGES, getInitials } from '../lib/utils';

interface ProjectVisualProps {
  project: StudentProject;
  imageIndex?: number;
}

const SURFACE_THEMES = [
  'from-sky-50 via-blue-50/70 to-white',
  'from-sky-100/70 via-sky-50 to-white',
  'from-blue-50 via-sky-50/80 to-white',
  'from-cyan-50/70 via-sky-50 to-white',
];

export function ProjectVisual({ project, imageIndex }: ProjectVisualProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const previewImage =
    typeof imageIndex === 'number' &&
    imageIndex >= 0 &&
    imageIndex < FEATURED_PREVIEW_IMAGES.length
      ? FEATURED_PREVIEW_IMAGES[imageIndex]
      : null;

  if (previewImage && !imgFailed) {
    return (
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-sky-50 border-b border-sky-100">
        <img
          src={previewImage}
          alt={`${project.site_name} — ${project.student_name} loyihasi`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  const themeClass = SURFACE_THEMES[project.id % SURFACE_THEMES.length];
  const domain = extractHostname(project.site_url);
  const initials = getInitials(project.student_name);

  return (
    <div
      className={`relative aspect-[4/3] w-full overflow-hidden bg-gradient-to-br ${themeClass} border-b border-sky-100 p-5 flex flex-col justify-between select-none`}
    >
      {/* Clean minimalist browser frame bar */}
      <div className="bg-white/95 border border-sky-100 rounded-xl shadow-[0_1px_2px_rgba(14,165,233,0.06)] overflow-hidden flex-1 flex flex-col">
        <div className="px-3.5 py-2 border-b border-sky-100/80 flex items-center gap-2 bg-sky-50/50">
          <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
            <span className="w-2 h-2 rounded-full bg-sky-200" />
            <span className="w-2 h-2 rounded-full bg-sky-200" />
            <span className="w-2 h-2 rounded-full bg-sky-200" />
          </div>
          <div className="flex-1 min-w-0 flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-white border border-sky-100 text-[11px] font-mono text-slate-500 truncate">
            <Globe className="w-3 h-3 text-sky-500 shrink-0" />
            <span className="truncate">{domain}</span>
          </div>
        </div>

        {/* Clean editorial typographic preview body */}
        <div className="p-4 flex-1 flex flex-col justify-between">
          <div>
            <p className="text-[11px] font-medium text-sky-700 tracking-tight truncate">
              {project.group_name}
            </p>
            <p className="mt-1 font-display text-base font-bold text-slate-900 leading-snug line-clamp-2">
              {project.site_name}
            </p>
          </div>

          <div className="pt-3 border-t border-sky-50 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-sky-100 text-sky-800 text-xs font-semibold flex items-center justify-center shrink-0">
                {initials}
              </div>
              <span className="text-xs text-slate-600 truncate">{project.student_name}</span>
            </div>
            <span className="text-[11px] font-mono text-sky-700 shrink-0">Live</span>
          </div>
        </div>
      </div>
    </div>
  );
}
