import crypto from 'node:crypto';
import type { BotStatusInfo } from '../src/types.ts';
import {
  clearBotSession,
  createProject,
  getBotSession,
  getDistinctGroups,
  listProjectsByChatId,
  normalizeAndValidateUrl,
  sanitizeText,
  upsertBotSession,
} from './store.ts';

interface TelegramUser {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
}

export interface TelegramMessage {
  message_id: number;
  chat: { id: number; type: string };
  from?: TelegramUser;
  text?: string;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
}

interface TelegramApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

const MAIN_KEYBOARD = {
  keyboard: [
    [{ text: '📤 Yangi loyiha yuborish' }],
    [{ text: '📋 Mening loyihalarim' }, { text: 'ℹ️ Yo‘riqnoma' }],
  ],
  resize_keyboard: true,
};

const CANCEL_KEYBOARD = {
  keyboard: [[{ text: '❌ Bekor qilish' }]],
  resize_keyboard: true,
};

const BOT_COMMANDS = [
  { command: 'start', description: 'Botni boshlash' },
  { command: 'submit', description: 'Yangi sayt loyihasini yuborish' },
  { command: 'my', description: 'Men yuborgan loyihalar' },
  { command: 'cancel', description: 'Joriy jarayonni bekor qilish' },
  { command: 'help', description: 'Yuborish yo‘riqnomasi' },
];

export function getTelegramBotToken(): string {
  return (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
}

export function getWebhookSecretToken(): string | null {
  const token = getTelegramBotToken();
  if (!token) return null;
  return crypto
    .createHmac('sha256', token)
    .update('meta-it-school-telegram-webhook-v1')
    .digest('hex')
    .slice(0, 64);
}

export function verifyWebhookSecretHeader(headerValue: string | null): boolean {
  const expected = getWebhookSecretToken();
  if (!expected || !headerValue) return false;
  const a = Buffer.from(headerValue);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function callTelegramApi<T>(
  method: string,
  payload?: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<TelegramApiResponse<T>> {
  const token = getTelegramBotToken();
  if (!token) {
    return { ok: false, description: 'Bot tokeni sozlanmagan' };
  }

  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined,
    signal,
  });

  return (await response.json()) as TelegramApiResponse<T>;
}

async function sendTelegramMessage(
  chatId: number | string,
  text: string,
  replyMarkup?: Record<string, unknown>,
): Promise<void> {
  try {
    await callTelegramApi('sendMessage', {
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  } catch {
    // Ignore transient network delivery failures
  }
}

async function buildGroupKeyboard(): Promise<Record<string, unknown>> {
  const groups = (await getDistinctGroups()).slice(0, 8);
  const rows: Array<Array<{ text: string }>> = [];
  for (let i = 0; i < groups.length; i += 2) {
    rows.push(groups.slice(i, i + 2).map((g) => ({ text: g })));
  }
  rows.push([{ text: '❌ Bekor qilish' }]);
  return { keyboard: rows, resize_keyboard: true };
}

function formatSuccessMessage(
  project: {
    group_name: string;
    student_name: string;
    site_name: string;
    site_url: string;
  },
  publicSiteUrl?: string,
): string {
  const siteLink = (publicSiteUrl || process.env.URL || process.env.APP_URL || '').trim();
  const lines = [
    "Loyihangiz muvaffaqiyatli qabul qilindi va Meta IT School bazasiga saqlandi!",
    "",
    `Guruh: ${project.group_name}`,
    `O'quvchi: ${project.student_name}`,
    `Sayt nomi: ${project.site_name}`,
    `Havola: ${project.site_url}`,
  ];
  if (siteLink && /^https?:\/\//i.test(siteLink)) {
    lines.push('', `Barcha loyihalar: ${siteLink}`);
  }
  return lines.join('\n');
}

const chatRateWindow = new Map<string, { count: number; resetAt: number }>();

function isChatRateLimited(chatId: string): boolean {
  const now = Date.now();
  const entry = chatRateWindow.get(chatId);
  if (!entry || now > entry.resetAt) {
    chatRateWindow.set(chatId, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 25;
}

export async function processTelegramMessage(
  message: TelegramMessage,
  publicSiteUrl?: string,
): Promise<{ savedProject: boolean }> {
  const chatId = String(message.chat.id);
  const rawText = (message.text ?? '').trim();
  if (!rawText) return { savedProject: false };

  if (isChatRateLimited(chatId)) {
    await sendTelegramMessage(
      chatId,
      "Juda ko'p xabar yuborildi. Iltimos, 1 daqiqa kutib qayta urinib ko'ring.",
    );
    return { savedProject: false };
  }

  const username = message.from?.username ?? '';
  const defaultStudentName = [message.from?.first_name, message.from?.last_name]
    .filter(Boolean)
    .join(' ')
    .trim();

  if (rawText === '/cancel' || rawText === '❌ Bekor qilish') {
    await clearBotSession(chatId);
    await sendTelegramMessage(chatId, "Jarayon bekor qilindi. Bosh menyudasiz.", MAIN_KEYBOARD);
    return { savedProject: false };
  }

  if (rawText === '/start') {
    await clearBotSession(chatId);
    await sendTelegramMessage(
      chatId,
      [
        "Assalomu alaykum! Meta IT School o'quvchilar loyihalari botiga xush kelibsiz.",
        "",
        "Tayyorlagan veb-saytingizni umumiy bazaga yuborish uchun «📤 Yangi loyiha yuborish» tugmasini bosing.",
        "",
        "Tezkor yuborish (4 qator bilan):",
        "Frontend n104",
        "Ism Familiya",
        "Sayt nomi",
        "https://saytingiz-havolasi.netlify.app",
      ].join('\n'),
      MAIN_KEYBOARD,
    );
    return { savedProject: false };
  }

  if (rawText === '/help' || rawText === 'ℹ️ Yo‘riqnoma') {
    await sendTelegramMessage(
      chatId,
      [
        "Meta IT School — Loyiha yuborish yo‘riqnomasi:",
        "",
        "1. «📤 Yangi loyiha yuborish» tugmasini bosing.",
        "2. Guruhingiz nomini tanlang (Backend n21, Backend n22, Backend n23, Frontend n104, Frontend n116).",
        "3. Ism va familiyangizni kiriting.",
        "4. Saytingiz nomini yozing.",
        "5. Saytingiz havolasini (https://...) yuboring.",
        "",
        "Ma'lumotlaringiz avtomatik ravishda Meta IT School umumiy saytida va admin panelda ko'rinadi.",
      ].join('\n'),
      MAIN_KEYBOARD,
    );
    return { savedProject: false };
  }

  if (rawText === '/my' || rawText === '📋 Mening loyihalarim') {
    const items = await listProjectsByChatId(chatId);
    if (items.length === 0) {
      await sendTelegramMessage(
        chatId,
        "Siz hali loyiha yubormagansiz. «📤 Yangi loyiha yuborish» tugmasini bosib birinchi saytingizni qo'shing.",
        MAIN_KEYBOARD,
      );
      return { savedProject: false };
    }

    const lines = items.map(
      (item, idx) => `${idx + 1}. ${item.site_name} (${item.group_name})\n   ${item.site_url}`,
    );
    await sendTelegramMessage(
      chatId,
      `Siz yuborgan loyihalar (${items.length} ta):\n\n${lines.join('\n\n')}`,
      MAIN_KEYBOARD,
    );
    return { savedProject: false };
  }

  if (rawText === '/submit' || rawText === '📤 Yangi loyiha yuborish') {
    await upsertBotSession(chatId, {
      step: 'group',
      draft_group: '',
      draft_student: '',
      draft_site_name: '',
    });
    await sendTelegramMessage(
      chatId,
      "1/4 — Guruhingiz nomini tugmalardan tanlang yoki yozib yuboring (masalan: Frontend n104):",
      await buildGroupKeyboard(),
    );
    return { savedProject: false };
  }

  const session = await getBotSession(chatId);

  if (!session || session.step === 'idle') {
    const lines = rawText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length >= 4) {
      const [groupLine, studentLine, siteNameLine, urlLine] = lines;
      const created = await createProject({
        group_name: groupLine,
        student_name: studentLine,
        site_name: siteNameLine,
        site_url: urlLine,
        source: 'telegram',
        telegram_username: username,
        telegram_chat_id: chatId,
        status: 'published',
      });

      if (created.ok) {
        await sendTelegramMessage(
          chatId,
          formatSuccessMessage(created.project, publicSiteUrl),
          MAIN_KEYBOARD,
        );
        return { savedProject: true };
      }

      await sendTelegramMessage(
        chatId,
        `Ma'lumot saqlanmadi: ${created.error}\n\nQayta yuboring yoki «📤 Yangi loyiha yuborish» tugmasidan foydalaning.`,
        MAIN_KEYBOARD,
      );
      return { savedProject: false };
    }

    await sendTelegramMessage(
      chatId,
      "Loyiha yuborish uchun «📤 Yangi loyiha yuborish» tugmasini bosing yoki 4 qatorda (Guruh, Ism Familiya, Sayt nomi, Havola) yuboring.",
      MAIN_KEYBOARD,
    );
    return { savedProject: false };
  }

  if (session.step === 'group') {
    const groupName = sanitizeText(rawText, 60);
    if (groupName.length < 2) {
      await sendTelegramMessage(
        chatId,
        "Guruh nomi kamida 2 ta belgidan iborat bo'lishi kerak. Qaytadan tanlang:",
        await buildGroupKeyboard(),
      );
      return { savedProject: false };
    }
    await upsertBotSession(chatId, {
      step: 'student',
      draft_group: groupName,
      draft_student: '',
      draft_site_name: '',
    });
    const nameHint = defaultStudentName ? `\n(Masalan: ${defaultStudentName})` : '';
    await sendTelegramMessage(
      chatId,
      `2/4 — Ism va familiyangizni kiriting:${nameHint}`,
      CANCEL_KEYBOARD,
    );
    return { savedProject: false };
  }

  if (session.step === 'student') {
    const studentName = sanitizeText(rawText, 100);
    if (studentName.length < 3) {
      await sendTelegramMessage(
        chatId,
        "Iltimos, to'liq ism va familiyangizni kiriting (kamida 3 ta belgi):",
        CANCEL_KEYBOARD,
      );
      return { savedProject: false };
    }
    await upsertBotSession(chatId, {
      step: 'site_name',
      draft_group: session.draft_group,
      draft_student: studentName,
      draft_site_name: '',
    });
    await sendTelegramMessage(
      chatId,
      "3/4 — Tayyorlagan saytingiz nomini kiriting (masalan: Online Kitoblar Do'koni):",
      CANCEL_KEYBOARD,
    );
    return { savedProject: false };
  }

  if (session.step === 'site_name') {
    const siteName = sanitizeText(rawText, 120);
    if (siteName.length < 2) {
      await sendTelegramMessage(
        chatId,
        "Sayt nomi kamida 2 ta belgidan iborat bo'lishi kerak. Qaytadan kiriting:",
        CANCEL_KEYBOARD,
      );
      return { savedProject: false };
    }
    await upsertBotSession(chatId, {
      step: 'site_url',
      draft_group: session.draft_group,
      draft_student: session.draft_student,
      draft_site_name: siteName,
    });
    await sendTelegramMessage(
      chatId,
      "4/4 — Saytingiz havolasini (silkasini) yuboring (masalan: https://mening-saytim.netlify.app):",
      CANCEL_KEYBOARD,
    );
    return { savedProject: false };
  }

  if (session.step === 'site_url') {
    const checkUrl = normalizeAndValidateUrl(rawText);
    if (!checkUrl.ok) {
      await sendTelegramMessage(
        chatId,
        `${checkUrl.error}\nIltimos, to'g'ri havolani qayta yuboring:`,
        CANCEL_KEYBOARD,
      );
      return { savedProject: false };
    }

    const created = await createProject({
      group_name: session.draft_group,
      student_name: session.draft_student,
      site_name: session.draft_site_name,
      site_url: checkUrl.url,
      source: 'telegram',
      telegram_username: username,
      telegram_chat_id: chatId,
      status: 'published',
    });

    await clearBotSession(chatId);

    if (created.ok) {
      await sendTelegramMessage(
        chatId,
        formatSuccessMessage(created.project, publicSiteUrl),
        MAIN_KEYBOARD,
      );
      return { savedProject: true };
    }

    await sendTelegramMessage(chatId, `Xatolik yuz berdi: ${created.error}`, MAIN_KEYBOARD);
    return { savedProject: false };
  }

  return { savedProject: false };
}

export async function getServerlessBotStatus(siteUrl?: string): Promise<BotStatusInfo> {
  const token = getTelegramBotToken();
  if (!token) {
    return {
      configured: false,
      connected: false,
      botUsername: null,
      botName: null,
      lastPollAt: null,
      processedCount: 0,
      error: null,
      mode: 'webhook',
      webhookUrl: null,
    };
  }

  try {
    const [me, webhookInfo] = await Promise.all([
      callTelegramApi<{ username?: string; first_name?: string }>('getMe'),
      callTelegramApi<{ url?: string; last_error_message?: string }>('getWebhookInfo'),
    ]);

    if (!me.ok || !me.result) {
      return {
        configured: true,
        connected: false,
        botUsername: null,
        botName: null,
        lastPollAt: null,
        processedCount: 0,
        error: "Telegram bot tokeni tasdiqlanmadi. Tokenni tekshiring.",
        mode: 'webhook',
        webhookUrl: null,
      };
    }

    const currentWebhookUrl = webhookInfo.result?.url || null;
    const expectedUrl = siteUrl ? `${siteUrl.replace(/\/+$/, '')}/api/telegram/webhook` : null;
    const isConnected = Boolean(currentWebhookUrl && (!expectedUrl || currentWebhookUrl === expectedUrl));

    return {
      configured: true,
      connected: isConnected,
      botUsername: me.result.username ?? null,
      botName: me.result.first_name ?? 'Meta IT School Bot',
      lastPollAt: new Date().toISOString(),
      processedCount: 0,
      error: webhookInfo.result?.last_error_message
        ? `Webhook ogohlantirishi: ${webhookInfo.result.last_error_message}`
        : !isConnected
          ? "Webhook hali ushbu Netlify domeniga ulanmagan. «Webhook ulash» tugmasini bosing."
          : null,
      mode: 'webhook',
      webhookUrl: currentWebhookUrl,
    };
  } catch {
    return {
      configured: true,
      connected: false,
      botUsername: null,
      botName: null,
      lastPollAt: null,
      processedCount: 0,
      error: "Telegram serveriga ulanib bo'lmadi.",
      mode: 'webhook',
      webhookUrl: null,
    };
  }
}

export async function registerTelegramWebhook(siteUrl: string): Promise<BotStatusInfo> {
  const token = getTelegramBotToken();
  const secretToken = getWebhookSecretToken();
  if (!token || !secretToken) {
    return getServerlessBotStatus(siteUrl);
  }

  const webhookUrl = `${siteUrl.replace(/\/+$/, '')}/api/telegram/webhook`;
  try {
    const setRes = await callTelegramApi('setWebhook', {
      url: webhookUrl,
      secret_token: secretToken,
      allowed_updates: ['message'],
      drop_pending_updates: false,
    });
    await callTelegramApi('setMyCommands', { commands: BOT_COMMANDS });

    const status = await getServerlessBotStatus(siteUrl);
    if (!setRes.ok) {
      return {
        ...status,
        connected: false,
        error: setRes.description ?? "Webhook ulashda xatolik yuz berdi.",
      };
    }
    return status;
  } catch {
    return {
      ...(await getServerlessBotStatus(siteUrl)),
      connected: false,
      error: "Webhook ulashda tarmoq xatoligi yuz berdi.",
    };
  }
}

export class TelegramBotPollingManager {
  private botUsername: string | null = null;
  private botName: string | null = null;
  private connected = false;
  private polling = false;
  private stopRequested = false;
  private lastPollAt: string | null = null;
  private processedCount = 0;
  private lastError: string | null = null;
  private offset = 0;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;

  public getStatus(): BotStatusInfo {
    const configured = getTelegramBotToken().length > 0;
    return {
      configured,
      connected: configured && this.connected,
      botUsername: this.botUsername,
      botName: this.botName,
      lastPollAt: this.lastPollAt,
      processedCount: this.processedCount,
      error: configured ? this.lastError : null,
      mode: 'polling',
      webhookUrl: null,
    };
  }

  public async start(): Promise<void> {
    if (!getTelegramBotToken()) {
      this.connected = false;
      this.botUsername = null;
      this.botName = null;
      this.lastError = null;
      return;
    }

    if (this.polling) return;
    this.stopRequested = false;

    try {
      const me = await callTelegramApi<{ username?: string; first_name?: string }>('getMe');
      if (!me.ok || !me.result) {
        this.connected = false;
        this.lastError = "Telegram bot tokeni tasdiqlanmadi. Tokenni tekshiring.";
        return;
      }

      this.botUsername = me.result.username ?? null;
      this.botName = me.result.first_name ?? 'Meta IT School Bot';
      this.connected = true;
      this.lastError = null;

      await callTelegramApi('deleteWebhook', { drop_pending_updates: false });
      await callTelegramApi('setMyCommands', { commands: BOT_COMMANDS });

      this.polling = true;
      this.scheduleNextPoll(150);
    } catch {
      this.connected = false;
      this.lastError = "Telegram serveriga ulanib bo'lmadi.";
    }
  }

  public async reconnect(): Promise<BotStatusInfo> {
    this.stop();
    await this.start();
    return this.getStatus();
  }

  public stop(): void {
    this.stopRequested = true;
    this.polling = false;
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private scheduleNextPoll(delayMs: number): void {
    if (this.stopRequested || !this.polling) return;
    this.pollTimer = setTimeout(() => {
      void this.pollOnce();
    }, delayMs);
  }

  private async pollOnce(): Promise<void> {
    if (this.stopRequested || !this.polling) return;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30_000);

    try {
      const res = await callTelegramApi<TelegramUpdate[]>(
        'getUpdates',
        {
          offset: this.offset,
          timeout: 20,
          allowed_updates: ['message'],
        },
        controller.signal,
      );
      clearTimeout(timeoutId);

      if (!res.ok) {
        if (res.error_code === 409) {
          this.lastError = "Bot boshqa jarayonda ham faol (409). Qayta sinov...";
          this.scheduleNextPoll(6000);
          return;
        }
        this.lastError = res.description ?? "Telegram xatoligi yuz berdi.";
        this.scheduleNextPoll(5000);
        return;
      }

      this.connected = true;
      this.lastError = null;
      this.lastPollAt = new Date().toISOString();

      const updates = res.result ?? [];
      for (const update of updates) {
        this.offset = Math.max(this.offset, update.update_id + 1);
        if (update.message) {
          const result = await processTelegramMessage(update.message);
          if (result.savedProject) {
            this.processedCount += 1;
          }
        }
      }

      this.scheduleNextPoll(250);
    } catch {
      clearTimeout(timeoutId);
      if (!this.stopRequested) {
        this.scheduleNextPoll(4000);
      }
    }
  }
}

export const telegramBot = new TelegramBotPollingManager();
