// apps/api/scripts/telegram-setup.ts
// Usage: TELEGRAM_BOT_TOKEN=... WEBHOOK_URL=... SECRET=... pnpm --filter @crm/api telegram:setup

const { TELEGRAM_BOT_TOKEN, WEBHOOK_URL, SECRET } = process.env;

if (!TELEGRAM_BOT_TOKEN || !WEBHOOK_URL || !SECRET) {
  console.error('Missing required env vars:');
  console.error('  TELEGRAM_BOT_TOKEN - bot token from @BotFather');
  console.error('  WEBHOOK_URL        - full URL to /api/v1/telegram/webhook');
  console.error(
    '  SECRET             - value you set via `wrangler secret put TELEGRAM_WEBHOOK_SECRET`',
  );
  process.exit(1);
}

async function call(method: string, body: unknown): Promise<void> {
  const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/${method}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = (await res.json()) as { ok: boolean; description?: string };
  if (!j.ok) {
    console.error(`${method} failed:`, j);
    process.exit(1);
  }
  console.log(`${method}: OK`);
}

async function main(): Promise<void> {
  console.log(`Setting webhook to: ${WEBHOOK_URL}`);
  await call('setWebhook', {
    url: WEBHOOK_URL,
    secret_token: SECRET,
    drop_pending_updates: true,
  });

  const commands = [
    { command: 'menu', description: 'Mở menu chính' },
    { command: 'mylead', description: 'Lead của tôi' },
    { command: 'newlead', description: 'Tạo lead mới (MKT)' },
    { command: 'report', description: 'Báo cáo' },
    { command: 'cancel', description: 'Hủy thao tác' },
    { command: 'help', description: 'Trợ giúp' },
  ];

  // Default scope (all locales). Without this, clients whose locale is not
  // explicitly registered (e.g. en, zh) get no command suggestions when typing /.
  console.log('Setting bot commands (default)');
  await call('setMyCommands', { commands });

  // Vi locale gets the same descriptions explicitly so future locale-specific
  // tweaks (en translations, etc.) can branch from here.
  console.log('Setting bot commands (vi)');
  await call('setMyCommands', { commands, language_code: 'vi' });

  console.log('\nDone. Verify:');
  console.log('  1. Send /start to the bot — should get chatId reply');
  console.log('  2. Command suggestions should appear in Telegram UI');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
