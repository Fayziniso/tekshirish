import crypto from 'node:crypto';
import type { ProjectSort, ProjectSource, ProjectStatus } from '../src/types.ts';
import {
  bulkDeleteProjects,
  claimAdminPasswordHash,
  createProject,
  deleteProject,
  getAdminSetting,
  getOrCreateSessionSecret,
  getPortalStats,
  listProjects,
  updateProject,
} from './store.ts';
import {
  getServerlessBotStatus,
  processTelegramMessage,
  registerTelegramWebhook,
  telegramBot,
  verifyWebhookSecretHeader,
} from './telegramBot.ts';
import type { TelegramUpdate } from './telegramBot.ts';

export interface ApiRuntimeContext {
  isNetlify: boolean;
  siteUrl: string;
  clientIp: string;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const revokedTokenHashes = new Set<string>();
const authRateMap = new Map<string, { count: number; resetAt: number }>();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function checkAuthRateLimit(ip: string): Response | null {
  const now = Date.now();
  const entry = authRateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    authRateMap.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return null;
  }
  entry.count += 1;
  if (entry.count > 12) {
    return jsonResponse(
      { error: "Juda ko'p urinish. Iltimos, 15 daqiqadan so'ng qayta urinib ko'ring." },
      429,
    );
  }
  return null;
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

function tokenHash(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function createSignedSessionToken(): Promise<string> {
  const secret = await getOrCreateSessionSecret();
  const payload = Buffer.from(
    JSON.stringify({
      exp: Date.now() + SESSION_TTL_MS,
      nonce: crypto.randomBytes(12).toString('hex'),
    }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

async function isBearerValid(token: string | null): Promise<boolean> {
  if (!token) return false;
  if (revokedTokenHashes.has(tokenHash(token))) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const secret = await getOrCreateSessionSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      exp?: number;
    };
    return typeof parsed.exp === 'number' && Date.now() < parsed.exp;
  } catch {
    return false;
  }
}

function parseSort(value: string | null): ProjectSort {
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

async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const text = await req.text();
    if (!text) return {};
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function normalizeApiPath(pathname: string): string {
  if (pathname.startsWith('/.netlify/functions/api')) {
    const stripped = pathname.slice('/.netlify/functions/api'.length);
    return `/api${stripped.startsWith('/') ? stripped : stripped ? `/${stripped}` : ''}`;
  }
  return pathname;
}

export async function handleApiRequest(
  req: Request,
  ctx: ApiRuntimeContext,
): Promise<Response> {
  const url = new URL(req.url);
  const routePath = normalizeApiPath(url.pathname);
  const method = req.method.toUpperCase();

  // ---------- Health ----------
  if (method === 'GET' && routePath === '/api/health') {
    return jsonResponse({ ok: true, runtime: ctx.isNetlify ? 'netlify' : 'node' });
  }

  // ---------- Telegram Webhook (Serverless Netlify / Webhook mode) ----------
  if (method === 'POST' && routePath === '/api/telegram/webhook') {
    const secretHeader = req.headers.get('x-telegram-bot-api-secret-token');
    if (!verifyWebhookSecretHeader(secretHeader)) {
      return jsonResponse({ error: 'Forbidden' }, 403);
    }

    const update = (await readJsonBody(req)) as unknown as TelegramUpdate;
    if (update?.message) {
      await processTelegramMessage(update.message, ctx.siteUrl);
    }
    return jsonResponse({ ok: true });
  }

  // ---------- Public Showcase API ----------
  if (method === 'GET' && routePath === '/api/projects') {
    const q = url.searchParams.get('q') ?? '';
    const group = url.searchParams.get('group') ?? 'all';
    const sort = parseSort(url.searchParams.get('sort'));

    const [projects, stats, botStatus] = await Promise.all([
      listProjects({ q, group, sort, includeHidden: false }),
      getPortalStats(false),
      ctx.isNetlify
        ? getServerlessBotStatus(ctx.siteUrl)
        : Promise.resolve(telegramBot.getStatus()),
    ]);

    return jsonResponse({
      projects,
      stats,
      botUsername: botStatus.botUsername,
      botConnected: botStatus.connected,
    });
  }

  // ---------- Admin Auth API ----------
  if (method === 'GET' && routePath === '/api/auth/status') {
    const envPass = getEnvAdminPasscode();
    const savedHash = await getAdminSetting('admin_password_hash');
    const needsSetup = envPass.length === 0 && !savedHash;
    const authenticated = await isBearerValid(extractBearerToken(req));

    return jsonResponse({
      authenticated,
      needsSetup,
      usingEnvPasscode: envPass.length > 0,
    });
  }

  if (method === 'POST' && routePath === '/api/auth/setup') {
    const limited = checkAuthRateLimit(ctx.clientIp);
    if (limited) return limited;

    const envPass = getEnvAdminPasscode();
    if (envPass.length > 0) {
      return jsonResponse(
        { error: "Admin paroli server sozlamalari (ADMIN_PASSCODE) orqali belgilangan." },
        409,
      );
    }

    const body = await readJsonBody(req);
    const password = typeof body.password === 'string' ? body.password.trim() : '';
    if (password.length < 6 || password.length > 100) {
      return jsonResponse(
        { error: "Parol uzunligi 6 dan 100 tagacha belgidan iborat bo'lishi kerak." },
        400,
      );
    }

    const hashed = hashPassword(password);
    const claimed = await claimAdminPasswordHash(hashed);
    if (!claimed) {
      return jsonResponse(
        { error: "Admin paroli allaqachon o'rnatilgan. Kirish oynasidan foydalaning." },
        409,
      );
    }

    const token = await createSignedSessionToken();
    return jsonResponse({ token }, 201);
  }

  if (method === 'POST' && routePath === '/api/auth/login') {
    const limited = checkAuthRateLimit(ctx.clientIp);
    if (limited) return limited;

    const body = await readJsonBody(req);
    const password = typeof body.password === 'string' ? body.password.trim() : '';
    if (!password) {
      return jsonResponse({ error: 'Parolni kiriting.' }, 400);
    }

    const envPass = getEnvAdminPasscode();
    if (envPass.length > 0) {
      if (!verifyEnvPasscode(password, envPass)) {
        return jsonResponse({ error: "Parol noto'g'ri." }, 401);
      }
      const token = await createSignedSessionToken();
      return jsonResponse({ token });
    }

    const savedHash = await getAdminSetting('admin_password_hash');
    if (!savedHash) {
      return jsonResponse({ error: "Avval admin parolini o'rnating.", needsSetup: true }, 409);
    }

    if (!verifyPasswordHash(password, savedHash)) {
      return jsonResponse({ error: "Parol noto'g'ri." }, 401);
    }

    const token = await createSignedSessionToken();
    return jsonResponse({ token });
  }

  if (method === 'POST' && routePath === '/api/auth/logout') {
    const token = extractBearerToken(req);
    if (token) {
      revokedTokenHashes.add(tokenHash(token));
    }
    return jsonResponse({ ok: true });
  }

  // ---------- Protected Admin API ----------
  if (routePath.startsWith('/api/admin/')) {
    const authenticated = await isBearerValid(extractBearerToken(req));
    if (!authenticated) {
      return jsonResponse({ error: 'Admin ruxsati talab qilinadi.' }, 401);
    }

    if (method === 'GET' && routePath === '/api/admin/projects') {
      const q = url.searchParams.get('q') ?? '';
      const group = url.searchParams.get('group') ?? 'all';
      const sort = parseSort(url.searchParams.get('sort'));
      const statusRaw = url.searchParams.get('status');
      const statusParam: 'all' | ProjectStatus =
        statusRaw === 'published' || statusRaw === 'hidden' ? statusRaw : 'all';
      const sourceRaw = url.searchParams.get('source');
      const sourceParam: 'all' | ProjectSource =
        sourceRaw === 'telegram' || sourceRaw === 'admin' || sourceRaw === 'web'
          ? sourceRaw
          : 'all';

      const [projects, stats] = await Promise.all([
        listProjects({
          q,
          group,
          status: statusParam,
          source: sourceParam,
          sort,
          includeHidden: true,
        }),
        getPortalStats(true),
      ]);

      return jsonResponse({ projects, stats });
    }

    if (method === 'POST' && routePath === '/api/admin/projects') {
      const body = await readJsonBody(req);
      const result = await createProject({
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
        return jsonResponse({ error: result.error }, 400);
      }
      return jsonResponse({ project: result.project }, 201);
    }

    if (method === 'POST' && routePath === '/api/admin/projects/bulk-delete') {
      const body = await readJsonBody(req);
      const rawIds = Array.isArray(body.ids) ? body.ids : [];
      const ids = rawIds
        .map((v: unknown) => Number(v))
        .filter((n: number) => Number.isInteger(n) && n > 0);
      if (ids.length === 0) {
        return jsonResponse({ error: 'O‘chirish uchun loyihalar tanlanmagan.' }, 400);
      }

      const deletedCount = await bulkDeleteProjects(ids);
      return jsonResponse({ ok: true, deletedCount });
    }

    const projectIdMatch = /^\/api\/admin\/projects\/(\d+)$/.exec(routePath);
    if (projectIdMatch) {
      const id = Number(projectIdMatch[1]);
      if (!Number.isInteger(id) || id <= 0) {
        return jsonResponse({ error: "Noto'g'ri loyiha ID." }, 400);
      }

      if (method === 'PATCH') {
        const body = await readJsonBody(req);
        const result = await updateProject(id, {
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
          return jsonResponse({ error: result.error }, result.statusCode ?? 400);
        }
        return jsonResponse({ project: result.project });
      }

      if (method === 'DELETE') {
        const deleted = await deleteProject(id);
        if (!deleted) {
          return jsonResponse({ error: 'Loyiha topilmadi.' }, 404);
        }
        return jsonResponse({ ok: true });
      }
    }

    if (method === 'GET' && routePath === '/api/admin/export') {
      const q = url.searchParams.get('q') ?? '';
      const group = url.searchParams.get('group') ?? 'all';
      const sort = parseSort(url.searchParams.get('sort'));
      const statusRaw = url.searchParams.get('status');
      const statusParam: 'all' | ProjectStatus =
        statusRaw === 'published' || statusRaw === 'hidden' ? statusRaw : 'all';

      const rows = await listProjects({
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
      return new Response(csvBody, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="meta-it-school-loyihalar.csv"',
        },
      });
    }

    if (method === 'GET' && routePath === '/api/admin/bot-status') {
      const bot = ctx.isNetlify
        ? await getServerlessBotStatus(ctx.siteUrl)
        : telegramBot.getStatus();
      return jsonResponse({ bot });
    }

    if (method === 'POST' && routePath === '/api/admin/bot-reconnect') {
      const bot = ctx.isNetlify
        ? await registerTelegramWebhook(ctx.siteUrl)
        : await telegramBot.reconnect();
      return jsonResponse({ bot });
    }
  }

  return jsonResponse({ error: 'Topilmadi' }, 404);
}
