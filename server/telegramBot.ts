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
} from './db.ts';

interface TelegramUser {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
}

interface TelegramMessage {
  message_id: number;
  chat: { id: number; type: string };
  from?: TelegramUser;
  text?: string;
}

interface TelegramUpdate {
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

export class TelegramBotManager {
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
  private chatRateWindow = new Map<string, { count: number; resetAt: number }>();

  private getToken(): string {
    return (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  }

  public getStatus(): BotStatusInfo {
    const configured = this.getToken().length > 0;
    return {
      configured,
      connected: configured && this.connected,
      botUsername: this.botUsername,
      botName: this.botName,
      lastPollAt: this.lastPollAt,
      processedCount: this.processedCount,
      error: configured ? this.lastError : null,
    };
  }

  private async callTelegram<T>(
    method: string,
    payload?: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<TelegramApiResponse<T>> {
    const token = this.getToken();
    if (!token) {
      return { ok: false, description: 'Bot tokeni sozlanmagan' };
    }

    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload ? JSON.stringify(payload) : undefined,
      signal,
    });

    const data = (await response.json()) as TelegramApiResponse<T>;
    return data;
  }

  private async sendMessage(
    chatId: number | string,
    text: string,
    replyMarkup?: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.callTelegram('sendMessage', {
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      });
    } catch {
      // Ignore transient delivery errors without leaking secrets
    }
  }

  public async start(): Promise<void> {
    const token = this.getToken();
    if (!token) {
      this.connected = false;
      this.botUsername = null;
      this.botName = null;
      this.lastError = null;
      return;
    }

    if (this.polling) return;
    this.stopRequested = false;

    try {
      const me = await this.callTelegram<{ username?: string; first_name?: string }>('getMe');
      if (!me.ok || !me.result) {
        this.connected = false;
        this.lastError = "Telegram bot tokeni tasdiqlanmadi. Tokenni tekshiring.";
        return;
      }

      this.botUsername = me.result.username ?? null;
      this.botName = me.result.first_name ?? 'Meta IT School Bot';
      this.connected = true;
      this.lastError = null;

      await this.callTelegram('deleteWebhook', { drop_pending_updates: false });
      await this.callTelegram('setMyCommands', {
        commands: [
          { command: 'start', description: 'Botni boshlash' },
          { command: 'submit', description: 'Yangi sayt loyihasini yuborish' },
          { command: 'my', description: 'Men yuborgan loyihalar' },
          { command: 'cancel', description: 'Joriy jarayonni bekor qilish' },
          { command: 'help', description: 'Yuborish yo‘riqnomasi' },
        ],
      });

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
      const res = await this.callTelegram<TelegramUpdate[]>(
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
          await this.handleMessage(update.message);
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

  private isRateLimited(chatId: string): boolean {
    const now = Date.now();
    const entry = this.chatRateWindow.get(chatId);
    if (!entry || now > entry.resetAt) {
      this.chatRateWindow.set(chatId, { count: 1, resetAt: now + 60_000 });
      return false;
    }
    entry.count += 1;
    return entry.count > 25;
  }

  private buildGroupKeyboard(): Record<string, unknown> {
    const groups = getDistinctGroups().slice(0, 6);
    const rows: Array<Array<{ text: string }>> = [];
    for (let i = 0; i < groups.length; i += 2) {
      const pair = groups.slice(i, i + 2).map((g) => ({ text: g }));
      rows.push(pair);
    }
    rows.push([{ text: '❌ Bekor qilish' }]);
    return { keyboard: rows, resize_keyboard: true };
  }

  private async handleMessage(message: TelegramMessage): Promise<void> {
    const chatId = String(message.chat.id);
    const rawText = (message.text ?? '').trim();
    if (!rawText) return;

    if (this.isRateLimited(chatId)) {
      await this.sendMessage(
        chatId,
        "Juda ko'p xabar yuborildi. Iltimos, 1 daqiqa kutib qayta urinib ko'ring.",
      );
      return;
    }

    const username = message.from?.username ?? '';
    const defaultStudentName = [message.from?.first_name, message.from?.last_name]
      .filter(Boolean)
      .join(' ')
      .trim();

    if (rawText === '/cancel' || rawText === '❌ Bekor qilish') {
      clearBotSession(chatId);
      await this.sendMessage(chatId, "Jarayon bekor qilindi. Bosh menyudasiz.", MAIN_KEYBOARD);
      return;
    }

    if (rawText === '/start') {
      clearBotSession(chatId);
      await this.sendMessage(
        chatId,
        [
          "Assalomu alaykum! Meta IT School o'quvchilar loyihalari botiga xush kelibsiz.",
          "",
          "Tayyorlagan veb-saytingizni umumiy bazaga yuborish uchun «📤 Yangi loyiha yuborish» tugmasini bosing.",
          "",
          "Tezkor yuborish (4 qator bilan):",
          "Guruh nomi",
          "Ism Familiya",
          "Sayt nomi",
          "https://saytingiz-havolasi.uz",
        ].join('\n'),
        MAIN_KEYBOARD,
      );
      return;
    }

    if (rawText === '/help' || rawText === 'ℹ️ Yo‘riqnoma') {
      await this.sendMessage(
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
      return;
    }

    if (rawText === '/my' || rawText === '📋 Mening loyihalarim') {
      const items = listProjectsByChatId(chatId);
      if (items.length === 0) {
        await this.sendMessage(
          chatId,
          "Siz hali loyiha yubormagansiz. «📤 Yangi loyiha yuborish» tugmasini bosib birinchi saytingizni qo'shing.",
          MAIN_KEYBOARD,
        );
        return;
      }

      const lines = items.map(
        (item, idx) =>
          `${idx + 1}. ${item.site_name} (${item.group_name})\n   ${item.site_url}`,
      );
      await this.sendMessage(
        chatId,
        `Siz yuborgan loyihalar (${items.length} ta):\n\n${lines.join('\n\n')}`,
        MAIN_KEYBOARD,
      );
      return;
    }

    if (rawText === '/submit' || rawText === '📤 Yangi loyiha yuborish') {
      upsertBotSession(chatId, {
        step: 'group',
        draft_group: '',
        draft_student: '',
        draft_site_name: '',
      });
      await this.sendMessage(
        chatId,
        "1/4 — Guruhingiz nomini tugmalardan tanlang yoki yozib yuboring (masalan: Frontend n104):",
        this.buildGroupKeyboard(),
      );
      return;
    }

    const session = getBotSession(chatId);

    // Quick 4-line submission when idle
    if (!session || session.step === 'idle') {
      const lines = rawText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length >= 4) {
        const [groupLine, studentLine, siteNameLine, urlLine] = lines;
        const created = createProject({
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
          this.processedCount += 1;
          await this.sendMessage(
            chatId,
            this.formatSuccessMessage(created.project),
            MAIN_KEYBOARD,
          );
        } else {
          await this.sendMessage(
            chatId,
            `Ma'lumot saqlanmadi: ${created.error}\n\nQayta yuboring yoki «📤 Yangi loyiha yuborish» tugmasidan foydalaning.`,
            MAIN_KEYBOARD,
          );
        }
        return;
      }

      await this.sendMessage(
        chatId,
        "Loyiha yuborish uchun «📤 Yangi loyiha yuborish» tugmasini bosing yoki 4 qatorda (Guruh, Ism Familiya, Sayt nomi, Havola) yuboring.",
        MAIN_KEYBOARD,
      );
      return;
    }

    if (session.step === 'group') {
      const groupName = sanitizeText(rawText, 60);
      if (groupName.length < 2) {
        await this.sendMessage(
          chatId,
          "Guruh nomi kamida 2 ta belgidan iborat bo'lishi kerak. Qaytadan kiriting:",
          this.buildGroupKeyboard(),
        );
        return;
      }
      upsertBotSession(chatId, {
        step: 'student',
        draft_group: groupName,
        draft_student: '',
        draft_site_name: '',
      });

      const nameHint = defaultStudentName ? `\n(Masalan: ${defaultStudentName})` : '';
      await this.sendMessage(
        chatId,
        `2/4 — Ism va familiyangizni kiriting:${nameHint}`,
        CANCEL_KEYBOARD,
      );
      return;
    }

    if (session.step === 'student') {
      const studentName = sanitizeText(rawText, 100);
      if (studentName.length < 3) {
        await this.sendMessage(
          chatId,
          "Iltimos, to'liq ism va familiyangizni kiriting (kamida 3 ta belgi):",
          CANCEL_KEYBOARD,
        );
        return;
      }
      upsertBotSession(chatId, {
        step: 'site_name',
        draft_group: session.draft_group,
        draft_student: studentName,
        draft_site_name: '',
      });
      await this.sendMessage(
        chatId,
        "3/4 — Tayyorlagan saytingiz nomini kiriting (masalan: Online Kitoblar Do'koni):",
        CANCEL_KEYBOARD,
      );
      return;
    }

    if (session.step === 'site_name') {
      const siteName = sanitizeText(rawText, 120);
      if (siteName.length < 2) {
        await this.sendMessage(
          chatId,
          "Sayt nomi kamida 2 ta belgidan iborat bo'lishi kerak. Qaytadan kiriting:",
          CANCEL_KEYBOARD,
        );
        return;
      }
      upsertBotSession(chatId, {
        step: 'site_url',
        draft_group: session.draft_group,
        draft_student: session.draft_student,
        draft_site_name: siteName,
      });
      await this.sendMessage(
        chatId,
        "4/4 — Saytingiz havolasini (silkasini) yuboring (masalan: https://mening-saytim.vercel.app):",
        CANCEL_KEYBOARD,
      );
      return;
    }

    if (session.step === 'site_url') {
      const checkUrl = normalizeAndValidateUrl(rawText);
      if (!checkUrl.ok) {
        await this.sendMessage(
          chatId,
          `${checkUrl.error}\nIltimos, to'g'ri havolani qayta yuboring:`,
          CANCEL_KEYBOARD,
        );
        return;
      }

      const created = createProject({
        group_name: session.draft_group,
        student_name: session.draft_student,
        site_name: session.draft_site_name,
        site_url: checkUrl.url,
        source: 'telegram',
        telegram_username: username,
        telegram_chat_id: chatId,
        status: 'published',
      });

      clearBotSession(chatId);

      if (created.ok) {
        this.processedCount += 1;
        await this.sendMessage(
          chatId,
          this.formatSuccessMessage(created.project),
          MAIN_KEYBOARD,
        );
      } else {
        await this.sendMessage(
          chatId,
          `Xatolik yuz berdi: ${created.error}`,
          MAIN_KEYBOARD,
        );
      }
    }
  }

  private formatSuccessMessage(project: {
    group_name: string;
    student_name: string;
    site_name: string;
    site_url: string;
  }): string {
    const appUrl = (process.env.APP_URL ?? '').trim();
    const lines = [
      "Loyihangiz muvaffaqiyatli qabul qilindi va Meta IT School bazasiga saqlandi!",
      "",
      `Guruh: ${project.group_name}`,
      `O'quvchi: ${project.student_name}`,
      `Sayt nomi: ${project.site_name}`,
      `Havola: ${project.site_url}`,
    ];
    if (appUrl && /^https?:\/\//i.test(appUrl)) {
      lines.push('', `Barcha loyihalar: ${appUrl}`);
    }
    return lines.join('\n');
  }
}

export const telegramBot = new TelegramBotManager();
