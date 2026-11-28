import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { ProjectStatus, StudentProject } from '../types';

export interface ProjectFormValues {
  group_name: string;
  student_name: string;
  site_name: string;
  site_url: string;
  description: string;
  status: ProjectStatus;
  featured: boolean;
}

interface AdminProjectModalProps {
  open: boolean;
  editingProject: StudentProject | null;
  existingGroups: string[];
  submitting: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSubmit: (values: ProjectFormValues) => Promise<void>;
}

export function AdminProjectModal({
  open,
  editingProject,
  existingGroups,
  submitting,
  errorMessage,
  onClose,
  onSubmit,
}: AdminProjectModalProps) {
  const [groupName, setGroupName] = useState('');
  const [studentName, setStudentName] = useState('');
  const [siteName, setSiteName] = useState('');
  const [siteUrl, setSiteUrl] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('published');
  const [featured, setFeatured] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingProject) {
      setGroupName(editingProject.group_name);
      setStudentName(editingProject.student_name);
      setSiteName(editingProject.site_name);
      setSiteUrl(editingProject.site_url);
      setDescription(editingProject.description);
      setStatus(editingProject.status);
      setFeatured(editingProject.featured);
    } else {
      setGroupName('');
      setStudentName('');
      setSiteName('');
      setSiteUrl('');
      setDescription('');
      setStatus('published');
      setFeatured(false);
    }
  }, [open, editingProject]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onSubmit({
      group_name: groupName.trim(),
      student_name: studentName.trim(),
      site_name: siteName.trim(),
      site_url: siteUrl.trim(),
      description: description.trim(),
      status,
      featured,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-project-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-2xl border border-sky-100 shadow-xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-sky-100 flex items-center justify-between gap-4">
          <h2
            id="admin-project-modal-title"
            className="font-display text-lg font-bold text-slate-900"
          >
            {editingProject ? 'Loyihani tahrirlash' : 'Yangi loyiha qo‘shish'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Yopish"
            className="w-9 h-9 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-sky-50 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              {errorMessage}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="proj-group"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Guruh nomi *
              </label>
              <input
                id="proj-group"
                type="text"
                list="meta-groups-datalist"
                required
                maxLength={60}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Frontend n104"
                className="w-full h-11 px-3.5 text-sm bg-white border border-sky-200 rounded-xl focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
              <datalist id="meta-groups-datalist">
                {(existingGroups.length > 0
                  ? existingGroups
                  : ['Backend n21', 'Backend n22', 'Backend n23', 'Frontend n104', 'Frontend n116']
                ).map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="proj-student"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Ism va familiya *
              </label>
              <input
                id="proj-student"
                type="text"
                required
                maxLength={100}
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="Azizbek Karimov"
                className="w-full h-11 px-3.5 text-sm bg-white border border-sky-200 rounded-xl focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="proj-site-name"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Sayt nomi *
            </label>
            <input
              id="proj-site-name"
              type="text"
              required
              maxLength={120}
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              placeholder="Toshkent Kitoblar Olami"
              className="w-full h-11 px-3.5 text-sm bg-white border border-sky-200 rounded-xl focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="proj-site-url"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Sayt havolasi (URL) *
            </label>
            <input
              id="proj-site-url"
              type="url"
              required
              maxLength={500}
              value={siteUrl}
              onChange={(e) => setSiteUrl(e.target.value)}
              placeholder="https://mening-saytim.vercel.app"
              className="w-full h-11 px-3.5 text-sm font-mono bg-white border border-sky-200 rounded-xl focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="proj-desc"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Qisqa tavsif (ixtiyoriy)
            </label>
            <textarea
              id="proj-desc"
              rows={3}
              maxLength={400}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Sayt haqida qisqacha izoh..."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-sky-200 rounded-xl focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label
                htmlFor="proj-status"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Holat
              </label>
              <select
                id="proj-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                className="w-full h-11 px-3 text-sm bg-white border border-sky-200 rounded-xl focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              >
                <option value="published">Faol (saytda ko‘rinadi)</option>
                <option value="hidden">Yashirin (faqat adminda)</option>
              </select>
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => setFeatured(e.target.checked)}
                  className="w-4 h-4 rounded border-sky-300 text-sky-600 focus:ring-sky-500"
                />
                <span className="text-sm font-medium text-slate-700">
                  Yuqorida ajratib ko‘rsatish
                </span>
              </label>
            </div>
          </div>

          <div className="pt-4 border-t border-sky-100 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-sky-50 rounded-xl transition-colors min-h-[44px]"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-xl transition-colors min-h-[44px]"
            >
              {submitting ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
