import { Hono } from 'hono';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { createDb } from '../../lib/db.js';
import { sendTelegramMessage, answerCallbackQuery } from '@crm/telegram/client';
import { resolveTelegramUser, type TelegramUser } from './auth.js';
import { parseCallback } from './router.js';
import { handleStart, handleIdCommand } from './handlers/start.js';
import { handleMenu } from './handlers/menu.js';

interface TelegramUpdate {
  update_id: number;
  message?: {
    chat: { id: number; first_name?: string };
    text?: string;
    from?: { first_name?: string; username?: string };
  };
  callback_query?: {
    id: string;
    from: { id: number; first_name?: string };
    message?: { chat: { id: number } };
    data?: string;
  };
}

// In-memory dedup (accept multi-isolate limitation per spec §8.1)
const seenUpdateIds = new Set<number>();
const DEDUP_CAPACITY = 100;

/**
 * Reset in-memory update_id dedup. ONLY for test isolation — not for production use.
 * In production, duplicates across Workers isolate boundaries are tolerated per spec §8.1.
 */
export function __resetWebhookDedup(): void {
  seenUpdateIds.clear();
}

function markSeen(updateId: number): boolean {
  if (seenUpdateIds.has(updateId)) return false;
  if (seenUpdateIds.size >= DEDUP_CAPACITY) {
    const first = seenUpdateIds.values().next().value;
    if (first !== undefined) seenUpdateIds.delete(first);
  }
  seenUpdateIds.add(updateId);
  return true;
}

export const telegramWebhookRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();

const BOT_COMMANDS = [
  { command: 'menu', description: 'Mở menu chính' },
  { command: 'mylead', description: 'Lead của tôi' },
  { command: 'newlead', description: 'Tạo lead mới (MKT)' },
  { command: 'report', description: 'Báo cáo' },
  { command: 'cancel', description: 'Hủy thao tác' },
  { command: 'help', description: 'Trợ giúp' },
];

telegramWebhookRoutes.post('/sync-commands', async (c) => {
  const secret = c.req.header('X-Telegram-Bot-Api-Secret-Token');
  if (!c.env.TELEGRAM_WEBHOOK_SECRET || secret !== c.env.TELEGRAM_WEBHOOK_SECRET) {
    return c.json({ error: { code: 'forbidden', message: 'Invalid secret' } }, 403);
  }
  if (!c.env.TELEGRAM_BOT_TOKEN) {
    return c.json({ error: { code: 'misconfigured', message: 'TELEGRAM_BOT_TOKEN missing' } }, 500);
  }

  async function setCommands(body: unknown): Promise<{ ok: boolean; description?: string }> {
    const res = await fetch(
      `https://api.telegram.org/bot${c.env.TELEGRAM_BOT_TOKEN}/setMyCommands`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
    return (await res.json()) as { ok: boolean; description?: string };
  }

  const defaultRes = await setCommands({ commands: BOT_COMMANDS });
  const viRes = await setCommands({ commands: BOT_COMMANDS, language_code: 'vi' });

  if (!defaultRes.ok || !viRes.ok) {
    return c.json(
      { error: { code: 'telegram_error', message: 'setMyCommands failed', details: { defaultRes, viRes } } },
      502,
    );
  }
  return c.json({ ok: true, registered: BOT_COMMANDS });
});

telegramWebhookRoutes.post('/webhook', async (c) => {
  // Validate secret (skip validation if secret not configured — makes local dev easier)
  const secret = c.req.header('X-Telegram-Bot-Api-Secret-Token');
  if (c.env.TELEGRAM_WEBHOOK_SECRET && secret !== c.env.TELEGRAM_WEBHOOK_SECRET) {
    return c.json({ ok: true }); // silent ignore
  }

  let update: TelegramUpdate;
  try {
    update = (await c.req.json()) as TelegramUpdate;
  } catch {
    return c.json({ ok: true });
  }

  if (update.update_id !== undefined && !markSeen(update.update_id)) {
    return c.json({ ok: true }); // duplicate
  }

  try {
    await dispatch(update, c.env);
  } catch (e) {
    console.error('[tg webhook]', e);
  }
  return c.json({ ok: true });
});

async function dispatch(update: TelegramUpdate, env: CloudflareBindings): Promise<void> {
  const db = createDb(env.DB);
  const botToken = env.TELEGRAM_BOT_TOKEN;
  const appUrl = env.APP_URL;

  // --- Callback query path ---
  if (update.callback_query) {
    const cq = update.callback_query;
    const chatId = cq.message?.chat.id.toString();
    if (!chatId) return;
    // Always ack to stop spinner
    await answerCallbackQuery(cq.id, botToken);
    const user = await resolveTelegramUser(db, chatId);
    if (!user) {
      await sendTelegramMessage(
        chatId,
        'Chat ID của bạn chưa được liên kết với tài khoản CRM. Vui lòng liên hệ quản trị viên.',
        botToken,
      );
      return;
    }
    const parsed = parseCallback(cq.data ?? '');
    if (!parsed) return;
    await routeCallback(parsed, chatId, user, env);
    return;
  }

  // --- Message path ---
  const msg = update.message;
  if (!msg?.text) return;
  const chatId = msg.chat.id.toString();
  const firstName = msg.from?.first_name;
  const text = msg.text.trim();

  // Public commands (no auth required)
  if (text === '/start' || text.startsWith('/start ')) {
    await handleStart(chatId, firstName, botToken);
    return;
  }
  if (text === '/id' || text === '/chatid') {
    await handleIdCommand(chatId, botToken);
    return;
  }

  // Auth required for everything else
  const user = await resolveTelegramUser(db, chatId);
  if (!user) {
    await sendTelegramMessage(
      chatId,
      'Chat ID của bạn chưa được liên kết với tài khoản CRM. Vui lòng liên hệ quản trị viên.',
      botToken,
    );
    return;
  }

  if (text.startsWith('/')) {
    await routeCommand(text, chatId, user, env);
    return;
  }

  await routeText(text, chatId, user, env);
}

// Placeholders — expanded in subsequent tasks
async function routeCommand(
  text: string,
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
): Promise<void> {
  const botToken = env.TELEGRAM_BOT_TOKEN;
  const appUrl = env.APP_URL;
  if (text === '/menu') {
    await handleMenu(chatId, user, botToken, appUrl);
    return;
  }
  if (text === '/help') {
    const { handleHelp } = await import('./handlers/help.js');
    await handleHelp(chatId, user, env);
    return;
  }
  if (text === '/mylead') {
    const { handleMyLeads } = await import('./handlers/myLeads.js');
    await handleMyLeads(chatId, user, env, 'active', 1);
    return;
  }
  if (text === '/report') {
    const { handlePersonalReport } = await import('./handlers/reports.js');
    await handlePersonalReport(chatId, user, env);
    return;
  }
  if (text === '/cancel') {
    const { createSessionRepo } = await import('./session.js');
    await createSessionRepo(createDb(env.DB)).clear(chatId);
    await sendTelegramMessage(chatId, '↩ Đã hủy thao tác đang làm dở.', botToken);
    return;
  }
  if (text === '/newlead') {
    const { handleNewLeadStart } = await import('./handlers/newLead.js');
    await handleNewLeadStart(chatId, user, env);
    return;
  }
  await sendTelegramMessage(
    chatId,
    'Mình không hiểu lệnh này. Bấm /menu để xem các thao tác nhé.',
    botToken,
  );
}

async function routeCallback(
  parsed: { action: string; args: string[] },
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
): Promise<void> {
  const botToken = env.TELEGRAM_BOT_TOKEN;
  const appUrl = env.APP_URL;
  if (parsed.action === 'menu') {
    await handleMenu(chatId, user, botToken, appUrl);
    return;
  }
  if (parsed.action === 'ml.tab') {
    const [tab, pageStr] = parsed.args;
    const { handleMyLeads } = await import('./handlers/myLeads.js');
    await handleMyLeads(chatId, user, env, tab ?? 'active', Number(pageStr) || 1);
    return;
  }
  if (parsed.action === 'l.det') {
    const leadId = parsed.args[0];
    if (!leadId) return;
    const { handleLeadDetail } = await import('./handlers/leadDetail.js');
    await handleLeadDetail(chatId, user, env, leadId);
    return;
  }
  if (parsed.action === 'l.acc') {
    const leadId = parsed.args[0];
    if (!leadId) return;
    const { handleAccept } = await import('./handlers/leadActions.js');
    await handleAccept(chatId, user, env, leadId);
    return;
  }
  if (parsed.action === 'l.st') {
    const [leadId, status] = parsed.args;
    if (!leadId || !status) return;
    if (status === 'lost') {
      const { handleLostStart } = await import('./handlers/leadLost.js');
      await handleLostStart(chatId, user, env, leadId);
      return;
    }
    const { handleChangeStatus } = await import('./handlers/leadActions.js');
    await handleChangeStatus(chatId, user, env, leadId, status);
    return;
  }
  if (parsed.action === 'l.lost') {
    const leadId = parsed.args[0];
    if (!leadId) return;
    const { handleLostStart } = await import('./handlers/leadLost.js');
    await handleLostStart(chatId, user, env, leadId);
    return;
  }
  if (parsed.action === 'll.confirm') {
    const leadId = parsed.args[0];
    if (!leadId) return;
    const { handleLostConfirm } = await import('./handlers/leadLost.js');
    await handleLostConfirm(chatId, user, env, leadId);
    return;
  }
  if (parsed.action === 'll.cancel') {
    const { handleLostCancel } = await import('./handlers/leadLost.js');
    await handleLostCancel(chatId, user, env);
    return;
  }
  if (parsed.action === 'lr.skip') {
    const { handleLostSkip } = await import('./handlers/leadLost.js');
    await handleLostSkip(chatId, user, env);
    return;
  }
  if (parsed.action === 'l.pr') {
    const [leadId, prio] = parsed.args;
    if (!leadId || !prio) return;
    const { handleChangePriority } = await import('./handlers/leadActions.js');
    await handleChangePriority(chatId, user, env, leadId, prio as 'hot' | 'warm' | 'cold');
    return;
  }
  if (parsed.action === 'l.note') {
    const leadId = parsed.args[0];
    if (!leadId) return;
    const { handleAddNoteStart } = await import('./handlers/addNote.js');
    await handleAddNoteStart(chatId, user, env, leadId);
    return;
  }
  if (parsed.action === 'l.close') {
    const leadId = parsed.args[0];
    if (!leadId) return;
    const { handleCloseStart } = await import('./handlers/closePurchase.js');
    await handleCloseStart(chatId, user, env, leadId);
    return;
  }
  if (parsed.action.startsWith('cp.')) {
    const { handleCloseCallback } = await import('./handlers/closePurchase.js');
    await handleCloseCallback(chatId, user, env, parsed.action, parsed.args);
    return;
  }
  if (parsed.action === 'l.edit') {
    const leadId = parsed.args[0];
    if (!leadId) return;
    const { handleEditStart } = await import('./handlers/editLead.js');
    await handleEditStart(chatId, user, env, leadId);
    return;
  }
  if (parsed.action.startsWith('ei.')) {
    const { handleEditCallback } = await import('./handlers/editLead.js');
    await handleEditCallback(chatId, user, env, parsed.action, parsed.args);
    return;
  }
  if (parsed.action === 'nl.start') {
    const { handleNewLeadStart } = await import('./handlers/newLead.js');
    await handleNewLeadStart(chatId, user, env);
    return;
  }
  if (parsed.action.startsWith('nl.')) {
    const { handleNewLeadCallback } = await import('./handlers/newLead.js');
    await handleNewLeadCallback(chatId, user, env, parsed.action, parsed.args);
    return;
  }
  if (parsed.action === 'cs.start') {
    const { handleCustomerSearchStart } = await import('./handlers/customerSearch.js');
    await handleCustomerSearchStart(chatId, user, env);
    return;
  }
  if (parsed.action === 'cs.cancel') {
    const { handleCustomerSearchCancel } = await import('./handlers/customerSearch.js');
    await handleCustomerSearchCancel(chatId, user, env);
    return;
  }
  if (parsed.action === 'rp.me') {
    const { handlePersonalReport } = await import('./handlers/reports.js');
    await handlePersonalReport(chatId, user, env);
    return;
  }
  if (parsed.action === 'rp.prev') {
    const year = Number(parsed.args[0]);
    const month = Number(parsed.args[1]);
    if (!year || !month) return;
    const { handlePersonalReport } = await import('./handlers/reports.js');
    await handlePersonalReport(chatId, user, env, year, month);
    return;
  }
  if (parsed.action === 'rp.board') {
    const { handleLeaderboard } = await import('./handlers/reports.js');
    await handleLeaderboard(chatId, user, env);
    return;
  }
  await sendTelegramMessage(chatId, 'Thao tác này chưa được hỗ trợ. Bấm /menu.', botToken);
}

async function routeText(
  text: string,
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
): Promise<void> {
  const botToken = env.TELEGRAM_BOT_TOKEN;
  const db = createDb(env.DB);
  const { createSessionRepo } = await import('./session.js');
  const session = await createSessionRepo(db).get(chatId);
  if (session?.stateKey.startsWith('add_note:')) {
    const leadId = session.stateKey.slice('add_note:'.length);
    const { handleAddNoteText } = await import('./handlers/addNote.js');
    await handleAddNoteText(chatId, user, env, leadId, text);
    return;
  }
  if (session?.stateKey.startsWith('lost_reason:')) {
    const leadId = session.stateKey.slice('lost_reason:'.length);
    const { handleLostReasonText } = await import('./handlers/leadLost.js');
    await handleLostReasonText(chatId, user, env, leadId, text);
    return;
  }
  if (session?.stateKey.startsWith('close_purchase:')) {
    const { handleCloseText } = await import('./handlers/closePurchase.js');
    await handleCloseText(chatId, user, env, session as any, text);
    return;
  }
  if (session?.stateKey.startsWith('edit_info:')) {
    const { handleEditText } = await import('./handlers/editLead.js');
    await handleEditText(chatId, user, env, session as any, text);
    return;
  }
  if (session?.stateKey === 'customer_search') {
    const { handleCustomerSearchText } = await import('./handlers/customerSearch.js');
    await handleCustomerSearchText(chatId, user, env, text);
    return;
  }
  if (session?.stateKey === 'create_lead') {
    const { handleNewLeadText } = await import('./handlers/newLead.js');
    await handleNewLeadText(chatId, user, env, session as any, text);
    return;
  }
  await sendTelegramMessage(chatId, 'Mình không hiểu. Bấm /menu để xem các thao tác.', botToken);
}
