import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { appPool } from '../../test/db.js';
import { TEST_STAFF_KEY } from '../../test/staff.js';
import { MockPayoutProvider } from '../../providers/payout/mock.provider.js';
import { versionedUiFiles } from './staff.routes.js';
import { MemoryLoginCodeBook } from './login-codes.js';

const UI_DIR = '../admin';
const SCRIPTS = ['core.js', 'table.js', 'app.js'];
const source = () => SCRIPTS.map((name) => readFileSync(`${UI_DIR}/${name}`, 'utf8')).join('\n');
const up = async () => {};
let pool: pg.Pool;
let app: FastifyInstance;

beforeAll(async () => {
  pool = appPool();
  const secret = randomBytes(32);
  app = buildApp({
    checks: { postgres: up, redis: up },
    config: { pool },
    sponsors: { pool, jwtSecret: secret },
    payouts: {
      pool,
      jwtSecret: secret,
      payouts: { payoutKey: randomBytes(32), phoneKey: randomBytes(32), providers: { mock: new MockPayoutProvider() } },
    },
    prizes: { pool, jwtSecret: secret },
    admin: { pool, staffKey: TEST_STAFF_KEY, secureCookies: false, phoneHashKey: randomBytes(32), uiDir: UI_DIR, loginCodes: new MemoryLoginCodeBook() }, // staging, so every page's endpoint exists
  });
  await app.ready();
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

describe('admin console files', () => {
  it('are served with a strict content security policy and no caching', async () => {
    for (const [url, type] of [
      ['/admin-ui', 'text/html'],
      ['/admin-ui/core.js', 'text/javascript'],
      ['/admin-ui/table.js', 'text/javascript'],
      ['/admin-ui/app.js', 'text/javascript'],
      ['/admin-ui/style.css', 'text/css'],
    ] as const) {
      const response = await app.inject({ method: 'GET', url });
      expect(response.statusCode, url).toBe(200);
      expect(response.headers['content-type']).toContain(type);
      expect(response.headers['content-security-policy']).toContain("script-src 'self'");
      expect(response.headers['x-frame-options']).toBe('DENY');
      expect(response.headers['cache-control']).toBe('no-store');
    }
    expect((await app.inject({ method: 'GET', url: '/admin-ui/secrets.env' })).statusCode).toBe(404);
    for (const url of ['/admin-ui/__proto__', '/admin-ui/constructor', '/admin-ui/Inter-OFL.txt', '/admin-ui/..%2F.env']) {
      expect((await app.inject({ method: 'GET', url })).statusCode, url).toBe(404);
    }
  });

  it('serves the brand fonts from our own server, cached for a week', async () => {
    for (const name of ['Inter.ttf', 'Fredoka.ttf']) {
      const response = await app.inject({ method: 'GET', url: `/admin-ui/${name}` });
      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toBe('font/ttf');
      expect(response.headers['cache-control']).toBe('public, max-age=604800');
      expect(response.rawPayload.length).toBeGreaterThan(100_000);
    }
    const css = (await app.inject({ method: 'GET', url: '/admin-ui/style.css' })).payload;
    expect(css).toMatch(/@font-face \{ font-family: 'Inter'; src: url\('\/admin-ui\/Inter\.ttf\?v=[0-9a-f]{10}'\)/);
    expect(css).not.toMatch(/https?:\/\//); // nothing loaded from other sites
    const html = (await app.inject({ method: 'GET', url: '/admin-ui' })).headers['content-security-policy'];
    expect(html).toContain("font-src 'self'");
  });

  it('stamp every file address with its contents, so an update is always loaded (cache-busting)', async () => {
    const html = (await app.inject({ method: 'GET', url: '/admin-ui' })).payload;
    for (const name of ['style.css', 'core.js', 'table.js', 'app.js']) {
      expect(html, name).toMatch(new RegExp(`/admin-ui/${name.replace('.', '\\.')}\\?v=[0-9a-f]{10}"`));
    }
    const css = (await app.inject({ method: 'GET', url: '/admin-ui/style.css' })).payload;
    expect(css).toMatch(/\/admin-ui\/Inter\.ttf\?v=[0-9a-f]{10}'/);
    const versioned = /\/admin-ui\/app\.js\?v=[0-9a-f]{10}/.exec(html)![0];
    const served = await app.inject({ method: 'GET', url: versioned });
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toContain('text/javascript');
  });

  it('give a changed file a new address, and leave unchanged ones alone', () => {
    const files = (app: string) => new Map([
      ['index.html', Buffer.from('<link href="/admin-ui/style.css"><script src="/admin-ui/core.js"></script><script src="/admin-ui/app.js"></script>')],
      ['style.css', Buffer.from("@font-face { src: url('/admin-ui/Inter.ttf'); }")],
      ['core.js', Buffer.from('core')],
      ['app.js', Buffer.from(app)],
      ['Inter.ttf', Buffer.from('font')],
    ]);
    const before = versionedUiFiles(files('version 1')).get('index.html')!.toString();
    const after = versionedUiFiles(files('version 2')).get('index.html')!.toString();
    const address = (html: string, name: string) => new RegExp(`/admin-ui/${name}\\?v=([0-9a-f]+)`).exec(html)![1];
    expect(address(before, 'app\\.js')).not.toBe(address(after, 'app\\.js'));
    expect(address(before, 'core\\.js')).toBe(address(after, 'core\\.js'));
    expect(address(before, 'style\\.css')).toBe(address(after, 'style\\.css'));
    expect(versionedUiFiles(files('x')).get('style.css')!.toString()).toMatch(/Inter\.ttf\?v=[0-9a-f]{10}'/);
  });

  it('never puts server data into the page as HTML', () => {
    expect(source()).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
    expect(source()).not.toMatch(/style:/); // inline styles would break the CSP
  });

  it('only calls admin endpoints that exist', () => {
    // The table helper's own request (`${o.endpoint}…`) is checked through each page's endpoint instead.
    const calls = [...source().matchAll(/api\('(GET|POST)', ([`'])(.*?)\2/g)].filter(([, , , raw]) => !raw!.startsWith('${')).map(([, method, , raw]) => ({
      method: method as 'GET' | 'POST',
      url: raw!
        .replace(/\$\{[^}]*$/, '') // cut where a nested template starts
        .replace(/\$\{[^}]*\?[^}]*\}/g, '') // a query-string part such as ${status ? `?status=…` : ''}
        .replace(/\$\{[^}]+\}/g, '00000000-0000-0000-0000-000000000000')
        .replace(/\?.*$/, ''),
    }));
    expect(calls.length).toBeGreaterThan(20);
    // Every endpoint given to a table exists too.
    const endpoints = [...source().matchAll(/endpoint: '([^']+)'/g)].map(([, url]) => ({ method: 'GET' as const, url: url!.split('?')[0]! }));
    expect(endpoints.length).toBeGreaterThanOrEqual(5);
    calls.push(...endpoints);
    // Every export a page offers exists on the server.
    const exports = [...source().matchAll(/exportKind: '([^']+)'/g)].map(([, kind]) => ({ method: 'GET' as const, url: `/admin/export/${kind}` }));
    expect(exports.length).toBe(5);
    calls.push(...exports);
    for (const call of calls) {
      expect(app.hasRoute({ method: call.method, url: call.url.replace(/0{8}-0{4}-0{4}-0{4}-0{12}/g, ':id') }) || routeMatches(call), `${call.method} ${call.url}`).toBe(true);
    }
  });
});

/** hasRoute needs the exact pattern; this tries each registered pattern instead. */
function routeMatches(call: { method: string; url: string }): boolean {
  const routes = app.printRoutes({ commonPrefix: false });
  const patterns = [...routes.matchAll(/(\/[^\s(]*) \(([A-Z, ]+)\)/g)].flatMap(([, path, methods]) =>
    methods!.split(', ').map((method) => ({ method, regex: new RegExp(`^${path!.replace(/:[a-z_]+/gi, '[^/]+')}$`) })),
  );
  return patterns.some((p) => p.method === call.method && p.regex.test(call.url));
}
