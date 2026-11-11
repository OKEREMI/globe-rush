import { writeFileSync } from 'node:fs';
import pg from 'pg';
import { loadConfig } from '../config.js';
import { resetStaffPassword, resetStaffTotp } from '../modules/staff/staff.service.js';

// For when no other admin can help (for example, the only admin lost their
// password or phone). Run on the server:
//   npm run staff:reset -- someone@example.com --out /path/to/file.txt [--2fa]
// The new temporary password (and, with --2fa, the new authenticator key) go
// only into that file, never to the screen. It must be changed at sign-in.

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const email = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--out');
  const outIndex = args.indexOf('--out');
  const out = outIndex >= 0 ? args[outIndex + 1] : undefined;
  if (!email || !out) {
    console.error('Usage: npm run staff:reset -- <email> --out <file> [--2fa]');
    process.exitCode = 1;
    return;
  }
  const config = loadConfig();
  const pool = new pg.Pool({ connectionString: config.databaseUrl });
  try {
    const found = await pool.query<{ id: string }>('SELECT id FROM staff_users WHERE email = $1', [email.trim().toLowerCase()]);
    if (!found.rows[0]) throw new Error(`No staff login for ${email}`);
    const actor = { id: '00000000-0000-0000-0000-000000000000', email: 'cli', role: 'admin' as const };
    const lines = [`Globe Rush admin: reset for ${email}`, ''];
    if (args.includes('--2fa')) {
      const reset = await resetStaffTotp(pool, config.staffSecretKey, { id: found.rows[0].id, actor });
      lines.push(`Temporary password: ${reset.password}`, '', 'New authenticator key (add it again in the app):', `  ${reset.otpauth_url}`, `  Key: ${reset.totp_secret}`);
    } else {
      const reset = await resetStaffPassword(pool, { id: found.rows[0].id, actor });
      lines.push(`Temporary password: ${reset.password}`, '', 'The authenticator is unchanged.');
    }
    lines.push('', 'Change the password at the first sign-in (the console asks). Delete this file afterwards.', '');
    writeFileSync(out, lines.join('\n'), { mode: 0o600 });
    console.log(`Done. Written to ${out}.`);
  } finally {
    await pool.end();
  }
}

await main();
