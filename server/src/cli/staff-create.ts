import { writeFileSync } from 'node:fs';
import pg from 'pg';
import { loadConfig } from '../config.js';
import { createStaff, type StaffRole } from '../modules/staff/staff.service.js';

// Creates a staff member. Their one-time password and authenticator setup go
// to a file (mode 600), never the screen, so they don't end up in terminal or
// server session logs. Run:
//   npm run staff:create -- someone@example.com admin --out /path/to/file.txt

const ROLES: StaffRole[] = ['viewer', 'reviewer', 'admin'];

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const outIndex = args.indexOf('--out');
  const out = outIndex >= 0 ? args[outIndex + 1] : undefined;
  const [email, role] = args.filter((_, i) => i !== outIndex && i !== outIndex + 1);
  if (!email || !role || !out || !ROLES.includes(role as StaffRole)) {
    console.error('Usage: npm run staff:create -- <email> <viewer|reviewer|admin> --out <file>');
    process.exitCode = 1;
    return;
  }
  const config = loadConfig();
  const pool = new pg.Pool({ connectionString: config.databaseUrl });
  try {
    const staff = await createStaff(pool, config.staffSecretKey, {
      email,
      role: role as StaffRole,
      actor: 'cli:staff-create',
    });
    const lines = [
      `Staff login for ${staff.email} (${staff.role}).`,
      `One-time password (must be changed at first sign-in): ${staff.password}`,
      'Add this to an authenticator app (scan as a QR code or paste the key):',
      `  ${staff.otpauth_url}`,
      `  Key: ${staff.totp_secret}`,
      'Delete this file once the login works.',
    ];
    writeFileSync(out, lines.join('\n') + '\n', { mode: 0o600 });
    console.log(`Created ${staff.email} (${staff.role}). Sign-in details written to ${out}.`);
  } finally {
    await pool.end();
  }
}

await main();
