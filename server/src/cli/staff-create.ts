import pg from 'pg';
import { loadConfig } from '../config.js';
import { createStaff, type StaffRole } from '../modules/staff/staff.service.js';

// Creates a staff member and prints their one-time password and authenticator
// setup once. Run: npm run staff:create -- someone@example.com admin

const ROLES: StaffRole[] = ['viewer', 'reviewer', 'admin'];

async function main(): Promise<void> {
  const [email, role] = process.argv.slice(2);
  if (!email || !role || !ROLES.includes(role as StaffRole)) {
    console.error('Usage: npm run staff:create -- <email> <viewer|reviewer|admin>');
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
    console.log(`Created ${staff.email} (${staff.role}).`);
    console.log(`One-time password: ${staff.password}`);
    console.log('Add this to an authenticator app (scan as a QR code or paste the key):');
    console.log(`  ${staff.otpauth_url}`);
    console.log(`  Key: ${staff.totp_secret}`);
    console.log('These are shown only now. Keep them private.');
  } finally {
    await pool.end();
  }
}

await main();
