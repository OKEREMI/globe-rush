import { describe, expect, it } from 'vitest';
import { openConsole, type FakeServer, type Reply } from '../../test/console.js';

// The admin console in a fake browser (jsdom). Each test reproduces a problem
// from the M5 test, then checks the fix.

const SPONSOR = { id: '11111111-1111-4111-8111-111111111111', name: 'Indomie', contact: 'ads@example.com', created_at: '2026-11-10T21:15:02Z', campaigns: 0, prize_pools: 0, paid_kobo: 0 };
const user = (n: number, extra: object = {}) => ({
  id: `${String(n).repeat(8).slice(0, 8)}-aaaa-4bbb-8ccc-${String(n).repeat(12).slice(0, 12)}`,
  name: `Player 48${n}${n}`, name_generated: true, phone_last4: `53${n}${n}`, country: 'NG', status: 'active',
  frozen: false, is_adult: true, rp_available: 100 * n, created_at: '2026-11-09T10:00:00Z', last_active: '2026-11-10T10:00:00Z', ...extra,
});

/** A fake server from a map of "METHOD /path" to replies (query strings ignored unless listed). */
function server(routes: Record<string, Reply | ((body: unknown, path: string) => Reply | Promise<Reply>)>): FakeServer {
  return async (method, path, body) => {
    const exact = routes[`${method} ${path}`];
    const route = exact ?? routes[`${method} ${path.split('?')[0]}`];
    if (!route) return [404, { error: 'not_found' }];
    return typeof route === 'function' ? route(body, path) : route;
  };
}

describe('every action shows a clear message that stays visible', () => {
  it('keeps the message after the page redraws, and puts server codes in plain words', async () => {
    const ui = await openConsole(server({
      'GET /admin/daily-puzzles': [200, [{ date: '2099-01-02', number: 9, generator: 1, rules_version: 2 }]],
      'POST /admin/daily-puzzles/2099-01-02/replace': [409, { error: 'daily_locked' }],
      'GET /admin/withdrawals': [200, []],
    }), { hash: '#daily' });
    await ui.click(ui.button('Replace'));
    await ui.click(ui.button('Replace', ui.document.querySelector('.dialog')!));
    expect(ui.toasts()[0]).toMatch(/can't be replaced: players may already have played/);
    expect(ui.toasts()[0]).not.toContain('daily_locked');
  });

  it('says which field is wrong when the server refuses a form', async () => {
    const ui = await openConsole(server({
      'GET /admin/sponsors': [200, []],
      'GET /admin/sponsor-campaigns': [200, { campaigns: [] }],
      'POST /admin/sponsors': [400, { error: 'invalid_input', field: 'contact', rule: 'maxLength', limit: 200 }],
    }), { hash: '#sponsors' });
    ui.fill('input[name="name"]', 'Peak Milk');
    await ui.submit(ui.document.querySelector('main form'));
    expect(ui.toasts()).toEqual(['Contact can have at most 200 characters.']);
  });
});

describe('bug 1: sponsors', () => {
  it('lists the saved sponsors, and a new one appears after adding it', async () => {
    const sponsors = [SPONSOR];
    const ui = await openConsole(server({
      'GET /admin/sponsors': () => [200, sponsors],
      'GET /admin/sponsor-campaigns': [200, { campaigns: [] }],
      'POST /admin/sponsors': (body) => {
        sponsors.unshift({ ...SPONSOR, id: '22222222-2222-4222-8222-222222222222', name: (body as { name: string }).name, contact: '' });
        return [201, { id: '22222222-2222-4222-8222-222222222222' }];
      },
    }), { hash: '#sponsors' });
    expect(ui.text()).toContain('Indomie');
    ui.fill('input[name="name"]', '  Peak Milk ');
    await ui.submit(ui.document.querySelector('main form'));
    expect(ui.calls.filter((c) => c.method === 'POST')[0]!.body).toEqual({ name: 'Peak Milk' });
    expect(ui.text()).toContain('Peak Milk');
    expect(ui.toasts()).toContain('Sponsor added. You can now choose it when creating a prize pool.');
  });

  it('stops a duplicate name before sending it', async () => {
    const ui = await openConsole(server({
      'GET /admin/sponsors': [200, [SPONSOR]],
      'GET /admin/sponsor-campaigns': [200, { campaigns: [] }],
    }), { hash: '#sponsors' });
    ui.fill('input[name="name"]', 'indomie');
    await ui.submit(ui.document.querySelector('main form'));
    expect(ui.calls.some((c) => c.method === 'POST')).toBe(false);
    expect(ui.toasts()[0]).toMatch(/already exists/);
  });

  it('a double tap sends only one request', async () => {
    let posts = 0;
    let release: () => void = () => {};
    const ui = await openConsole(server({
      'GET /admin/sponsors': [200, []],
      'GET /admin/sponsor-campaigns': [200, { campaigns: [] }],
      'POST /admin/sponsors': async () => {
        posts += 1;
        await new Promise<void>((resolve) => { release = resolve; });
        return [201, { id: SPONSOR.id }];
      },
    }), { hash: '#sponsors' });
    ui.fill('input[name="name"]', 'Peak Milk');
    const form = ui.document.querySelector('main form') as HTMLFormElement;
    form.requestSubmit();
    form.requestSubmit();
    await ui.settle();
    expect(posts).toBe(1);
    expect(ui.button('Add sponsor')!.disabled).toBe(true);
    release();
    await ui.settle();
  });
});

describe('bug 2: players', () => {
  it('lists every player without a search, with pages', async () => {
    const ui = await openConsole(server({
      'GET /admin/users': [200, { rows: [user(1), user(2)], total: 30, page: 1, page_size: 25 }],
    }), { hash: '#users' });
    const rows = ui.document.querySelectorAll('main tbody tr');
    expect(rows.length).toBe(2);
    expect(rows[0]!.textContent).toContain('Player 4811');
    expect(rows[0]!.textContent).toContain('•••• 5311');
    expect(ui.text()).toContain('Showing 1–25 of 30');
    expect(ui.calls.some((c) => c.path === '/admin/users')).toBe(true);
  });

  it('searches through the address bar, and explains an empty result', async () => {
    const ui = await openConsole(server({
      'GET /admin/users': (_body, path) => [200, path.includes('q=5311') ? { rows: [], total: 0, page: 1, page_size: 25 } : { rows: [user(1)], total: 1, page: 1, page_size: 25 }],
    }), { hash: '#users' });
    ui.fill('input[name="q"]', '5311');
    await ui.submit(ui.document.querySelector('main form'));
    await ui.settle();
    expect(ui.window.location.hash).toBe('#users?q=5311');
    expect(ui.calls.at(-1)!.path).toBe('/admin/users?q=5311');
    expect(ui.text()).toContain('No player matches "5311"');
  });
});

describe('bug 3: buttons', () => {
  it('Replace is offered only for future days', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const ui = await openConsole(server({
      'GET /admin/daily-puzzles': [200, [
        { date: today, number: 1, generator: 1, rules_version: 2 },
        { date: '2099-01-02', number: 2, generator: 1, rules_version: 2 },
      ]],
    }), { hash: '#daily' });
    const rows = [...ui.document.querySelectorAll('main tbody tr')];
    expect(rows[0]!.querySelector('button')).toBeNull();
    expect(rows[1]!.querySelector('button')!.textContent).toBe('Replace');
  });

  it('approving a withdrawal twice quickly sends one request', async () => {
    let posts = 0;
    const ui = await openConsole(server({
      'GET /admin/withdrawals': [200, [{ id: 'w1', user_id: '43850643-d587-40aa-8ce5-8e022e57796e', method: 'airtime', amount_rp: 400, amount_kobo: 40000, status: 'in_review', reason: null, hold_until: null, created_at: '2026-11-10T21:31:59Z', account_last4: '2347' }]],
      'POST /admin/withdrawals/w1/review': async () => {
        posts += 1;
        await new Promise((resolve) => setTimeout(resolve, 5));
        return [200, { id: 'w1', status: 'approved' }];
      },
    }), { hash: '#withdrawals' });
    const approve = ui.button('Approve')!;
    approve.click();
    approve.click();
    await ui.settle();
    await new Promise((resolve) => setTimeout(resolve, 10));
    await ui.settle();
    expect(posts).toBe(1);
    expect(ui.toasts()).toContain('Withdrawal approved.');
  });

  it('a reject asks for a reason in a box, not a browser pop-up', async () => {
    const ui = await openConsole(server({
      'GET /admin/withdrawals': [200, [{ id: 'w1', user_id: '43850643-d587-40aa-8ce5-8e022e57796e', method: 'airtime', amount_rp: 400, amount_kobo: 40000, status: 'in_review', reason: null, hold_until: null, created_at: '2026-11-10T21:31:59Z', account_last4: '2347' }]],
      'POST /admin/withdrawals/w1/review': [200, { id: 'w1', status: 'rejected' }],
    }), { hash: '#withdrawals' });
    await ui.click(ui.button('Reject'));
    const dialog = ui.document.querySelector('.dialog')!;
    await ui.submit(dialog);
    expect(dialog.textContent).toContain('at least 5 characters');
    (dialog.querySelector('input[name="reason"]') as HTMLInputElement).value = 'Duplicate account';
    await ui.submit(dialog);
    expect(ui.calls.find((c) => c.method === 'POST')!.body).toEqual({ action: 'reject', reason: 'Duplicate account' });
  });
});

describe('bug 4: the prize pool form', () => {
  const NOW = Date.parse('2026-11-10T23:17:00Z'); // 00:17 on 11 Nov in Lagos

  async function poolForm() {
    return openConsole(server({
      'GET /admin/prize-pools': [200, []],
      'GET /admin/sponsors': [200, [SPONSOR]],
      'POST /admin/prize-pools': [201, { id: 'p1' }],
    }), { hash: '#pools', now: NOW });
  }

  it('starts now and ends a week later, in Lagos time, with the sponsor picked from a list', async () => {
    const ui = await poolForm();
    const value = (name: string) => (ui.document.querySelector(`[name="${name}"]`) as HTMLInputElement).value;
    expect(value('period_start')).toBe('2026-11-11T00:20');
    expect(value('period_end')).toBe('2026-11-18T00:20');
    expect(ui.text()).toContain('Starts (Lagos time, WAT)');
    const options = [...ui.document.querySelectorAll('[name="sponsor_id"] option')].map((o) => o.textContent);
    expect(options).toEqual(['Choose a sponsor', 'Indomie']);
  });

  it('explains problems in plain words before sending', async () => {
    const ui = await poolForm();
    (ui.document.querySelector('[name="sponsor_id"]') as HTMLSelectElement).value = SPONSOR.id;
    ui.fill('[name="title"]', 'Weekly prize');
    ui.fill('[name="rules"]', 'Too short');
    ui.fill('[name="total_rp"]', '1000');
    ui.fill('[name="split"]', '50, 30, 20');
    await ui.submit(ui.document.querySelector('main form'));
    expect(ui.toasts()).toEqual(['The rules need at least 10 characters, so players know how to win.']);
    ui.fill('[name="rules"]', 'Best single round this week counts.');
    ui.fill('[name="period_end"]', '2026-11-10T22:00');
    await ui.submit(ui.document.querySelector('main form'));
    expect(ui.toasts()).toContain('The end must be after the start.');
    expect(ui.calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('sends Lagos times as the right moments', async () => {
    const ui = await poolForm();
    (ui.document.querySelector('[name="sponsor_id"]') as HTMLSelectElement).value = SPONSOR.id;
    ui.fill('[name="title"]', 'Weekly prize');
    ui.fill('[name="rules"]', 'Best single round this week counts.');
    ui.fill('[name="total_rp"]', '1000');
    ui.fill('[name="split"]', '50, 30, 20');
    await ui.submit(ui.document.querySelector('main form'));
    const sent = ui.calls.find((c) => c.method === 'POST')!.body as Record<string, unknown>;
    expect(sent).toMatchObject({
      sponsor_id: SPONSOR.id, period_start: '2026-11-10T23:20:00.000Z', period_end: '2026-11-17T23:20:00.000Z',
      winners_count: 3, payout_split: [5000, 3000, 2000],
    });
    expect(ui.toasts()[0]).toMatch(/Pool created as a draft/);
  });
});
