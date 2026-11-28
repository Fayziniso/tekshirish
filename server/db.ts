import Database from 'better-sqlite3';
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

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'meta_it_school.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_name TEXT NOT NULL,
    student_name TEXT NOT NULL,
    site_name TEXT NOT NULL,
    site_url TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'telegram',
    telegram_username TEXT NOT NULL DEFAULT '',
    telegram_chat_id TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'published',
    featured INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_projects_group ON projects(group_name);
  CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
  CREATE INDEX IF NOT EXISTS idx_projects_created ON projects(created_at DESC);

  CREATE TABLE IF NOT EXISTS bot_sessions (
    chat_id TEXT PRIMARY KEY,
    step TEXT NOT NULL DEFAULT 'idle',
    draft_group TEXT NOT NULL DEFAULT '',
    draft_student TEXT NOT NULL DEFAULT '',
    draft_site_name TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

interface ProjectRow {
  id: number;
  group_name: string;
  student_name: string;
  site_name: string;
  site_url: string;
  description: string;
  source: string;
  telegram_username: string;
  telegram_chat_id: string;
  status: string;
  featured: number;
  created_at: string;
  updated_at: string;
}

export interface BotSessionRow {
  chat_id: string;
  step: 'idle' | 'group' | 'student' | 'site_name' | 'site_url';
  draft_group: string;
  draft_student: string;
  draft_site_name: string;
  updated_at: string;
}

function mapProjectRow(row: ProjectRow): StudentProject {
  return {
    id: row.id,
    group_name: row.group_name,
    student_name: row.student_name,
    site_name: row.site_name,
    site_url: row.site_url,
    description: row.description,
    source: (row.source === 'admin' || row.source === 'web' ? row.source : 'telegram') as ProjectSource,
    telegram_username: row.telegram_username,
    telegram_chat_id: row.telegram_chat_id,
    status: (row.status === 'hidden' ? 'hidden' : 'published') as ProjectStatus,
    featured: row.featured === 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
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
      error: "Havola noto'g'ri formatda. Masalan: https://mening-saytim.vercel.app",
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

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

const SORT_CLAUSES: Record<ProjectSort, string> = {
  newest: 'featured DESC, datetime(created_at) DESC, id DESC',
  oldest: 'datetime(created_at) ASC, id ASC',
  student_asc: 'LOWER(student_name) ASC, id DESC',
  site_asc: 'LOWER(site_name) ASC, id DESC',
  group_asc: 'LOWER(group_name) ASC, LOWER(student_name) ASC',
};

export interface ListProjectsParams {
  q?: string;
  group?: string;
  status?: 'all' | ProjectStatus;
  source?: 'all' | ProjectSource;
  sort?: ProjectSort;
  includeHidden?: boolean;
}

export function listProjects(params: ListProjectsParams): StudentProject[] {
  const conditions: string[] = [];
  const bindings: Record<string, string> = {};

  if (!params.includeHidden) {
    conditions.push(`status = 'published'`);
  } else if (params.status && params.status !== 'all') {
    conditions.push(`status = @status`);
    bindings.status = params.status;
  }

  const groupFilter = sanitizeText(params.group ?? '', 60);
  if (groupFilter && groupFilter !== 'all') {
    conditions.push(`LOWER(group_name) = LOWER(@group_name)`);
    bindings.group_name = groupFilter;
  }

  if (params.source && params.source !== 'all') {
    conditions.push(`source = @source`);
    bindings.source = params.source;
  }

  const query = sanitizeText(params.q ?? '', 120);
  if (query) {
    const escaped = `%${escapeLikePattern(query.toLowerCase())}%`;
    conditions.push(
      `(LOWER(student_name) LIKE @q ESCAPE '\\' OR LOWER(group_name) LIKE @q ESCAPE '\\' OR LOWER(site_name) LIKE @q ESCAPE '\\' OR LOWER(site_url) LIKE @q ESCAPE '\\' OR LOWER(description) LIKE @q ESCAPE '\\' OR LOWER(telegram_username) LIKE @q ESCAPE '\\')`,
    );
    bindings.q = escaped;
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const sortKey: ProjectSort =
    params.sort && Object.prototype.hasOwnProperty.call(SORT_CLAUSES, params.sort)
      ? params.sort
      : 'newest';
  const orderBy = SORT_CLAUSES[sortKey];

  const stmt = db.prepare(`SELECT * FROM projects ${whereClause} ORDER BY ${orderBy}`);
  const rows = stmt.all(bindings) as ProjectRow[];
  return rows.map(mapProjectRow);
}

export const OFFICIAL_GROUPS = [
  'Backend n21',
  'Backend n22',
  'Backend n23',
  'Frontend n104',
  'Frontend n116',
] as const;

export function getPortalStats(includeHidden: boolean): PortalStats {
  const scopeWhere = includeHidden ? '' : `WHERE status = 'published'`;

  const counts = db
    .prepare(
      `
      SELECT
        COUNT(*) AS totalProjects,
        SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS publishedProjects,
        SUM(CASE WHEN status = 'hidden' THEN 1 ELSE 0 END) AS hiddenProjects,
        COUNT(DISTINCT LOWER(student_name)) AS totalStudents,
        SUM(CASE WHEN source = 'telegram' THEN 1 ELSE 0 END) AS telegramSubmissions
      FROM projects
      ${scopeWhere}
    `,
    )
    .get() as {
    totalProjects: number;
    publishedProjects: number | null;
    hiddenProjects: number | null;
    totalStudents: number;
    telegramSubmissions: number | null;
  };

  const dbGroups = db
    .prepare(
      `
      SELECT group_name, COUNT(*) AS count
      FROM projects
      ${scopeWhere}
      GROUP BY group_name
      ORDER BY LOWER(group_name) ASC
    `,
    )
    .all() as GroupSummary[];

  const countByLower = new Map<string, { label: string; count: number }>();
  for (const row of dbGroups) {
    const key = row.group_name.toLowerCase();
    const existing = countByLower.get(key);
    if (existing) {
      existing.count += row.count;
    } else {
      countByLower.set(key, { label: row.group_name, count: row.count });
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
    totalProjects: counts.totalProjects ?? 0,
    publishedProjects: counts.publishedProjects ?? 0,
    hiddenProjects: counts.hiddenProjects ?? 0,
    totalGroups: groups.length,
    totalStudents: counts.totalStudents ?? 0,
    telegramSubmissions: counts.telegramSubmissions ?? 0,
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

export function createProject(
  input: CreateProjectInput,
): { ok: true; project: StudentProject } | { ok: false; error: string } {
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

  const now = new Date().toISOString();
  const source: ProjectSource =
    input.source === 'admin' || input.source === 'web' ? input.source : 'telegram';
  const status: ProjectStatus = input.status === 'hidden' ? 'hidden' : 'published';
  const featured = input.featured ? 1 : 0;

  const stmt = db.prepare(`
    INSERT INTO projects (
      group_name, student_name, site_name, site_url, description,
      source, telegram_username, telegram_chat_id, status, featured,
      created_at, updated_at
    ) VALUES (
      @group_name, @student_name, @site_name, @site_url, @description,
      @source, @telegram_username, @telegram_chat_id, @status, @featured,
      @created_at, @updated_at
    )
  `);

  const info = stmt.run({
    group_name,
    student_name,
    site_name,
    site_url: urlResult.url,
    description,
    source,
    telegram_username,
    telegram_chat_id,
    status,
    featured,
    created_at: now,
    updated_at: now,
  });

  const created = db
    .prepare('SELECT * FROM projects WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as ProjectRow;

  return { ok: true, project: mapProjectRow(created) };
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

export function updateProject(
  id: number,
  input: UpdateProjectInput,
): { ok: true; project: StudentProject } | { ok: false; error: string; statusCode?: number } {
  const existing = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as
    | ProjectRow
    | undefined;
  if (!existing) {
    return { ok: false, error: 'Loyiha topilmadi.', statusCode: 404 };
  }

  const group_name =
    input.group_name !== undefined ? sanitizeText(input.group_name, 60) : existing.group_name;
  const student_name =
    input.student_name !== undefined ? sanitizeText(input.student_name, 100) : existing.student_name;
  const site_name =
    input.site_name !== undefined ? sanitizeText(input.site_name, 120) : existing.site_name;
  const description =
    input.description !== undefined ? sanitizeText(input.description, 400) : existing.description;

  if (group_name.length < 2) {
    return { ok: false, error: 'Guruh nomi kamida 2 ta belgidan iborat bo‘lishi kerak.' };
  }
  if (student_name.length < 3) {
    return { ok: false, error: 'Ism va familiya kamida 3 ta belgidan iborat bo‘lishi kerak.' };
  }
  if (site_name.length < 2) {
    return { ok: false, error: 'Sayt nomi kamida 2 ta belgidan iborat bo‘lishi kerak.' };
  }

  let site_url = existing.site_url;
  if (input.site_url !== undefined) {
    const validated = normalizeAndValidateUrl(input.site_url);
    if (!validated.ok) {
      return { ok: false, error: validated.error };
    }
    site_url = validated.url;
  }

  const status: ProjectStatus =
    input.status !== undefined
      ? input.status === 'hidden'
        ? 'hidden'
        : 'published'
      : existing.status === 'hidden'
        ? 'hidden'
        : 'published';

  const featured =
    input.featured !== undefined ? (input.featured ? 1 : 0) : existing.featured;

  const updated_at = new Date().toISOString();

  db.prepare(
    `
    UPDATE projects
    SET group_name = @group_name,
        student_name = @student_name,
        site_name = @site_name,
        site_url = @site_url,
        description = @description,
        status = @status,
        featured = @featured,
        updated_at = @updated_at
    WHERE id = @id
  `,
  ).run({
    id,
    group_name,
    student_name,
    site_name,
    site_url,
    description,
    status,
    featured,
    updated_at,
  });

  const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as ProjectRow;
  return { ok: true, project: mapProjectRow(updated) };
}

export function deleteProject(id: number): boolean {
  const result = db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  return result.changes > 0;
}

export function bulkDeleteProjects(ids: number[]): number {
  const validIds = ids.filter((id) => Number.isInteger(id) && id > 0).slice(0, 200);
  if (validIds.length === 0) return 0;
  const placeholders = validIds.map(() => '?').join(',');
  const result = db.prepare(`DELETE FROM projects WHERE id IN (${placeholders})`).run(...validIds);
  return result.changes;
}

export function listProjectsByChatId(chatId: string): StudentProject[] {
  const rows = db
    .prepare('SELECT * FROM projects WHERE telegram_chat_id = ? ORDER BY datetime(created_at) DESC LIMIT 10')
    .all(chatId) as ProjectRow[];
  return rows.map(mapProjectRow);
}

export function getDistinctGroups(): string[] {
  const rows = db
    .prepare('SELECT DISTINCT group_name FROM projects ORDER BY LOWER(group_name) ASC LIMIT 12')
    .all() as { group_name: string }[];

  const result: string[] = [...OFFICIAL_GROUPS];
  const seen = new Set(result.map((g) => g.toLowerCase()));
  for (const row of rows) {
    const key = row.group_name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(row.group_name);
    }
  }
  return result;
}

export function getBotSession(chatId: string): BotSessionRow | null {
  const row = db.prepare('SELECT * FROM bot_sessions WHERE chat_id = ?').get(chatId) as
    | BotSessionRow
    | undefined;
  return row ?? null;
}

export function upsertBotSession(
  chatId: string,
  session: Omit<BotSessionRow, 'chat_id' | 'updated_at'>,
): void {
  const now = new Date().toISOString();
  db.prepare(
    `
    INSERT INTO bot_sessions (chat_id, step, draft_group, draft_student, draft_site_name, updated_at)
    VALUES (@chat_id, @step, @draft_group, @draft_student, @draft_site_name, @updated_at)
    ON CONFLICT(chat_id) DO UPDATE SET
      step = excluded.step,
      draft_group = excluded.draft_group,
      draft_student = excluded.draft_student,
      draft_site_name = excluded.draft_site_name,
      updated_at = excluded.updated_at
  `,
  ).run({
    chat_id: chatId,
    step: session.step,
    draft_group: session.draft_group,
    draft_student: session.draft_student,
    draft_site_name: session.draft_site_name,
    updated_at: now,
  });
}

export function clearBotSession(chatId: string): void {
  db.prepare('DELETE FROM bot_sessions WHERE chat_id = ?').run(chatId);
}

export function getAdminSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM admin_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

export function claimAdminPasswordHash(hashValue: string): boolean {
  const result = db
    .prepare(`INSERT OR IGNORE INTO admin_settings (key, value) VALUES ('admin_password_hash', ?)`)
    .run(hashValue);
  return result.changes > 0;
}

const LEGACY_DEMO_URLS = [
  'https://kitoblar-olami.vercel.app',
  'https://edutrack-meta.netlify.app',
  'https://samarkand-guide.vercel.app',
  'https://aura-interior.netlify.app',
  'https://finpilot-uz.vercel.app',
  'https://freshbrew-menu.vercel.app',
  'https://codequiz-arena.netlify.app',
  'https://medcare-portal.vercel.app',
];

export function removeDemoSeedProjectsOnce(): void {
  if (getAdminSetting('demo_seed_cleaned') === 'true') return;

  const placeholders = LEGACY_DEMO_URLS.map(() => '?').join(',');
  const cleanup = db.transaction(() => {
    db.prepare(`DELETE FROM projects WHERE site_url IN (${placeholders})`).run(...LEGACY_DEMO_URLS);
    db.prepare(
      `INSERT OR REPLACE INTO admin_settings (key, value) VALUES ('demo_seed_cleaned', 'true')`,
    ).run();
  });
  cleanup();
}
