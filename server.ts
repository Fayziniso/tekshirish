import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import path from 'node:path';
import type { ProjectSort, ProjectSource, ProjectStatus } from './src/types.ts';
import {
  bulkDeleteProjects,
  claimAdminPasswordHash,
  createProject,
  deleteProject,
  getAdminSetting,
  getPortalStats,
  listProjects,
  removeDemoSeedProjectsOnce,
  updateProject,
} from './server/db.ts';
import { telegramBot } from './server/telegramBot.ts';

removeDemoSeedProjectsOnce();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '256kb' }));

// In-memory admin sessions (Bearer token kept only in client JS memory)
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const activeSessions = new Map<string, { expiresAt: number }>();

// Simple rate limiter for auth endpoints
const authRateMap = new Map<string, { count: number; resetAt: number }>();

function checkAuthRateLimit(req: Request, res: Response): boolean {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = authRateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    authRateMap.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  entry.count += 1;
  if (entry.count > 12) {
    res.status(429).json({
      error: "Juda ko'p urinish. Iltimos, 15 daqiqadan so'ng qayta urinib ko'ring.",
    });
    return false;
  }
  return true;
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function verifyEnvPasscode(candidate: string, expected: string): boolean {
  const candidateDigest = crypto.createHash('sha256').update(candidate).digest();
  const expectedDigest = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(candidateDigest, expectedDigest);
}

function createSessionToken(): string {
  const token = crypto.randomBytes(32).toString('hex');
  activeSessions.set(token, { expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function isTokenValid(token: string | null): boolean {
  if (!token) return false;
  const session = activeSessions.get(token);
  if (!session) return false;
  if (Date.now() > session.expiresAt) {
    activeSessions.delete(token);
    return false;
  }
  return true;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!isTokenValid(token)) {
    res.status(401).json({ error: 'Admin ruxsati talab qilinadi.' });
    return;
  }
  next();
}

function parseSort(value: unknown): ProjectSort {
  if (
    value === 'newest' ||
    value === 'oldest' ||
    value === 'student_asc' ||
    value === 'site_asc' ||
    value === 'group_asc'
  ) {
    return value;
  }
  return 'newest';
}

function csvSafeCell(value: string): string {
  const trimmed = value.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

// ---------- Health ----------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// ---------- Public Showcase API ----------
app.get('/api/projects', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const group = typeof req.query.group === 'string' ? req.query.group : 'all';
  const sort = parseSort(req.query.sort);

  const projects = listProjects({
    q,
    group,
    sort,
    includeHidden: false,
  });
  const stats = getPortalStats(false);
  const botStatus = telegramBot.getStatus();

  res.json({
    projects,
    stats,
    botUsername: botStatus.botUsername,
    botConnected: botStatus.connected,
  });
});

// ---------- Admin Auth API ----------
app.get('/api/auth/status', (req, res) => {
  const envPass = getEnvAdminPasscode();
  const savedHash = getAdminSetting('admin_password_hash');
  const needsSetup = envPass.length === 0 && !savedHash;
  const authenticated = isTokenValid(extractBearerToken(req));

  res.json({
    authenticated,
    needsSetup,
    usingEnvPasscode: envPass.length > 0,
  });
});

app.post('/api/auth/setup', (req, res) => {
  if (!checkAuthRateLimit(req, res)) return;

  const envPass = getEnvAdminPasscode();
  if (envPass.length > 0) {
    res.status(409).json({
      error: "Admin paroli server sozlamalari (ADMIN_PASSCODE) orqali belgilangan.",
    });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (password.length < 6 || password.length > 100) {
    res.status(400).json({
      error: "Parol uzunligi 6 dan 100 tagacha belgidan iborat bo'lishi kerak.",
    });
    return;
  }

  const hashed = hashPassword(password);
  const claimed = claimAdminPasswordHash(hashed);
  if (!claimed) {
    res.status(409).json({
      error: "Admin paroli allaqachon o'rnatilgan. Kirish oynasidan foydalaning.",
    });
    return;
  }

  const token = createSessionToken();
  res.status(201).json({ token });
});

app.post('/api/auth/login', (req, res) => {
  if (!checkAuthRateLimit(req, res)) return;

  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (!password) {
    res.status(400).json({ error: 'Parolni kiriting.' });
    return;
  }

  const envPass = getEnvAdminPasscode();
  if (envPass.length > 0) {
    if (!verifyEnvPasscode(password, envPass)) {
      res.status(401).json({ error: "Parol noto'g'ri." });
      return;
    }
    const token = createSessionToken();
    res.json({ token });
    return;
  }

  const savedHash = getAdminSetting('admin_password_hash');
  if (!savedHash) {
    res.status(409).json({
      error: "Avval admin parolini o'rnating.",
      needsSetup: true,
    });
    return;
  }

  if (!verifyPasswordHash(password, savedHash)) {
    res.status(401).json({ error: "Parol noto'g'ri." });
    return;
  }

  const token = createSessionToken();
  res.json({ token });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) {
    activeSessions.delete(token);
  }
  res.json({ ok: true });
});

// ---------- Protected Admin API ----------
app.get('/api/admin/projects', requireAdmin, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const group = typeof req.query.group === 'string' ? req.query.group : 'all';
  const sort = parseSort(req.query.sort);
  const statusParam =
    req.query.status === 'published' || req.query.status === 'hidden'
      ? (req.query.status as ProjectStatus)
      : 'all';
  const sourceParam =
    req.query.source === 'telegram' || req.query.source === 'admin' || req.query.source === 'web'
      ? (req.query.source as ProjectSource)
      : 'all';

  const projects = listProjects({
    q,
    group,
    status: statusParam,
    source: sourceParam,
    sort,
    includeHidden: true,
  });
  const stats = getPortalStats(true);

  res.json({ projects, stats });
});

app.post('/api/admin/projects', requireAdmin, (req, res) => {
  const body = req.body ?? {};
  const result = createProject({
    group_name: typeof body.group_name === 'string' ? body.group_name : '',
    student_name: typeof body.student_name === 'string' ? body.student_name : '',
    site_name: typeof body.site_name === 'string' ? body.site_name : '',
    site_url: typeof body.site_url === 'string' ? body.site_url : '',
    description: typeof body.description === 'string' ? body.description : '',
    source: 'admin',
    status: body.status === 'hidden' ? 'hidden' : 'published',
    featured: Boolean(body.featured),
  });

  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  res.status(201).json({ project: result.project });
});

app.patch('/api/admin/projects/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Noto'g'ri loyiha ID." });
    return;
  }

  const body = req.body ?? {};
  const result = updateProject(id, {
    group_name: typeof body.group_name === 'string' ? body.group_name : undefined,
    student_name: typeof body.student_name === 'string' ? body.student_name : undefined,
    site_name: typeof body.site_name === 'string' ? body.site_name : undefined,
    site_url: typeof body.site_url === 'string' ? body.site_url : undefined,
    description: typeof body.description === 'string' ? body.description : undefined,
    status:
      body.status === 'published' || body.status === 'hidden'
        ? (body.status as ProjectStatus)
        : undefined,
    featured: typeof body.featured === 'boolean' ? body.featured : undefined,
  });

  if (!result.ok) {
    res.status(result.statusCode ?? 400).json({ error: result.error });
    return;
  }

  res.json({ project: result.project });
});

app.delete('/api/admin/projects/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Noto'g'ri loyiha ID." });
    return;
  }

  const deleted = deleteProject(id);
  if (!deleted) {
    res.status(404).json({ error: 'Loyiha topilmadi.' });
    return;
  }

  res.json({ ok: true });
});

app.post('/api/admin/projects/bulk-delete', requireAdmin, (req, res) => {
  const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const ids = rawIds.map((v: unknown) => Number(v)).filter((n: number) => Number.isInteger(n) && n > 0);
  if (ids.length === 0) {
    res.status(400).json({ error: 'O‘chirish uchun loyihalar tanlanmagan.' });
    return;
  }

  const deletedCount = bulkDeleteProjects(ids);
  res.json({ ok: true, deletedCount });
});

app.get('/api/admin/export', requireAdmin, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const group = typeof req.query.group === 'string' ? req.query.group : 'all';
  const sort = parseSort(req.query.sort);
  const statusParam =
    req.query.status === 'published' || req.query.status === 'hidden'
      ? (req.query.status as ProjectStatus)
      : 'all';

  const rows = listProjects({
    q,
    group,
    status: statusParam,
    sort,
    includeHidden: true,
  });

  const headers = [
    'ID',
    'Guruh',
    "O'quvchi (Ism Familiya)",
    'Sayt nomi',
    'Sayt havolasi',
    'Tavsif',
    'Manba',
    'Telegram',
    'Holat',
    'Saralangan',
    'Sana',
  ];

  const csvLines = [
    headers.map(csvSafeCell).join(','),
    ...rows.map((row) =>
      [
        String(row.id),
        row.group_name,
        row.student_name,
        row.site_name,
        row.site_url,
        row.description,
        row.source === 'telegram' ? 'Telegram bot' : 'Admin',
        row.telegram_username ? `@${row.telegram_username}` : '',
        row.status === 'published' ? 'Faol' : 'Yashirin',
        row.featured ? 'Ha' : "Yo'q",
        row.created_at,
      ]
        .map(csvSafeCell)
        .join(','),
    ),
  ];

  const csvBody = '\uFEFF' + csvLines.join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="meta-it-school-loyihalar.csv"');
  res.send(csvBody);
});

app.get('/api/admin/bot-status', requireAdmin, (_req, res) => {
  res.json({ bot: telegramBot.getStatus() });
});

app.post('/api/admin/bot-reconnect', requireAdmin, async (_req, res) => {
  const bot = await telegramBot.reconnect();
  res.json({ bot });
});

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meta IT School server running on http://0.0.0.0:${PORT}`);
    void telegramBot.start();
  });
}

void startServer();
