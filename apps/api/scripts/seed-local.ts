/**
 * Seeds the local D1 (via wrangler) with the minimal fixture.
 * Run: pnpm db:seed:local
 */

import { execSync } from 'node:child_process';
import { writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { hashPassword } from '../src/lib/password.js';

async function main() {
  const defaultPassword = 'ChangeMe123';
  const hash = await hashPassword(defaultPassword);

  const now = Date.now();

  const branchInserts = ['cs1', 'cs2', 'cs3', 'cs4', 'cs5', 'cs6']
    .map(
      (id, i) =>
        `INSERT OR IGNORE INTO branches (id, code, name, address, telegram_group_id, active, created_at, updated_at) VALUES ('${id}', 'CS${i + 1}', 'Việt Hùng - CS${i + 1}', NULL, NULL, 1, ${now}, ${now});`,
    )
    .join('\n');

  const sql = `
${branchInserts}

INSERT OR IGNORE INTO lead_sources (id, name, icon, sort_order, active) VALUES
  ('fb_ads', 'FB Ads', '', 1, 1),
  ('comment_fb', 'Comment FB', '', 2, 1),
  ('inbox_fb', 'Inbox FB', '', 3, 1),
  ('zalo', 'Zalo OA', '', 4, 1),
  ('call_in', 'Goi den', '', 5, 1),
  ('website', 'Website', '', 6, 1),
  ('referral', 'Gioi thieu', '', 7, 1),
  ('tiktok', 'TikTok', '', 8, 1),
  ('event', 'Su kien', '', 9, 1),
  ('old_customer', 'Khach cu sua chua', '', 10, 1),
  ('carry_over', 'Chuyen thang truoc', '', 11, 1);

INSERT OR IGNORE INTO vehicle_models (id, name, category, base_price, active, sort_order) VALUES
  ('feliz-s', 'Feliz S', 'scooter', 29900000, 1, 1),
  ('feliz-2025', 'Feliz 2025', 'scooter', 32500000, 1, 2),
  ('evo-lite', 'Evo Lite', 'scooter', 22000000, 1, 3),
  ('evo-grand', 'Evo Grand', 'scooter', 25000000, 1, 4),
  ('evo-max', 'Evo Max', 'scooter', 27500000, 1, 5),
  ('klara-s', 'Klara S', 'scooter', 37000000, 1, 6),
  ('klara-a2', 'Klara A2', 'scooter', 34000000, 1, 7),
  ('vento-neo', 'Vento Neo', 'scooter', 56000000, 1, 8),
  ('theon-s', 'Theon S', 'motorbike', 72000000, 1, 9),
  ('tempest', 'Tempest', 'motorbike', 79000000, 1, 10);

INSERT OR IGNORE INTO users (id, username, password_hash, must_change_password, full_name, display_name, role, branch_id, telegram_chat_id, telegram_username, phone, active, created_at, updated_at)
  VALUES ('user_ceo_local', 'ceo', '${hash.replace(/'/g, "''")}', 1, 'CEO Viet Hung', 'CEO Viet Hung', 'super_admin', NULL, NULL, NULL, NULL, 1, ${now}, ${now});
`.trim();

  const apiDir = new URL('..', import.meta.url).pathname;
  const tmpFile = join(apiDir, '.seed-tmp.sql');

  writeFileSync(tmpFile, sql, 'utf8');
  console.log('> executing seed SQL via file...');

  try {
    execSync(
      `wrangler d1 execute crm_vfvh --local --persist-to .wrangler/state --file ${tmpFile}`,
      { stdio: 'inherit', cwd: apiDir },
    );
  } finally {
    unlinkSync(tmpFile);
  }

  console.log('\nSeeded. Login: ceo / ChangeMe123');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
