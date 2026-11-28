import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  GroupSummary,
  PortalStats,
  ProjectSort,
  ProjectSource,
  ProjectStatus,
  StudentProject,
} from '../src/types.ts';

export const OFFICIAL_GROUPS = [
  'Backend n21',
  'Backend n22',
  'Backend n23',
  'Frontend n104',
  'Frontend n116',
] as const;

export interface BotSessionRecord {
  chat_id: string;
  step: 'idle' | 'group' | 'student' | 'site_name' | 'site_url';
  draft_group: string;
  draft_student: string;
  draft_site_name: string;
  updated_at: string;
}

interface StoreState {
  nextId: number;
  projects: StudentProject[];
  botSessions: Record<string, BotSessionRecord>;
  adminSettings: Record<string, string>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.resolve(DATA_DIR, 'meta_it_school.json');
const BLOB_STORE_NAME = 'meta-it-school';
const BLOB_KEY = 'portal_state_v1';

function createEmptyState(): StoreState {
  return {
    nextId: 1,
    projects: [],
    botSessions: {},
    adminSettings: {},
  };
}

function isNetlifyRuntime(): boolean {
  return Boolean(process.env.NETLIFY === 'true' || process.env.NETLIFY_BLOBS_CONTEXT);
}

let writeQueue: Promise<unknown> = Promise.resolve();

function serialize<T>(task: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(task, task);
  writeQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function loadStateRaw(): Promise<StoreState> {
  if (isNetlifyRuntime()) {
    const { getStore } = await import('@netlify/blobs');
    const store = getStore(BLOB_STORE_NAME);
    const data = (await store.get(BLOB_KEY, { type: 'json' })) as Partial<StoreState> | null;
    if (!data || typeof data !== 'object') {
      return createEmptyState();
    }
    return normalizeState(data);
  }

  try {
    if (!fs.existsSync(DATA_FILE)) {
      return createEmptyState();
    }
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreState>;
    return normalizeState(parsed);
  } catch {
    return createEmptyState();
  }
}

async function saveStateRaw(state: StoreState): Promise<void> {
  if (isNetlifyRuntime()) {
    const { getStore } = await import('@netlify/blobs');
    const store = getStore(BLOB_STORE_NAME);
    await store.setJSON(BLOB_KEY, state);
    return;
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DATA_FILE);
}

function normalizeState(raw: Partial<StoreState>): StoreState {
  const projects: StudentProject[] = Array.isArray(raw.projects)
    ? raw.projects.map((p) => ({
        id: Number(p.id) || 0,
        group_name: String(p.group_name ?? ''),
        student_name: String(p.student_name ?? ''),
        site_name: String(p.site_name ?? ''),
        site_url: String(p.site_url ?? ''),
        description: String(p.description ?? ''),
        source: (p.source === 'admin' || p.source === 'web' ? p.source : 'telegram') as ProjectSource,
        telegram_username: String(p.telegram_username ?? ''),
        telegram_chat_id: String(p.telegram_chat_id ?? ''),
        status: (p.status === 'hidden' ? 'hidden' : 'published') as ProjectStatus,
        featured: Boolean(p.featured),
        created_at: String(p.created_at ?? new Date().toISOString()),
        updated_at: String(p.updated_at ?? new Date().toISOString()),
      }))
    : [];

  const maxId = projects.reduce((acc, item) => Math.max(acc, item.id), 0);
  const nextId = typeof raw.nextId === 'number' && raw.nextId > maxId ? raw.nextId : maxId + 1;

  return {
    nextId,
    projects,
    botSessions:
      raw.botSessions && typeof raw.botSessions === 'object' ? { ...raw.botSessions } : {},
    adminSettings:
      raw.adminSettings && typeof raw.adminSettings === 'object' ? { ...raw.adminSettings } : {},
  };
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === '0.0.0.0' ||
    lower === '::1'
  ) {
    return true;
  }
  if (/^127\./.test(lower)) return true;
  if (/^10\./.test(lower)) return true;
  if (/^192\.168\./.test(lower)) return true;
  if (/^169\.254\./.test(lower)) return true;
  const match172 = /^172\.(\d{1,3})\./.exec(lower);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function normalizeAndValidateUrl(
  rawInput: string,
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'Sayt havolasi kiritilishi shart.' };
  }
  if (trimmed.length > 500) {
    return { ok: false, error: 'Havola uzunligi 500 belgidan oshmasligi kerak.' };
  }
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    return { ok: false, error: 'Faqat http:// yoki https:// havolalar qabul qilinadi.' };
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      error: "Havola noto'g'ri formatda. Masalan: https://mening-saytim.netlify.app",
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Faqat http:// yoki https:// havolalar ruxsat etiladi.' };
  }
  if (!parsed.hostname || !parsed.hostname.includes('.') || isPrivateOrBlockedHost(parsed.hostname)) {
    return {
      ok: false,
      error: "Haqiqiy tashqi domen manzilini kiriting (masalan: loyiha.netlify.app yoki loyiha.uz).",
    };
  }

  return { ok: true, url: parsed.toString() };
}

export function sanitizeText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export interface ListProjectsParams {
  q?: string;
  group?: string;
  status?: 'all' | ProjectStatus;
  source?: 'all' | ProjectSource;
  sort?: ProjectSort;
  includeHidden?: boolean;
}

function sortProjects(items: StudentProject[], sort: ProjectSort): StudentProject[] {
  const copy = [...items];
  switch (sort) {
    case 'oldest':
      copy.sort(
        (a, b) =>
          Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id,
      );
      break;
    case 'student_asc':
      copy.sort(
        (a, b) =>
          a.student_name.toLowerCase().localeCompare(b.student_name.toLowerCase()) || b.id - a.id,
      );
      break;
    case 'site_asc':
      copy.sort(
        (a, b) =>
          a.site_name.toLowerCase().localeCompare(b.site_name.toLowerCase()) || b.id - a.id,
      );
      break;
    case 'group_asc':
      copy.sort(
        (a, b) =>
          a.group_name.toLowerCase().localeCompare(b.group_name.toLowerCase()) ||
          a.student_name.toLowerCase().localeCompare(b.student_name.toLowerCase()),
      );
      break;
    case 'newest':
    default:
      copy.sort(
        (a, b) =>
          Number(b.featured) - Number(a.featured) ||
          Date.parse(b.created_at) - Date.parse(a.created_at) ||
          b.id - a.id,
      );
      break;
  }
  return copy;
}

export async function listProjects(params: ListProjectsParams): Promise<StudentProject[]> {
  const state = await loadStateRaw();
  const groupFilter = sanitizeText(params.group ?? '', 60).toLowerCase();
  const query = sanitizeText(params.q ?? '', 120).toLowerCase();

  const filtered = state.projects.filter((item) => {
    if (!params.includeHidden) {
      if (item.status !== 'published') return false;
    } else if (params.status && params.status !== 'all') {
      if (item.status !== params.status) return false;
    }

    if (groupFilter && groupFilter !== 'all') {
      if (item.group_name.toLowerCase() !== groupFilter) return false;
    }

    if (params.source && params.source !== 'all') {
      if (item.source !== params.source) return false;
    }

    if (query) {
      const haystack = [
        item.student_name,
        item.group_name,
        item.site_name,
        item.site_url,
        item.description,
        item.telegram_username,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });

  return sortProjects(filtered, params.sort ?? 'newest');
}

export async function getPortalStats(includeHidden: boolean): Promise<PortalStats> {
  const state = await loadStateRaw();
  const scoped = includeHidden
    ? state.projects
    : state.projects.filter((p) => p.status === 'published');

  let publishedProjects = 0;
  let hiddenProjects = 0;
  let telegramSubmissions = 0;
  const studentSet = new Set<string>();
  const countByLower = new Map<string, { label: string; count: number }>();

  for (const item of scoped) {
    if (item.status === 'published') publishedProjects += 1;
    else hiddenProjects += 1;
    if (item.source === 'telegram') telegramSubmissions += 1;
    studentSet.add(item.student_name.toLowerCase());

    const key = item.group_name.toLowerCase();
    const existing = countByLower.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      countByLower.set(key, { label: item.group_name, count: 1 });
    }
  }

  const groups: GroupSummary[] = [];
  const seenLower = new Set<string>();

  for (const official of OFFICIAL_GROUPS) {
    const key = official.toLowerCase();
    seenLower.add(key);
    groups.push({
      group_name: official,
      count: countByLower.get(key)?.count ?? 0,
    });
  }

  for (const [key, entry] of countByLower.entries()) {
    if (!seenLower.has(key)) {
      groups.push({ group_name: entry.label, count: entry.count });
    }
  }

  return {
    totalProjects: scoped.length,
    publishedProjects,
    hiddenProjects,
    totalGroups: groups.length,
    totalStudents: studentSet.size,
    telegramSubmissions,
    groups,
  };
}

export interface CreateProjectInput {
  group_name: string;
  student_name: string;
  site_name: string;
  site_url: string;
  description?: string;
  source?: ProjectSource;
  telegram_username?: string;
  telegram_chat_id?: string;
  status?: ProjectStatus;
  featured?: boolean;
}

export async function createProject(
  input: CreateProjectInput,
): Promise<{ ok: true; project: StudentProject } | { ok: false; error: string }> {
  const group_name = sanitizeText(input.group_name, 60);
  const student_name = sanitizeText(input.student_name, 100);
  const site_name = sanitizeText(input.site_name, 120);
  const description = sanitizeText(input.description ?? '', 400);
  const telegram_username = sanitizeText(input.telegram_username ?? '', 64).replace(/^@+/, '');
  const telegram_chat_id = sanitizeText(input.telegram_chat_id ?? '', 64);

  if (group_name.length < 2) {
    return { ok: false, error: 'Guruh nomi kamida 2 ta belgidan iborat bo‘lishi kerak.' };
  }
  if (student_name.length < 3) {
    return { ok: false, error: 'Ism va familiya kamida 3 ta belgidan iborat bo‘lishi kerak.' };
  }
  if (site_name.length < 2) {
    return { ok: false, error: 'Sayt nomi kamida 2 ta belgidan iborat bo‘lishi kerak.' };
  }

  const urlResult = normalizeAndValidateUrl(input.site_url);
  if (!urlResult.ok) {
    return { ok: false, error: urlResult.error };
  }

  return serialize(async () => {
    const state = await loadStateRaw();
    const now = new Date().toISOString();
    const project: StudentProject = {
      id: state.nextId++,
      group_name,
      student_name,
      site_name,
      site_url: urlResult.url,
      description,
      source: input.source === 'admin' || input.source === 'web' ? input.source : 'telegram',
      telegram_username,
      telegram_chat_id,
      status: input.status === 'hidden' ? 'hidden' : 'published',
      featured: Boolean(input.featured),
      created_at: now,
      updated_at: now,
    };

    state.projects.push(project);
    await saveStateRaw(state);
    return { ok: true as const, project };
  });
}

export interface UpdateProjectInput {
  group_name?: string;
  student_name?: string;
  site_name?: string;
  site_url?: string;
  description?: string;
  status?: ProjectStatus;
  featured?: boolean;
}

export async function updateProject(
  id: number,
  input: UpdateProjectInput,
): Promise<{ ok: true; project: StudentProject } | { ok: false; error: string; statusCode?: number }> {
  return serialize(async () => {
    const state = await loadStateRaw();
    const index = state.projects.findIndex((p) => p.id === id);
    if (index === -1) {
      return { ok: false as const, error: 'Loyiha topilmadi.', statusCode: 404 };
    }

    const existing = state.projects[index];
    const group_name =
      input.group_name !== undefined ? sanitizeText(input.group_name, 60) : existing.group_name;
    const student_name =
      input.student_name !== undefined
        ? sanitizeText(input.student_name, 100)
        : existing.student_name;
    const site_name =
      input.site_name !== undefined ? sanitizeText(input.site_name, 120) : existing.site_name;
    const description =
      input.description !== undefined ? sanitizeText(input.description, 400) : existing.description;

    if (group_name.length < 2) {
      return { ok: false as const, error: 'Guruh nomi kamida 2 ta belgidan iborat bo‘lishi kerak.' };
    }
    if (student_name.length < 3) {
      return { ok: false as const, error: 'Ism va familiya kamida 3 ta belgidan iborat bo‘lishi kerak.' };
    }
    if (site_name.length < 2) {
      return { ok: false as const, error: 'Sayt nomi kamida 2 ta belgidan iborat bo‘lishi kerak.' };
    }

    let site_url = existing.site_url;
    if (input.site_url !== undefined) {
      const validated = normalizeAndValidateUrl(input.site_url);
      if (!validated.ok) {
        return { ok: false as const, error: validated.error };
      }
      site_url = validated.url;
    }

    const updated: StudentProject = {
      ...existing,
      group_name,
      student_name,
      site_name,
      site_url,
      description,
      status:
        input.status !== undefined
          ? input.status === 'hidden'
            ? 'hidden'
            : 'published'
          : existing.status,
      featured: input.featured !== undefined ? Boolean(input.featured) : existing.featured,
      updated_at: new Date().toISOString(),
    };

    state.projects[index] = updated;
    await saveStateRaw(state);
    return { ok: true as const, project: updated };
  });
}

export async function deleteProject(id: number): Promise<boolean> {
  return serialize(async () => {
    const state = await loadStateRaw();
    const before = state.projects.length;
    state.projects = state.projects.filter((p) => p.id !== id);
    if (state.projects.length === before) return false;
    await saveStateRaw(state);
    return true;
  });
}

export async function bulkDeleteProjects(ids: number[]): Promise<number> {
  const validSet = new Set(ids.filter((id) => Number.isInteger(id) && id > 0).slice(0, 200));
  if (validSet.size === 0) return 0;

  return serialize(async () => {
    const state = await loadStateRaw();
    const before = state.projects.length;
    state.projects = state.projects.filter((p) => !validSet.has(p.id));
    const removed = before - state.projects.length;
    if (removed > 0) {
      await saveStateRaw(state);
    }
    return removed;
  });
}

export async function listProjectsByChatId(chatId: string): Promise<StudentProject[]> {
  const state = await loadStateRaw();
  return state.projects
    .filter((p) => p.telegram_chat_id === chatId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 10);
}

export async function getDistinctGroups(): Promise<string[]> {
  const state = await loadStateRaw();
  const result: string[] = [...OFFICIAL_GROUPS];
  const seen = new Set(result.map((g) => g.toLowerCase()));
  for (const item of state.projects) {
    const key = item.group_name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(item.group_name);
    }
  }
  return result;
}

export async function getBotSession(chatId: string): Promise<BotSessionRecord | null> {
  const state = await loadStateRaw();
  return state.botSessions[chatId] ?? null;
}

export async function upsertBotSession(
  chatId: string,
  session: Omit<BotSessionRecord, 'chat_id' | 'updated_at'>,
): Promise<void> {
  await serialize(async () => {
    const state = await loadStateRaw();
    state.botSessions[chatId] = {
      chat_id: chatId,
      step: session.step,
      draft_group: session.draft_group,
      draft_student: session.draft_student,
      draft_site_name: session.draft_site_name,
      updated_at: new Date().toISOString(),
    };
    await saveStateRaw(state);
  });
}

export async function clearBotSession(chatId: string): Promise<void> {
  await serialize(async () => {
    const state = await loadStateRaw();
    if (state.botSessions[chatId]) {
      delete state.botSessions[chatId];
      await saveStateRaw(state);
    }
  });
}

export async function getAdminSetting(key: string): Promise<string | null> {
  const state = await loadStateRaw();
  return state.adminSettings[key] ?? null;
}

export async function setAdminSetting(key: string, value: string): Promise<void> {
  await serialize(async () => {
    const state = await loadStateRaw();
    state.adminSettings[key] = value;
    await saveStateRaw(state);
  });
}

export async function claimAdminPasswordHash(hashValue: string): Promise<boolean> {
  return serialize(async () => {
    const state = await loadStateRaw();
    if (state.adminSettings.admin_password_hash) {
      return false;
    }
    state.adminSettings.admin_password_hash = hashValue;
    await saveStateRaw(state);
    return true;
  });
}

export async function getOrCreateSessionSecret(): Promise<string> {
  const envSecret = (process.env.SESSION_SECRET ?? '').trim();
  if (envSecret.length >= 16) {
    return envSecret;
  }

  return serialize(async () => {
    const state = await loadStateRaw();
    if (state.adminSettings.session_secret) {
      return state.adminSettings.session_secret;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    state.adminSettings.session_secret = generated;
    await saveStateRaw(state);
    return generated;
  });
}
