import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Star,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type {
  AdminProjectsResponse,
  AuthStatusResponse,
  BotStatusInfo,
  PortalStats,
  ProjectSort,
  ProjectSource,
  ProjectStatus,
  StudentProject,
} from '../types';
import {
  extractHostname,
  formatUzDate,
  formatUzDateTime,
  getSafeExternalUrl,
} from '../lib/utils';
import { AdminProjectModal } from './AdminProjectModal';
import type { ProjectFormValues } from './AdminProjectModal';

interface AdminPanelProps {
  adminToken: string | null;
  onTokenChange: (token: string | null) => void;
}

const EMPTY_STATS: PortalStats = {
  totalProjects: 0,
  publishedProjects: 0,
  hiddenProjects: 0,
  totalGroups: 0,
  totalStudents: 0,
  telegramSubmissions: 0,
  groups: [],
};

export function AdminPanel({ adminToken, onTokenChange }: AdminPanelProps) {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<'table' | 'bot'>('table');
  const [projects, setProjects] = useState<StudentProject[]>([]);
  const [stats, setStats] = useState<PortalStats>(EMPTY_STATS);
  const [botStatus, setBotStatus] = useState<BotStatusInfo | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | ProjectSource>('all');
  const [sortBy, setSortBy] = useState<ProjectSort>('newest');

  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<StudentProject | null>(null);
  const [modalSubmitting, setModalSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<{
    mode: 'single' | 'bulk';
    project?: StudentProject;
    count?: number;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reconnectingBot, setReconnectingBot] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

  const authHeaders = useCallback((): HeadersInit => {
    return adminToken ? { Authorization: `Bearer ${adminToken}` } : {};
  }, [adminToken]);

  const checkAuthStatus = useCallback(async () => {
    setAuthLoading(true);
    try {
      const res = await fetch('/api/auth/status', { headers: authHeaders() });
      const data = (await res.json()) as AuthStatusResponse;
      setAuthStatus(data);
      if (!data.authenticated && adminToken) {
        onTokenChange(null);
      }
    } catch {
      setAuthError("Server bilan bog'lanib bo'lmadi.");
    } finally {
      setAuthLoading(false);
    }
  }, [adminToken, authHeaders, onTokenChange]);

  useEffect(() => {
    void checkAuthStatus();
  }, [checkAuthStatus]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadAdminProjects = useCallback(async () => {
    if (!adminToken) return;
    setDataLoading(true);
    setDataError(null);
    try {
      const params = new URLSearchParams();
      if (debouncedQuery) params.set('q', debouncedQuery);
      if (groupFilter !== 'all') params.set('group', groupFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (sourceFilter !== 'all') params.set('source', sourceFilter);
      params.set('sort', sortBy);

      const res = await fetch(`/api/admin/projects?${params.toString()}`, {
        headers: authHeaders(),
      });
      if (res.status === 401) {
        onTokenChange(null);
        return;
      }
      if (!res.ok) throw new Error('Yuklash xatoligi');
      const data = (await res.json()) as AdminProjectsResponse;
      setProjects(data.projects);
      setStats(data.stats);
      setSelectedIds((prev) => prev.filter((id) => data.projects.some((p) => p.id === id)));
    } catch {
      setDataError("Jadval ma'lumotlarini yuklashda xatolik yuz berdi.");
    } finally {
      setDataLoading(false);
    }
  }, [
    adminToken,
    authHeaders,
    debouncedQuery,
    groupFilter,
    onTokenChange,
    sortBy,
    sourceFilter,
    statusFilter,
  ]);

  const loadBotStatus = useCallback(async () => {
    if (!adminToken) return;
    try {
      const res = await fetch('/api/admin/bot-status', { headers: authHeaders() });
      if (res.status === 401) {
        onTokenChange(null);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { bot: BotStatusInfo };
        setBotStatus(data.bot);
      }
    } catch {
      // Ignore silent bot refresh failure
    }
  }, [adminToken, authHeaders, onTokenChange]);

  useEffect(() => {
    if (adminToken && authStatus?.authenticated) {
      void loadAdminProjects();
      void loadBotStatus();
    }
  }, [adminToken, authStatus?.authenticated, loadAdminProjects, loadBotStatus]);

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (authPassword.trim().length < 6) {
      setAuthError("Parol kamida 6 ta belgidan iborat bo'lishi kerak.");
      return;
    }
    if (authPassword !== authConfirmPassword) {
      setAuthError("Parollar mos kelmadi. Qaytadan tekshiring.");
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: authPassword }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error ?? "Parolni saqlab bo'lmadi.");
        return;
      }
      setAuthPassword('');
      setAuthConfirmPassword('');
      onTokenChange(data.token);
      setAuthStatus({ authenticated: true, needsSetup: false, usingEnvPasscode: false });
      showToast('Admin paroli muvaffaqiyatli o‘rnatildi.');
    } catch {
      setAuthError("Server bilan bog'lanishda xatolik.");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!authPassword.trim()) {
      setAuthError('Parolni kiriting.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: authPassword }),
      });
      const data = (await res.json()) as { token?: string; error?: string; needsSetup?: boolean };
      if (!res.ok || !data.token) {
        if (data.needsSetup) {
          setAuthStatus({ authenticated: false, needsSetup: true, usingEnvPasscode: false });
        }
        setAuthError(data.error ?? "Parol noto'g'ri.");
        return;
      }
      setAuthPassword('');
      onTokenChange(data.token);
      setAuthStatus((prev) =>
        prev
          ? { ...prev, authenticated: true }
          : { authenticated: true, needsSetup: false, usingEnvPasscode: false },
      );
    } catch {
      setAuthError("Server bilan bog'lanishda xatolik.");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (adminToken) {
      try {
        await fetch('/api/auth/logout', { method: 'POST', headers: authHeaders() });
      } catch {
        // Ignore
      }
    }
    onTokenChange(null);
    setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : null));
  };

  const handleSaveProject = async (values: ProjectFormValues) => {
    setModalSubmitting(true);
    setModalError(null);
    try {
      const url = editingProject
        ? `/api/admin/projects/${editingProject.id}`
        : '/api/admin/projects';
      const method = editingProject ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify(values),
      });
      const data = (await res.json()) as { error?: string };
      if (res.status === 401) {
        onTokenChange(null);
        return;
      }
      if (!res.ok) {
        setModalError(data.error ?? "Saqlashda xatolik yuz berdi.");
        return;
      }
      setModalOpen(false);
      setEditingProject(null);
      await loadAdminProjects();
      showToast(editingProject ? 'Loyiha yangilandi.' : 'Yangi loyiha bazaga qo‘shildi.');
    } catch {
      setModalError("Server bilan bog'lanishda xatolik.");
    } finally {
      setModalSubmitting(false);
    }
  };

  const handleToggleStatus = async (project: StudentProject) => {
    const nextStatus: ProjectStatus = project.status === 'published' ? 'hidden' : 'published';
    try {
      const res = await fetch(`/api/admin/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.status === 401) {
        onTokenChange(null);
        return;
      }
      if (res.ok) {
        await loadAdminProjects();
        showToast(nextStatus === 'published' ? 'Loyiha faollashtirildi.' : 'Loyiha yashirildi.');
      }
    } catch {
      // Ignore
    }
  };

  const handleToggleFeatured = async (project: StudentProject) => {
    try {
      const res = await fetch(`/api/admin/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ featured: !project.featured }),
      });
      if (res.status === 401) {
        onTokenChange(null);
        return;
      }
      if (res.ok) {
        await loadAdminProjects();
      }
    } catch {
      // Ignore
    }
  };

  const executeDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      if (confirmDelete.mode === 'single' && confirmDelete.project) {
        const res = await fetch(`/api/admin/projects/${confirmDelete.project.id}`, {
          method: 'DELETE',
          headers: authHeaders(),
        });
        if (res.status === 401) {
          onTokenChange(null);
          return;
        }
        if (res.ok) {
          showToast('Loyiha o‘chirildi.');
        }
      } else if (confirmDelete.mode === 'bulk' && selectedIds.length > 0) {
        const res = await fetch('/api/admin/projects/bulk-delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders() },
          body: JSON.stringify({ ids: selectedIds }),
        });
        if (res.status === 401) {
          onTokenChange(null);
          return;
        }
        if (res.ok) {
          setSelectedIds([]);
          showToast('Tanlangan loyihalar o‘chirildi.');
        }
      }
      setConfirmDelete(null);
      await loadAdminProjects();
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const params = new URLSearchParams();
      if (debouncedQuery) params.set('q', debouncedQuery);
      if (groupFilter !== 'all') params.set('group', groupFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      params.set('sort', sortBy);

      const res = await fetch(`/api/admin/export?${params.toString()}`, {
        headers: authHeaders(),
      });
      if (res.status === 401) {
        onTokenChange(null);
        return;
      }
      if (!res.ok) return;
      const blob = await res.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = 'meta-it-school-loyihalar.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(downloadUrl);
      showToast('CSV jadval yuklab olindi.');
    } finally {
      setExportingCsv(false);
    }
  };

  const handleReconnectBot = async () => {
    setReconnectingBot(true);
    try {
      const res = await fetch('/api/admin/bot-reconnect', {
        method: 'POST',
        headers: authHeaders(),
      });
      if (res.status === 401) {
        onTokenChange(null);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { bot: BotStatusInfo };
        setBotStatus(data.bot);
        showToast(
          data.bot.connected ? 'Telegram bot muvaffaqiyatli ulandi.' : 'Bot holati yangilandi.',
        );
      }
    } finally {
      setReconnectingBot(false);
    }
  };

  const handleCopyUrl = async (project: StudentProject) => {
    try {
      await navigator.clipboard.writeText(project.site_url);
      setCopiedId(project.id);
      setTimeout(() => setCopiedId((prev) => (prev === project.id ? null : prev)), 1600);
    } catch {
      // Ignore
    }
  };

  const allSelected = projects.length > 0 && selectedIds.length === projects.length;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(projects.map((p) => p.id));
    }
  };

  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  // Auth loading state
  if (authLoading) {
    return (
      <main className="max-w-md mx-auto px-4 py-20 text-center">
        <p className="text-sm text-slate-500">Admin panel tekshirilmoqda...</p>
      </main>
    );
  }

  // First-run setup or Login gate
  if (!adminToken || !authStatus?.authenticated) {
    const isSetup = authStatus?.needsSetup === true;

    return (
      <main className="max-w-md mx-auto px-4 py-14 sm:py-20">
        <div className="bg-white border border-sky-100 rounded-2xl p-6 sm:p-8">
          <div className="w-11 h-11 rounded-xl bg-sky-50 border border-sky-100 text-sky-700 flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>

          <h1 className="mt-4 font-display text-2xl font-bold text-slate-900 tracking-tight">
            {isSetup ? 'Admin parolini o‘rnating' : 'Admin panelga kirish'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
            {isSetup
              ? "Meta IT School admin panelini himoyalash uchun bir martalik kirish parolini yarating."
              : "Loyihalar jadvali va Telegram bot boshqaruviga kirish uchun admin parolini kiriting."}
          </p>

          {authError && (
            <div className="mt-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              {authError}
            </div>
          )}

          <form
            onSubmit={isSetup ? handleSetupSubmit : handleLoginSubmit}
            className="mt-6 space-y-4"
          >
            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {isSetup ? 'Yangi admin paroli (kamida 6 belgi)' : 'Admin paroli'}
              </label>
              <input
                id="admin-password"
                type="password"
                required
                minLength={isSetup ? 6 : 1}
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-11 px-3.5 text-sm bg-white border border-sky-200 rounded-xl focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>

            {isSetup && (
              <div>
                <label
                  htmlFor="admin-password-confirm"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Parolni tasdiqlang
                </label>
                <input
                  id="admin-password-confirm"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={authConfirmPassword}
                  onChange={(e) => setAuthConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-11 px-3.5 text-sm bg-white border border-sky-200 rounded-xl focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full h-11 px-4 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-xl transition-colors"
            >
              {authSubmitting
                ? 'Tekshirilmoqda...'
                : isSetup
                  ? 'Parolni saqlash va kirish'
                  : 'Kirish'}
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-sm font-medium px-4 py-3 rounded-xl shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Sidebar Navigation (248px on desktop, horizontal bar on mobile) */}
        <aside className="w-full lg:w-[248px] shrink-0 bg-white border border-sky-100 rounded-2xl p-3 space-y-1">
          <div className="px-3 py-2 hidden lg:block">
            <p className="text-xs font-semibold text-slate-400">Boshqaruv</p>
          </div>

          <div className="flex lg:flex-col gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('table')}
              className={`flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
                activeTab === 'table'
                  ? 'bg-sky-50 text-sky-900'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Table2 className="w-4 h-4 text-sky-600 shrink-0" />
              <span>Loyihalar jadvali</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('bot');
                void loadBotStatus();
              }}
              className={`flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
                activeTab === 'bot'
                  ? 'bg-sky-50 text-sky-900'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Send className="w-4 h-4 text-sky-600 shrink-0" />
              <span>Telegram bot</span>
            </button>
          </div>

          <div className="pt-2 mt-2 border-t border-sky-100 hidden lg:block">
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium text-slate-600 hover:text-red-700 hover:bg-red-50/70 rounded-xl transition-colors"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Chiqish</span>
            </button>
          </div>
        </aside>

        {/* Main Workspace Content */}
        <section className="flex-1 min-w-0 w-full space-y-6">
          {/* Top Breadcrumb + Primary Actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500">
                Meta IT School / Admin panel /{' '}
                {activeTab === 'table' ? 'Loyihalar jadvali' : 'Telegram bot'}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 tracking-tight">
                {activeTab === 'table' ? 'O‘quvchilar loyihalari jadvali' : 'Telegram bot integratsiyasi'}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {activeTab === 'table' && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleExportCsv()}
                    disabled={exportingCsv}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-sky-200 hover:bg-sky-50 rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                  >
                    <Download className="w-4 h-4" />
                    <span>{exportingCsv ? 'Yuklanmoqda...' : 'CSV eksport'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProject(null);
                      setModalError(null);
                      setModalOpen(true);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Yangi loyiha</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => void handleLogout()}
                className="lg:hidden inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-slate-600 bg-white border border-sky-200 hover:text-red-700 rounded-xl min-h-[44px]"
              >
                <LogOut className="w-4 h-4" />
                <span>Chiqish</span>
              </button>
            </div>
          </div>

          {activeTab === 'table' ? (
            <>
              {/* Flat Metric Strip */}
              <div className="bg-white border border-sky-100 rounded-2xl grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-sky-100">
                <div className="p-4 sm:p-5">
                  <p className="text-xs text-slate-500">Jami bazada</p>
                  <p className="mt-1 font-display text-2xl font-bold text-slate-900 tabular-nums">
                    {stats.totalProjects}
                  </p>
                </div>
                <div className="p-4 sm:p-5">
                  <p className="text-xs text-slate-500">Faol (saytda)</p>
                  <p className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums">
                    {stats.publishedProjects}
                  </p>
                </div>
                <div className="p-4 sm:p-5">
                  <p className="text-xs text-slate-500">Yashirin</p>
                  <p className="mt-1 font-display text-2xl font-bold text-slate-700 tabular-nums">
                    {stats.hiddenProjects}
                  </p>
                </div>
                <div className="p-4 sm:p-5">
                  <p className="text-xs text-slate-500">Telegram botdan</p>
                  <p className="mt-1 font-display text-2xl font-bold text-sky-700 tabular-nums">
                    {stats.telegramSubmissions}
                  </p>
                </div>
              </div>

              {/* Admin Filter & Search Toolbar */}
              <div className="bg-white border border-sky-100 rounded-2xl p-4 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-5 relative">
                    <Search
                      className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Ism, guruh, sayt nomi, havola, @telegram..."
                      aria-label="Admin jadvalida qidirish"
                      className="w-full h-11 pl-10 pr-9 text-sm bg-sky-50/40 border border-sky-200/80 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Tozalash"
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="md:col-span-2">
                    <select
                      value={groupFilter}
                      onChange={(e) => setGroupFilter(e.target.value)}
                      aria-label="Guruh bo'yicha filtr"
                      className="w-full h-11 px-3 text-sm bg-white border border-sky-200/80 rounded-xl text-slate-800 focus:outline-none focus:border-sky-500"
                    >
                      <option value="all">Barcha guruhlar</option>
                      {stats.groups.map((g) => (
                        <option key={g.group_name} value={g.group_name}>
                          {g.group_name} ({g.count})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as 'all' | ProjectStatus)}
                      aria-label="Holat bo'yicha filtr"
                      className="w-full h-11 px-3 text-sm bg-white border border-sky-200/80 rounded-xl text-slate-800 focus:outline-none focus:border-sky-500"
                    >
                      <option value="all">Barcha holatlar</option>
                      <option value="published">Faol</option>
                      <option value="hidden">Yashirin</option>
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <select
                      value={sourceFilter}
                      onChange={(e) => setSourceFilter(e.target.value as 'all' | ProjectSource)}
                      aria-label="Manba bo'yicha filtr"
                      className="w-full h-11 px-3 text-sm bg-white border border-sky-200/80 rounded-xl text-slate-800 focus:outline-none focus:border-sky-500"
                    >
                      <option value="all">Barcha manbalar</option>
                      <option value="telegram">Telegram bot</option>
                      <option value="admin">Admin qo‘shgan</option>
                    </select>
                  </div>

                  <div className="md:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => void loadAdminProjects()}
                      title="Yangilash"
                      aria-label="Jadvalni yangilash"
                      className="w-full md:w-11 h-11 inline-flex items-center justify-center rounded-xl border border-sky-200/80 text-slate-600 hover:text-sky-700 hover:bg-sky-50 transition-colors"
                    >
                      <RefreshCw className={`w-4 h-4 ${dataLoading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-sky-50 text-xs text-slate-600">
                  <div className="flex items-center gap-3">
                    <span className="tabular-nums font-medium">
                      Topildi: {projects.length} ta loyiha
                    </span>
                    {selectedIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDelete({ mode: 'bulk', count: selectedIds.length })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 font-semibold transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Tanlanganlarni o‘chirish ({selectedIds.length})</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <label htmlFor="admin-sort" className="text-slate-500">
                      Saralash:
                    </label>
                    <select
                      id="admin-sort"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as ProjectSort)}
                      className="h-8 px-2.5 text-xs bg-white border border-sky-200 rounded-lg text-slate-800 focus:outline-none focus:border-sky-500"
                    >
                      <option value="newest">Eng yangilari</option>
                      <option value="oldest">Eng eskilari</option>
                      <option value="student_asc">O‘quvchi (A–Z)</option>
                      <option value="site_asc">Sayt nomi (A–Z)</option>
                      <option value="group_asc">Guruh (A–Z)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Error Banner */}
              {dataError && (
                <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between gap-4">
                  <span>{dataError}</span>
                  <button
                    type="button"
                    onClick={() => void loadAdminProjects()}
                    className="px-3.5 py-1.5 text-xs font-semibold bg-white border border-red-200 rounded-lg text-red-700 hover:bg-red-100"
                  >
                    Qayta urinish
                  </button>
                </div>
              )}

              {/* High-Density Data Table */}
              <div className="bg-white border border-sky-100 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[880px]">
                    <thead>
                      <tr className="border-b border-sky-100 bg-sky-50/60 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4 w-10">
                          <input
                            type="checkbox"
                            checked={allSelected}
                            onChange={toggleSelectAll}
                            aria-label="Barchasini tanlash"
                            className="w-4 h-4 rounded border-sky-300 text-sky-600 focus:ring-sky-500"
                          />
                        </th>
                        <th className="py-3 px-3 w-14">ID</th>
                        <th className="py-3 px-4">O‘quvchi</th>
                        <th className="py-3 px-4">Guruh</th>
                        <th className="py-3 px-4">Sayt nomi va havola</th>
                        <th className="py-3 px-4">Manba</th>
                        <th className="py-3 px-4">Holat</th>
                        <th className="py-3 px-4 text-right">Sana</th>
                        <th className="py-3 px-4 text-right">Amallar</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-sky-50 text-sm">
                      {dataLoading && projects.length === 0 ? (
                        Array.from({ length: 5 }).map((_, idx) => (
                          <tr key={idx} className="animate-pulse">
                            <td colSpan={9} className="py-4 px-4">
                              <div className="h-4 bg-sky-50 rounded w-full" />
                            </td>
                          </tr>
                        ))
                      ) : projects.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-12 px-4 text-center">
                            <p className="font-display font-semibold text-slate-900">
                              Jadvalda mos yozuvlar topilmadi
                            </p>
                            <p className="mt-1 text-xs text-slate-500">
                              Qidiruv filtrini o‘zgartiring yoki yangi loyiha qo‘shing.
                            </p>
                          </td>
                        </tr>
                      ) : (
                        projects.map((project) => {
                          const safeUrl = getSafeExternalUrl(project.site_url);
                          const isSelected = selectedIds.includes(project.id);

                          return (
                            <tr
                              key={project.id}
                              className={`transition-colors ${
                                isSelected ? 'bg-sky-50/70' : 'hover:bg-sky-50/40'
                              }`}
                            >
                              <td className="py-3 px-4 align-middle">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleSelectOne(project.id)}
                                  aria-label={`${project.site_name} loyihasini tanlash`}
                                  className="w-4 h-4 rounded border-sky-300 text-sky-600 focus:ring-sky-500"
                                />
                              </td>

                              <td className="py-3 px-3 font-mono text-xs text-slate-500 tabular-nums align-middle">
                                #{project.id}
                              </td>

                              <td className="py-3 px-4 align-middle">
                                <p className="font-semibold text-slate-900 leading-snug">
                                  {project.student_name}
                                </p>
                                {project.telegram_username && (
                                  <p className="text-xs font-mono text-slate-500 mt-0.5">
                                    @{project.telegram_username}
                                  </p>
                                )}
                              </td>

                              <td className="py-3 px-4 font-medium text-sky-800 whitespace-nowrap align-middle">
                                {project.group_name}
                              </td>

                              <td className="py-3 px-4 align-middle max-w-[280px]">
                                <p className="font-semibold text-slate-900 truncate">
                                  {project.site_name}
                                </p>
                                <div className="mt-0.5 flex items-center gap-2">
                                  {safeUrl ? (
                                    <a
                                      href={safeUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-mono text-xs text-sky-700 hover:underline truncate max-w-[200px]"
                                    >
                                      <span className="truncate">
                                        {extractHostname(project.site_url)}
                                      </span>
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                    </a>
                                  ) : (
                                    <span className="text-xs text-slate-400">Noto‘g‘ri havola</span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyUrl(project)}
                                    title="Havolani nusxalash"
                                    aria-label="Havolani nusxalash"
                                    className="text-slate-400 hover:text-sky-700 p-1 rounded"
                                  >
                                    {copiedId === project.id ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              </td>

                              <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap align-middle">
                                {project.source === 'telegram' ? 'Telegram bot' : 'Admin'}
                              </td>

                              <td className="py-3 px-4 whitespace-nowrap align-middle">
                                <button
                                  type="button"
                                  onClick={() => void handleToggleStatus(project)}
                                  className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg transition-colors ${
                                    project.status === 'published'
                                      ? 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                                      : 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                                  }`}
                                >
                                  {project.status === 'published' ? (
                                    <>
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>Faol</span>
                                    </>
                                  ) : (
                                    <>
                                      <EyeOff className="w-3.5 h-3.5" />
                                      <span>Yashirin</span>
                                    </>
                                  )}
                                </button>
                              </td>

                              <td className="py-3 px-4 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap align-middle">
                                {formatUzDate(project.created_at)}
                              </td>

                              <td className="py-3 px-4 text-right whitespace-nowrap align-middle">
                                <div className="inline-flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleFeatured(project)}
                                    title={
                                      project.featured
                                        ? 'Saralanganlardan olish'
                                        : 'Yuqorida ajratib ko‘rsatish'
                                    }
                                    aria-label="Saralangan holatini almashtirish"
                                    className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors ${
                                      project.featured
                                        ? 'text-amber-600 bg-amber-50 hover:bg-amber-100'
                                        : 'text-slate-400 hover:text-amber-600 hover:bg-sky-50'
                                    }`}
                                  >
                                    <Star
                                      className={`w-4 h-4 ${project.featured ? 'fill-amber-500' : ''}`}
                                    />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingProject(project);
                                      setModalError(null);
                                      setModalOpen(true);
                                    }}
                                    title="Tahrirlash"
                                    aria-label={`${project.site_name} loyihasini tahrirlash`}
                                    className="w-8 h-8 rounded-lg text-slate-500 hover:text-sky-700 hover:bg-sky-50 inline-flex items-center justify-center transition-colors"
                                  >
                                    <Pencil className="w-4 h-4" />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmDelete({ mode: 'single', project })
                                    }
                                    title="O‘chirish"
                                    aria-label={`${project.site_name} loyihasini o‘chirish`}
                                    className="w-8 h-8 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 inline-flex items-center justify-center transition-colors"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            /* Telegram Bot Management Tab */
            <div className="space-y-6">
              <div className="bg-white border border-sky-100 rounded-2xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-sky-100">
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Telegram bot ulanish holati
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      Bot server tomonidan xavfsiz muhit o‘zgaruvchisi (TELEGRAM_BOT_TOKEN) orqali
                      ishlaydi va kelgan loyihalarni avtomatik bazaga yozadi.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleReconnectBot()}
                    disabled={reconnectingBot}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                  >
                    <RefreshCw className={`w-4 h-4 ${reconnectingBot ? 'animate-spin' : ''}`} />
                    <span>
                      {reconnectingBot
                        ? 'Tekshirilmoqda...'
                        : botStatus?.mode === 'webhook'
                          ? 'Webhook ulash / Tekshirish'
                          : 'Ulanishni tekshirish'}
                    </span>
                  </button>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">Holat</dt>
                    <dd
                      className={`mt-1 font-semibold ${
                        botStatus?.connected
                          ? 'text-emerald-700'
                          : botStatus?.configured
                            ? 'text-amber-700'
                            : 'text-slate-700'
                      }`}
                    >
                      {botStatus?.connected
                        ? 'Faol va ulangan'
                        : botStatus?.configured
                          ? 'Token kiritilgan, ulanish kerak'
                          : 'Token sozlanmagan'}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs text-slate-500">Bot username</dt>
                    <dd className="mt-1 font-mono font-medium text-slate-900">
                      {botStatus?.botUsername ? `@${botStatus.botUsername}` : '—'}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs text-slate-500">Ishlash rejimi</dt>
                    <dd className="mt-1 font-medium text-slate-900">
                      {botStatus?.mode === 'webhook' ? 'Webhook (Netlify)' : 'Polling (Server)'}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-xs text-slate-500">Oxirgi tekshiruv</dt>
                    <dd className="mt-1 font-mono text-xs text-slate-700 tabular-nums">
                      {botStatus?.lastPollAt ? formatUzDateTime(botStatus.lastPollAt) : '—'}
                    </dd>
                  </div>
                </dl>

                {botStatus?.error && (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
                    {botStatus.error}
                  </div>
                )}

                {!botStatus?.configured && (
                  <div className="p-5 rounded-xl bg-sky-50/70 border border-sky-100 space-y-2">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Telegram botni faollashtirish tartibi
                    </h3>
                    <ol className="list-decimal list-inside text-sm text-slate-700 space-y-1.5">
                      <li>
                        Netlifyda{' '}
                        <span className="font-semibold">
                          Site configuration → Environment variables
                        </span>{' '}
                        (yoki AI Studio’da <span className="font-semibold">Settings → Secrets</span>)
                        bo‘limini oching.
                      </li>
                      <li>
                        <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-white border border-sky-200">
                          TELEGRAM_BOT_TOKEN
                        </code>{' '}
                        nomi bilan bot tokeningizni qo‘shing va qayta deploy qiling.
                      </li>
                      <li>
                        So‘ng yuqoridagi «Webhook ulash / Tekshirish» tugmasini bosing.
                      </li>
                    </ol>
                  </div>
                )}

                {botStatus?.botUsername && botStatus.connected && (
                  <div className="pt-2">
                    <a
                      href={`https://t.me/${botStatus.botUsername}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-sm font-semibold text-sky-700 hover:text-sky-900 underline underline-offset-4"
                    >
                      <span>Telegramda @{botStatus.botUsername} botini ochish</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                )}
              </div>

              <div className="bg-white border border-sky-100 rounded-2xl p-6 space-y-4">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Bot buyruqlari va qabul formati
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                  <div className="space-y-2.5 text-slate-700">
                    <p>
                      <code className="font-mono text-xs font-semibold text-sky-800">/start</code> —
                      Bosh menyu va yo‘riqnoma
                    </p>
                    <p>
                      <code className="font-mono text-xs font-semibold text-sky-800">/submit</code>{' '}
                      — 4 bosqichli loyiha yuborish oynasi
                    </p>
                    <p>
                      <code className="font-mono text-xs font-semibold text-sky-800">/my</code> —
                      O‘quvchi o‘zi yuborgan saytlar ro‘yxati
                    </p>
                    <p>
                      <code className="font-mono text-xs font-semibold text-sky-800">/cancel</code>{' '}
                      — Joriy yuborishni bekor qilish
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-500">
                      Bir xabarda 4 qatorlik tezkor yuborish
                    </p>
                    <pre className="mt-2 p-3.5 rounded-xl bg-sky-50/70 border border-sky-100 font-mono text-xs text-slate-800 leading-relaxed">
{`Guruh nomi
Ism Familiya
Sayt nomi
https://sayt-havolasi.uz`}
                    </pre>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Add / Edit Modal */}
      <AdminProjectModal
        open={modalOpen}
        editingProject={editingProject}
        existingGroups={stats.groups.map((g) => g.group_name)}
        submitting={modalSubmitting}
        errorMessage={modalError}
        onClose={() => {
          setModalOpen(false);
          setEditingProject(null);
        }}
        onSubmit={handleSaveProject}
      />

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]"
          onClick={() => setConfirmDelete(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-sky-100 shadow-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="delete-confirm-title"
              className="font-display text-lg font-bold text-slate-900"
            >
              O‘chirishni tasdiqlang
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {confirmDelete.mode === 'single' && confirmDelete.project
                ? `«${confirmDelete.project.site_name}» (${confirmDelete.project.student_name}) loyihasini bazadan butunlay o‘chirmoqchimisiz?`
                : `Tanlangan ${confirmDelete.count ?? 0} ta loyihani bazadan butunlay o‘chirmoqchimisiz?`}
            </p>
            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-sky-50 rounded-xl min-h-[44px]"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void executeDelete()}
                className="px-4 py-2.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-xl min-h-[44px]"
              >
                {deleting ? 'O‘chirilmoqda...' : 'Ha, o‘chirish'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
