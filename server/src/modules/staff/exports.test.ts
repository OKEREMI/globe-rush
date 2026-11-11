import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../app.js';
import { ADULT, appPool, insertUser } from '../../test/db.js';
import { staffHeaders, TEST_STAFF_KEY } from '../../test/staff.js';
import { columnName, safeCell, toCsv, toXlsx } from './export.js';

// Exports (console step 5): files are opened back here to check the rows,
// the masking of phone and account numbers, and the formula protection.

/** Reads a zip's files through its central directory. */
function unzip(file: Buffer): Map<string, string> {
  const end = file.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = file.readUInt16LE(end + 10);
  let at = file.readUInt32LE(end + 16);
  const files = new Map<string, string>();
  for (let i = 0; i < count; i += 1) {
    expect(file.readUInt32LE(at)).toBe(0x02014b50);
    const method = file.readUInt16LE(at + 10);
    const size = file.readUInt32LE(at + 20);
    const nameLength = file.readUInt16LE(at + 28);
    const extra = file.readUInt16LE(at + 30);
    const comment = file.readUInt16LE(at + 32);
    const local = file.readUInt32LE(at + 42);
    const name = file.subarray(at + 46, at + 46 + nameLength).toString('utf8');
    const dataStart = local + 30 + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28);
    const packed = file.subarray(dataStart, dataStart + size);
    files.set(name, (method === 8 ? inflateRawSync(packed) : packed).toString('utf8'));
    at += 46 + nameLength + extra + comment;
  }
  return files;
}

/** The first sheet's cells as text, row by row. */
function readXlsx(file: Buffer): { rows: string[][]; headerStyled: boolean; parts: string[] } {
  const files = unzip(file);
  const sheet = files.get('xl/worksheets/sheet1.xml')!;
  const unescape = (t: string) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const rows = [...sheet.matchAll(/<row r="\d+">(.*?)<\/row>/g)].map(([, cells]) =>
    [...cells!.matchAll(/<c r="[A-Z]+\d+" s="\d"(?: t="inlineStr")?(?:\/>|>(?:<is><t xml:space="preserve">(.*?)<\/t><\/is>|<v>(.*?)<\/v>)<\/c>)/g)].map(
      ([, textValue, numberValue]) => unescape(textValue ?? numberValue ?? ''),
    ),
  );
  return { rows, headerStyled: /<c r="A1" s="1"/.test(sheet), parts: [...files.keys()] };
}

/** CSV rows (no multi-line cells in these tests). */
function readCsv(file: Buffer): string[][] {
  const text = file.toString('utf8');
  expect(text.charCodeAt(0)).toBe(0xfeff);
  return text.slice(1).trim().split('\r\n').map((line) => [...line.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].map(([, cell]) => cell!.replace(/^"|"$/g, '').replace(/""/g, '"')).slice(0, -1));
}

describe('file writers', () => {
  it('make text that starts like a formula safe, and keep numbers as numbers', () => {
    expect(safeCell('=HYPERLINK("http://evil","x")')).toBe(`'=HYPERLINK("http://evil","x")`);
    expect(safeCell('+234')).toBe("'+234");
    expect(safeCell('-1+1')).toBe("'-1+1");
    expect(safeCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(safeCell('\tcmd')).toBe("'\tcmd");
    expect(safeCell(-400)).toBe(-400);
    expect(safeCell('OPay')).toBe('OPay');
    expect(safeCell(null)).toBe('');
  });

  it('name columns like a spreadsheet', () => {
    expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  });

  it('write CSV with a byte-order mark, quoting and safe cells', () => {
    const csv = readCsv(toCsv({ name: 'T', headers: ['Name', 'Note'], rows: [['Ada, "Ngozi"', '=1+2'], ['₦1,000', 5]] }));
    expect(csv).toEqual([['Name', 'Note'], ['Ada, "Ngozi"', "'=1+2"], ['₦1,000', '5']]);
  });

  it('write an .xlsx that opens back with the same rows, a bold header and safe cells', () => {
    const file = toXlsx({ name: 'Test', headers: ['Name', 'RP', 'Note'], rows: [['Ada <&> Okafor', 2150, '=cmd|"/c calc"!A0'], ['Kuda', -400, '']] });
    expect(file.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    const sheet = readXlsx(file);
    expect(sheet.parts).toEqual(expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/styles.xml']));
    expect(sheet.headerStyled).toBe(true);
    expect(sheet.rows).toEqual([['Name', 'RP', 'Note'], ['Ada <&> Okafor', '2150', `'=cmd|"/c calc"!A0`], ['Kuda', '-400', '']]);
  });
});

describe('export downloads', () => {
  const phoneHashKey = randomBytes(32);
  let pool: pg.Pool;
  let app: FastifyInstance;
  let admin: Record<string, string>;
  const tag = randomUUID().slice(0, 8);
  let playerId: string;

  beforeAll(async () => {
    pool = appPool();
    app = buildApp({
      checks: { postgres: async () => {}, redis: async () => {} },
      admin: { pool, staffKey: TEST_STAFF_KEY, secureCookies: false, phoneHashKey },
    });
    admin = await staffHeaders(pool, 'admin');
    playerId = await insertUser(pool, ADULT);
    await pool.query(`UPDATE users SET display_name = $2, phone_last4 = '4321' WHERE id = $1`, [playerId, `=HYPERLINK("http://x","${tag}")`]);
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  const download = (url: string, headers = admin) => app.inject({ method: 'GET', url, headers });

  it('are for admins only', async () => {
    for (const role of ['viewer', 'reviewer'] as const) {
      expect((await download('/admin/export/players?format=csv', await staffHeaders(pool, role))).statusCode).toBe(403);
    }
    expect((await download('/admin/export/players?format=pdf')).statusCode).toBe(400);
    expect((await download('/admin/export/players')).statusCode).toBe(400);
  });

  it('players: the same filters as the table, phone masked, formulas made safe (CSV)', async () => {
    const response = await download(`/admin/export/players?format=csv&q=${tag}`);
    expect(response.headers['content-type']).toContain('text/csv');
    expect(response.headers['content-disposition']).toMatch(/^attachment; filename="globe-rush-players-\d{4}-\d{2}-\d{2}\.csv"$/);
    const rows = readCsv(response.rawPayload);
    expect(rows[0]).toEqual(['Player id', 'Name', 'Name chosen', 'Phone', 'Country', 'Status', 'Age', 'RP available', 'Joined (Lagos)', 'Last active (Lagos)']);
    expect(rows).toHaveLength(2);
    expect(rows[1]!.slice(0, 4)).toEqual([playerId, `'=HYPERLINK("http://x","${tag}")`, 'Yes', '•••• 4321']);
  });

  it('players as Excel open back with the same rows', async () => {
    const response = await download(`/admin/export/players?format=xlsx&q=${tag}`);
    expect(response.headers['content-type']).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const sheet = readXlsx(response.rawPayload);
    expect(sheet.rows).toHaveLength(2);
    expect(sheet.rows[1]!.slice(0, 4)).toEqual([playerId, `'=HYPERLINK("http://x","${tag}")`, 'Yes', '•••• 4321']);
  });

  it('every export is in the audit log with who, the format, the filters and the row count', async () => {
    await download(`/admin/export/players?format=xlsx&q=${tag}&age=adult`);
    const audit = await pool.query(
      `SELECT actor, after FROM audit_log WHERE action = 'export' AND entity = 'export' AND entity_id = 'players' AND after -> 'filters' ->> 'age' = 'adult' AND after -> 'filters' ->> 'q' = $1`,
      [tag],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].actor).toMatch(/^staff:admin-/);
    expect(audit.rows[0].after).toMatchObject({ format: 'xlsx', rows: 1, total: 1, capped: false });
  });

  it('withdrawals, prize pools, audit log and money all download, and never hold a full number', async () => {
    for (const kind of ['withdrawals', 'prize-pools', 'audit', 'money']) {
      for (const format of ['csv', 'xlsx']) {
        const response = await download(`/admin/export/${kind}?format=${format}`);
        expect(response.statusCode, `${kind} ${format}`).toBe(200);
        const text = format === 'csv' ? response.rawPayload.toString('utf8') : [...unzip(response.rawPayload).values()].join('');
        expect(text, `${kind} ${format}`).not.toMatch(/(?<![0-9a-f-])\+?234\d{10}(?![0-9])|(?<![0-9a-f-])0[789]\d{9}(?![0-9])/);
      }
    }
    const money = readCsv((await download('/admin/export/money?format=csv&from=2026-11-01&to=2026-11-03')).rawPayload);
    expect(money.map((r) => r[0])).toEqual(['Day (Lagos)', '2026-11-03', '2026-11-02', '2026-11-01']);
  });
});
