import {
  ArrowDownUp,
  ArrowUpRight,
  ExternalLink,
  LayoutGrid,
  RefreshCw,
  Search,
  Send,
  Table2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  PortalStats,
  ProjectSort,
  PublicProjectsResponse,
  StudentProject,
} from '../types';
import {
  extractHostname,
  formatUzDate,
  getSafeExternalUrl,
  HERO_IMAGE_URL,
} from '../lib/utils';
import { ProjectDetailModal } from './ProjectDetailModal';
import { ProjectVisual } from './ProjectVisual';

interface ShowcaseViewProps {
  onOpenAdmin: () => void;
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

export function ShowcaseView({ onOpenAdmin }: ShowcaseViewProps) {
  const [projects, setProjects] = useState<StudentProject[]>([]);
  const [stats, setStats] = useState<PortalStats>(EMPTY_STATS);
  const [botUsername, setBotUsername] = useState<string | null>(null);
  const [botConnected, setBotConnected] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedGroup, setSelectedGroup] = useState('all');
  const [sortBy, setSortBy] = useState<ProjectSort>('newest');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [selectedProject, setSelectedProject] = useState<{
    project: StudentProject;
    imageIndex?: number;
  } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchProjects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (debouncedQuery) params.set('q', debouncedQuery);
      if (selectedGroup !== 'all') params.set('group', selectedGroup);
      params.set('sort', sortBy);

      const response = await fetch(`/api/projects?${params.toString()}`);
      if (!response.ok) {
        throw new Error("Ma'lumotlarni yuklab bo'lmadi.");
      }
      const data = (await response.json()) as PublicProjectsResponse;
      setProjects(data.projects);
      setStats(data.stats);
      setBotUsername(data.botUsername);
      setBotConnected(data.botConnected);
    } catch {
      setError("Loyihalarni yuklashda xatolik yuz berdi. Qayta urinib ko'ring.");
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, selectedGroup, sortBy]);

  useEffect(() => {
    void fetchProjects();
  }, [fetchProjects]);

  const hasActiveFilters = searchQuery.trim().length > 0 || selectedGroup !== 'all';

  const handleResetFilters = () => {
    setSearchQuery('');
    setDebouncedQuery('');
    setSelectedGroup('all');
    setSortBy('newest');
  };

  const handleSelectGroupAndScroll = (groupName: string) => {
    setSelectedGroup(groupName);
    const el = document.getElementById('loyihalar');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const telegramBotUrl = botUsername ? `https://t.me/${botUsername}` : null;

  return (
    <main className="min-h-screen">
      {/* Split-Screen Hero Section */}
      <section
        id="bosh-sahifa"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-10 sm:pt-12 sm:pb-14"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left Hero Column */}
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-medium text-sky-700 tracking-tight">
              Meta IT School · O‘quvchilar loyihalari portali
            </p>
            <h1
              className="mt-3 font-display text-3xl sm:text-5xl font-extrabold text-slate-900 tracking-tight leading-[1.12] max-w-xl"
              style={{ textWrap: 'balance' }}
            >
              O‘quvchilarimiz yaratgan zamonaviy veb-saytlar jamlanmasi
            </h1>
            <p className="mt-4 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              Meta IT School o‘quvchilarining barcha amaliy saytlari bir joyda. Guruh, ism-familiya
              yoki sayt nomi bo‘yicha tezkor qidiring va natijalarni real vaqtda ko‘rib boring.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-4">
              <a
                href="#loyihalar"
                className="inline-flex items-center justify-center px-6 py-3 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2"
              >
                Loyihalarni ko‘rish
              </a>
              <a
                href="#bot-yoriqnoma"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-3 text-sm font-semibold text-sky-800 hover:text-sky-950 transition-colors whitespace-nowrap shrink-0 min-h-[44px] underline-offset-4 hover:underline"
              >
                <span>Bot orqali yuborish</span>
                <ArrowUpRight className="w-4 h-4" />
              </a>
            </div>
          </div>

          {/* Right Hero Visual Container matching height */}
          <div className="lg:col-span-6">
            <div className="h-full min-h-[260px] sm:min-h-[340px] rounded-2xl overflow-hidden border border-sky-100 bg-sky-50">
              {!heroImgFailed ? (
                <img
                  src={HERO_IMAGE_URL}
                  alt="Meta IT School o‘quvchilari zamonaviy veb-loyihalar ustida ishlamoqda"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full lg:h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-sky-100 via-sky-50 to-white">
                  <p className="font-display text-2xl font-bold text-sky-900">Meta IT School</p>
                  <p className="mt-2 text-sm text-sky-700">
                    Zamonaviy dasturlash va veb-dizayn loyihalari
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column KPI Strip below Hero */}
        <div className="mt-10 bg-white border border-sky-100 rounded-2xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-sky-100">
          <div className="p-5 sm:p-6">
            <p className="text-xs font-medium text-slate-500">Nashr qilingan saytlar</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
              {stats.publishedProjects}
            </p>
          </div>
          <div className="p-5 sm:p-6">
            <p className="text-xs font-medium text-slate-500">Faol guruhlar</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
              {stats.totalGroups}
            </p>
          </div>
          <div className="p-5 sm:p-6">
            <p className="text-xs font-medium text-slate-500">Muallif o‘quvchilar</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
              {stats.totalStudents}
            </p>
          </div>
          <div className="p-5 sm:p-6">
            <p className="text-xs font-medium text-slate-500">Telegram bot orqali</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-sky-700 tabular-nums">
              {stats.telegramSubmissions}
            </p>
          </div>
        </div>
      </section>

      {/* Main Searchable Showcase Section */}
      <section
        id="loyihalar"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 border-t border-sky-100"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              O‘quvchilar loyihalari
            </h2>
            <p className="mt-1.5 text-sm sm:text-base text-slate-600">
              Ism-familiya, guruh, sayt nomi yoki havola bo‘yicha darhol toping.
            </p>
          </div>

          {/* Interactive View Switcher */}
          <div
            role="group"
            aria-label="Ko‘rinish uslubi"
            className="inline-flex items-center gap-1 p-1 bg-sky-50 border border-sky-100 rounded-xl self-start md:self-auto"
          >
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                viewMode === 'grid'
                  ? 'bg-white text-sky-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Kartalar</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                viewMode === 'table'
                  ? 'bg-white text-sky-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Jadval</span>
            </button>
          </div>
        </div>

        {/* Search & Sort Controls */}
        <div className="mt-6 bg-white border border-sky-100 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="O‘quvchi ismi, guruh, sayt nomi yoki havola bo‘yicha qidirish..."
                aria-label="Loyihalarni qidirish"
                className="w-full h-11 pl-10 pr-10 text-sm bg-sky-50/40 border border-sky-200/80 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Qidiruvni tozalash"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-sky-50"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="relative flex-1 sm:flex-none">
                <ArrowDownUp
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as ProjectSort)}
                  aria-label="Saralash"
                  className="w-full sm:w-auto h-11 pl-9 pr-8 text-sm bg-white border border-sky-200/80 rounded-xl text-slate-800 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                >
                  <option value="newest">Eng yangilari</option>
                  <option value="oldest">Eng eskilari</option>
                  <option value="student_asc">O‘quvchi (A–Z)</option>
                  <option value="site_asc">Sayt nomi (A–Z)</option>
                  <option value="group_asc">Guruh (A–Z)</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => void fetchProjects()}
                aria-label="Ro‘yxatni yangilash"
                title="Yangilash"
                className="inline-flex items-center justify-center w-11 h-11 rounded-xl border border-sky-200/80 bg-white text-slate-600 hover:text-sky-700 hover:bg-sky-50 transition-colors shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Interactive Group Filter Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
            <button
              type="button"
              onClick={() => setSelectedGroup('all')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                selectedGroup === 'all'
                  ? 'bg-sky-600 text-white'
                  : 'bg-sky-50/70 text-slate-700 hover:bg-sky-100/80'
              }`}
            >
              Barchasi ({stats.publishedProjects})
            </button>
            {stats.groups.map((grp) => (
              <button
                key={grp.group_name}
                type="button"
                onClick={() => setSelectedGroup(grp.group_name)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[36px] tabular-nums ${
                  selectedGroup.toLowerCase() === grp.group_name.toLowerCase()
                    ? 'bg-sky-600 text-white'
                    : 'bg-sky-50/70 text-slate-700 hover:bg-sky-100/80'
                }`}
              >
                {grp.group_name} ({grp.count})
              </button>
            ))}
          </div>
        </div>

        {/* Result Count Line */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
          <p className="tabular-nums">
            {loading
              ? 'Loyihalar yuklanmoqda...'
              : `${projects.length} ta loyiha ko‘rsatilmoqda`}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs font-semibold text-sky-700 hover:text-sky-900 underline underline-offset-4"
            >
              Filtrlarni tozalash
            </button>
          )}
        </div>

        {/* Error State */}
        {error && (
          <div className="mt-6 bg-white border border-red-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm text-red-700 font-medium">{error}</p>
            <button
              type="button"
              onClick={() => void fetchProjects()}
              className="px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg self-start sm:self-auto"
            >
              Qayta urinish
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && !error && (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-white border border-sky-100 rounded-2xl overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-sky-100/60" />
                <div className="p-5 space-y-3">
                  <div className="h-3.5 w-2/3 bg-sky-100 rounded" />
                  <div className="h-5 w-4/5 bg-slate-200 rounded" />
                  <div className="h-4 w-full bg-slate-100 rounded" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && projects.length === 0 && (
          <div className="mt-6 bg-white border border-sky-100 rounded-2xl p-10 text-center">
            <h3 className="font-display text-lg font-bold text-slate-900">
              {hasActiveFilters ? 'Mos loyihalar topilmadi' : 'Hozircha o‘quvchilar saytlari yuklanmagan'}
            </h3>
            <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto">
              {hasActiveFilters
                ? "Qidiruv so‘rovi yoki tanlangan guruh bo‘yicha natija topilmadi. Filtrlarni tozalab qayta ko‘ring."
                : "O‘quvchilar Telegram bot orqali o‘z guruhlari va sayt havolalarini yuborishlari bilan ular avtomatik ravishda shu yerda paydo bo‘ladi."}
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-5 px-5 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition-colors"
              >
                Barcha loyihalarni ko‘rish
              </button>
            ) : (
              <a
                href="#bot-yoriqnoma"
                className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition-colors"
              >
                <Send className="w-4 h-4" />
                <span>Telegram bot orqali yuborish</span>
              </a>
            )}
          </div>
        )}

        {/* Grid View */}
        {!loading && !error && projects.length > 0 && viewMode === 'grid' && (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {projects.map((project, idx) => {
              const safeUrl = getSafeExternalUrl(project.site_url);
              const domain = extractHostname(project.site_url);
              const showPhotoIndex =
                !hasActiveFilters && sortBy === 'newest' && idx < 3 ? idx : undefined;

              return (
                <article
                  key={project.id}
                  className="group bg-white border border-sky-100 hover:border-sky-300 rounded-2xl overflow-hidden flex flex-col transition-colors duration-150"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedProject({ project, imageIndex: showPhotoIndex })
                    }
                    className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500"
                  >
                    <ProjectVisual project={project} imageIndex={showPhotoIndex} />
                  </button>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <span className="font-semibold text-sky-700">{project.group_name}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[170px]">{project.student_name}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatUzDate(project.created_at)}</span>
                      </div>

                      <h3 className="mt-2 font-display text-lg font-bold text-slate-900 leading-snug">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedProject({ project, imageIndex: showPhotoIndex })
                          }
                          className="text-left hover:text-sky-700 transition-colors focus-visible:outline-none focus-visible:underline"
                        >
                          {project.site_name}
                        </button>
                      </h3>

                      {project.description && (
                        <p className="mt-1.5 text-sm text-slate-600 line-clamp-2 leading-relaxed">
                          {project.description}
                        </p>
                      )}
                    </div>

                    <div className="pt-3.5 border-t border-sky-50 flex items-center justify-between gap-3">
                      <span
                        className="text-xs font-mono text-slate-500 truncate"
                        title={project.site_url}
                      >
                        {domain}
                      </span>

                      <div className="flex items-center gap-3 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedProject({ project, imageIndex: showPhotoIndex })
                          }
                          className="text-xs font-semibold text-slate-600 hover:text-sky-700 transition-colors whitespace-nowrap"
                        >
                          Batafsil
                        </button>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-900 transition-colors whitespace-nowrap"
                          >
                            <span>Ochish</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Public Table View */}
        {!loading && !error && projects.length > 0 && viewMode === 'table' && (
          <div className="mt-6 bg-white border border-sky-100 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr className="border-b border-sky-100 bg-sky-50/50 text-xs font-semibold text-slate-600">
                    <th className="py-3.5 px-4">O‘quvchi</th>
                    <th className="py-3.5 px-4">Guruh</th>
                    <th className="py-3.5 px-4">Sayt nomi</th>
                    <th className="py-3.5 px-4">Havola</th>
                    <th className="py-3.5 px-4 text-right">Sana</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-50 text-sm">
                  {projects.map((project) => {
                    const safeUrl = getSafeExternalUrl(project.site_url);
                    return (
                      <tr
                        key={project.id}
                        className="hover:bg-sky-50/40 transition-colors"
                      >
                        <td className="py-3.5 px-4 font-medium text-slate-900">
                          {project.student_name}
                        </td>
                        <td className="py-3.5 px-4 text-sky-800 font-medium whitespace-nowrap">
                          {project.group_name}
                        </td>
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() => setSelectedProject({ project })}
                            className="font-semibold text-slate-900 hover:text-sky-700 text-left"
                          >
                            {project.site_name}
                          </button>
                        </td>
                        <td className="py-3.5 px-4">
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 font-mono text-xs text-sky-700 hover:text-sky-900 hover:underline max-w-[240px] truncate"
                            >
                              <span className="truncate">{extractHostname(project.site_url)}</span>
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            </a>
                          ) : (
                            <span className="text-xs text-slate-400">Havola mavjud emas</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                          {formatUzDate(project.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Groups Directory Section */}
      <section
        id="guruhlar"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-sky-100"
      >
        <div className="max-w-2xl">
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Guruhlar bo‘yicha natijalar
          </h2>
          <p className="mt-1.5 text-sm sm:text-base text-slate-600">
            Istalgan guruhni tanlab, shu guruh o‘quvchilari yaratgan barcha saytlarni bir zumda
            ko‘ring.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.groups.map((grp) => (
            <button
              key={grp.group_name}
              type="button"
              onClick={() => handleSelectGroupAndScroll(grp.group_name)}
              className="group text-left bg-white border border-sky-100 hover:border-sky-400 rounded-2xl p-5 transition-colors flex items-center justify-between gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            >
              <div>
                <p className="font-display text-base font-bold text-slate-900 group-hover:text-sky-700 transition-colors">
                  {grp.group_name}
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {grp.count} ta loyiha
                </p>
              </div>
              <ArrowUpRight className="w-5 h-5 text-sky-600 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </button>
          ))}
        </div>
      </section>

      {/* Telegram Bot Submission Guide */}
      <section
        id="bot-yoriqnoma"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 border-t border-sky-100"
      >
        <div className="bg-white border border-sky-100 rounded-2xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-6 space-y-4">
            <p className="text-sm font-medium text-sky-700">Avtomatik Telegram qabul</p>
            <h2
              className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Tayyor saytingizni Telegram botga yuboring
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              O‘quvchilar o‘z loyihalarini Telegram bot orqali bosqichma-bosqich yoki 4 qatorlik
              tezkor xabar ko‘rinishida yuborishadi. Yuborilgan ma’lumotlar avtomatik tekshirilib,
              Meta IT School umumiy bazasiga va admin panelga tushadi.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              {telegramBotUrl && botConnected ? (
                <a
                  href={telegramBotUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  <Send className="w-4 h-4" />
                  <span>@{botUsername} botini ochish</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                >
                  <Send className="w-4 h-4" />
                  <span>Admin panelda botni tekshirish</span>
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 space-y-6">
            <ol className="space-y-4">
              <li className="flex items-start gap-4">
                <span className="font-mono text-xs font-semibold text-sky-700 pt-0.5 tabular-nums">
                  01.
                </span>
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Guruhingiz nomini tanlang
                  </h3>
                  <p className="mt-0.5 text-sm text-slate-600">
                    Backend n21, Backend n22, Backend n23, Frontend n104 yoki Frontend n116
                    guruhlaridan birini tanlang.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-4">
                <span className="font-mono text-xs font-semibold text-sky-700 pt-0.5 tabular-nums">
                  02.
                </span>
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Ism va familiyangizni kiriting
                  </h3>
                  <p className="mt-0.5 text-sm text-slate-600">
                    Sayt muallifi sifatida to‘liq ism-familiyangiz ko‘rsatiladi.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-4">
                <span className="font-mono text-xs font-semibold text-sky-700 pt-0.5 tabular-nums">
                  03.
                </span>
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Sayt nomi va havolasini yuboring
                  </h3>
                  <p className="mt-0.5 text-sm text-slate-600">
                    Loyiha sarlavhasi va ishlayotgan silka (https://...) kiritiladi.
                  </p>
                </div>
              </li>
            </ol>

            <div className="pt-5 border-t border-sky-100">
              <p className="text-xs font-semibold text-slate-500">
                Tezkor 4 qatorlik xabar namunasi
              </p>
              <pre className="mt-2 p-4 rounded-xl bg-sky-50/70 border border-sky-100 text-xs font-mono text-slate-800 leading-relaxed overflow-x-auto">
{`Frontend n104
Azizbek Karimov
Kitoblar Olami
https://sayt-havolasi.vercel.app`}
              </pre>
            </div>
          </div>
        </div>
      </section>

      <ProjectDetailModal
        project={selectedProject?.project ?? null}
        imageIndex={selectedProject?.imageIndex}
        onClose={() => setSelectedProject(null)}
      />
    </main>
  );
}
