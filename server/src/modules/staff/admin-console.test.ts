import { describe, expect, it } from 'vitest';
import { ADMIN_ME, openConsole, type FakeServer, type Reply } from '../../test/console.js';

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
      'GET /admin/withdrawals': [200, { rows: [], total: 0, page: 1, page_size: 25 }],
    }), { hash: '#daily' });
    await ui.click(ui.button('Replace'));
    await ui.click(ui.button('Replace', ui.document.querySelector('.dialog')!));
    expect(ui.toasts()[0]).toMatch(/can't be replaced: players may already have played/);
    expect(ui.toasts()[0]).not.toContain('daily_locked');
  });

  it('says which field is wrong when the server refuses a form', async () => {
    const ui = await openConsole(server({
      'GET /admin/sponsors': [200, { rows: [], total: 0, page: 1, page_size: 25 }],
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
      'GET /admin/sponsors': () => [200, { rows: sponsors, total: sponsors.length, page: 1, page_size: 25 }],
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
      'GET /admin/sponsors': [200, { rows: [SPONSOR], total: 1, page: 1, page_size: 25 }],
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
      'GET /admin/sponsors': [200, { rows: [], total: 0, page: 1, page_size: 25 }],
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

  it('approving asks first, and a double tap on the confirm sends one request', async () => {
    let posts = 0;
    const ui = await openConsole(server({
      'GET /admin/withdrawals': [200, { rows: [{ id: 'w1', user_id: '43850643-d587-40aa-8ce5-8e022e57796e', method: 'airtime', amount_rp: 400, amount_kobo: 40000, status: 'in_review', reason: null, hold_until: null, created_at: '2026-11-10T21:31:59Z', account_last4: '2347' }], total: 1, page: 1, page_size: 25 }],
      'POST /admin/withdrawals/w1/review': async () => {
        posts += 1;
        await new Promise((resolve) => setTimeout(resolve, 5));
        return [200, { id: 'w1', status: 'approved' }];
      },
    }), { hash: '#withdrawals' });
    await ui.click(ui.button('Approve'));
    const dialog = ui.document.querySelector('.dialog')!;
    expect(dialog.textContent).toContain('Approve 400 RP (₦400.00)?');
    expect(dialog.textContent).toContain('the sign-up phone ••2347');
    const confirm = ui.button('Approve', dialog)!;
    confirm.click();
    confirm.click();
    await ui.settle();
    await new Promise((resolve) => setTimeout(resolve, 10));
    await ui.settle();
    expect(posts).toBe(1);
    expect(ui.toasts()).toContain('Withdrawal approved.');
  });

  it('a reject asks for a reason in a box, not a browser pop-up', async () => {
    const ui = await openConsole(server({
      'GET /admin/withdrawals': [200, { rows: [{ id: 'w1', user_id: '43850643-d587-40aa-8ce5-8e022e57796e', method: 'airtime', amount_rp: 400, amount_kobo: 40000, status: 'in_review', reason: null, hold_until: null, created_at: '2026-11-10T21:31:59Z', account_last4: '2347' }], total: 1, page: 1, page_size: 25 }],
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
      'GET /admin/prize-pools': [200, { rows: [], total: 0, page: 1, page_size: 25 }],
      'GET /admin/sponsors': [200, { rows: [SPONSOR], total: 1, page: 1, page_size: 25 }],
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
    await ui.submit(ui.document.querySelector('[name="title"]')!.closest('form'));
    expect(ui.toasts()).toEqual(['The rules need at least 10 characters, so players know how to win.']);
    ui.fill('[name="rules"]', 'Best single round this week counts.');
    ui.fill('[name="period_end"]', '2026-11-10T22:00');
    await ui.submit(ui.document.querySelector('[name="title"]')!.closest('form'));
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
    await ui.submit(ui.document.querySelector('[name="title"]')!.closest('form'));
    const sent = ui.calls.find((c) => c.method === 'POST')!.body as Record<string, unknown>;
    expect(sent).toMatchObject({
      sponsor_id: SPONSOR.id, period_start: '2026-11-10T23:20:00.000Z', period_end: '2026-11-17T23:20:00.000Z',
      winners_count: 3, payout_split: [5000, 3000, 2000],
    });
    expect(ui.toasts()[0]).toMatch(/Pool created as a draft/);
  });
});

describe('step 2: overview', () => {
  const base = {
    country: 'NG', players_today: 42, new_players_today: 5, rounds_today: 310, daily_today: 37, rp_given_today: 1250,
    withdrawals_waiting: 0, oldest_waiting_at: null, paid_today: 3, paid_today_kobo: 450000, open_risk_flags: 0, pending_adjustments: 0,
    month: { adIncomeKobo: 15000000, sponsorKobo: 0, payoutsKobo: 3000000, limitKobo: 6000000, pct: 40 },
    limit_used_pct: 50, live_pools: 1,
    pools_ending: [{ id: '22222222-2222-4222-8222-222222222222', title: 'Weekly prize', sponsor: 'Indomie', total_rp: 50000, period_end: '2026-11-15T22:59:00Z' }],
  };

  it('is the first page, with today\'s figures and the 40% limit', async () => {
    const ui = await openConsole(server({ 'GET /admin/overview': [200, base] }));
    expect(ui.document.querySelector('h1')!.textContent).toBe('Overview');
    expect(ui.document.querySelector('nav a')!.textContent).toBe('Overview');
    const text = ui.text();
    expect(text).toContain('Players today42');
    expect(text).toContain('5 new · 310 rounds · 37 Daily Puzzles');
    expect(text).toContain('RP given out today1,250');
    expect(text).toContain('₦4,500.00');
    expect(text).toContain('50% used');
    expect(ui.document.querySelector('.meter')!.className).toBe('meter ok');
    expect(ui.document.querySelector('.meter .fill')!.className).toBe('fill w50');
    expect(text).toContain('Nothing needs a person right now.');
    expect(text).toContain('Weekly prize');
  });

  it('lists what needs attention, with links, and warns about the limit', async () => {
    const ui = await openConsole(server({
      'GET /admin/overview': [200, {
        ...base, withdrawals_waiting: 2, oldest_waiting_at: new Date(Date.now() - 3 * 3600_000).toISOString(),
        pending_adjustments: 1, open_risk_flags: 4, limit_used_pct: 120,
      }],
    }));
    const items = [...ui.document.querySelectorAll('.attention li')].map((li) => li.textContent);
    expect(items).toEqual([
      '2 withdrawals waiting for review · oldest 3 h',
      '1 large adjustment needs a second admin',
      '4 open risk flags · see Risk review',
      'Payouts are over the 40% limit: new approvals are held',
    ]);
    expect(ui.document.querySelector('.attention a')!.getAttribute('href')).toBe('#withdrawals?status=in_review');
    expect(ui.document.querySelector('.meter')!.className).toBe('meter over');
  });

  it('explains a ₦0 limit when no ad income is entered', async () => {
    const ui = await openConsole(server({ 'GET /admin/overview': [200, { ...base, limit_used_pct: null, withdrawals_waiting: 1, oldest_waiting_at: new Date().toISOString() }] }));
    expect(ui.text()).toContain('No ad income entered this month, so the limit is ₦0.');
    expect(ui.text()).toContain('every approval will be held');
  });
});

describe('step 3: tables', () => {
  const W = (n: number, extra: object = {}) => ({
    id: `${n}${n}${n}${n}${n}${n}${n}${n}-1111-4111-8111-111111111111`, user_id: '43850643-d587-40aa-8ce5-8e022e57796e', method: 'airtime',
    amount_rp: 100 * n, amount_kobo: 10000 * n, status: 'paid', reason: null, hold_until: null, created_at: '2026-11-10T21:31:59Z', account_last4: '2347', ...extra,
  });
  const withdrawals = server({
    'GET /admin/withdrawals': (_b, path) => [200, path.includes('status=failed')
      ? { rows: [], total: 0, page: 1, page_size: 25 }
      : { rows: [W(1), W(2)], total: 60, page: path.includes('page=2') ? 2 : 1, page_size: 25 }],
  });

  it('filters, dates, sorting and pages go into the address bar and the request', async () => {
    const ui = await openConsole(withdrawals, { hash: '#withdrawals' });
    const status = ui.document.querySelector('select[name="status"]') as HTMLSelectElement;
    status.value = 'paid';
    status.dispatchEvent(new ui.window.Event('change'));
    await ui.settle();
    expect(ui.window.location.hash).toBe('#withdrawals?status=paid');
    expect(ui.calls.at(-1)!.path).toBe('/admin/withdrawals?status=paid');

    const from = ui.document.querySelector('input[name="from"]') as HTMLInputElement;
    from.value = '2026-11-01';
    from.dispatchEvent(new ui.window.Event('change'));
    await ui.settle();
    expect(ui.calls.at(-1)!.path).toBe('/admin/withdrawals?from=2026-11-01&status=paid');

    const amount = [...ui.document.querySelectorAll('th button.sort')].find((b) => b.textContent!.startsWith('RP'))!;
    await ui.click(amount);
    expect(ui.window.location.hash).toContain('sort=amount&dir=desc');
    await ui.click([...ui.document.querySelectorAll('th button.sort')].find((b) => b.textContent!.startsWith('RP'))!);
    expect(ui.window.location.hash).toContain('sort=amount&dir=asc');
    expect(ui.document.querySelector('th[aria-sort="ascending"]')!.textContent).toContain('RP');

    expect(ui.text()).toContain('Showing 1–25 of 60');
    await ui.click(ui.button('Next'));
    expect(ui.window.location.hash).toContain('page=2');
    expect(ui.text()).toContain('Page 2 of 3');
  });

  it('says what to do when filters find nothing, and Clear filters resets them', async () => {
    const ui = await openConsole(withdrawals, { hash: '#withdrawals?status=failed' });
    expect(ui.text()).toContain('No withdrawals match these filters.');
    await ui.click(ui.button('Clear filters'));
    expect(ui.window.location.hash).toBe('#withdrawals');
    expect(ui.document.querySelectorAll('main tbody tr').length).toBe(2);
  });

  it('short lists (staff) search, filter and sort in the browser', async () => {
    const staff = [
      { id: 'a', email: 'zara@globerush.test', role: 'viewer', status: 'active', last_login_at: null },
      { id: 'b', email: 'ade@globerush.test', role: 'admin', status: 'disabled', last_login_at: '2026-11-09T10:00:00Z' },
      { id: 'c', email: ADMIN_EMAIL, role: 'admin', status: 'active', last_login_at: '2026-11-10T10:00:00Z' },
    ];
    const ui = await openConsole(server({ 'GET /admin/staff': [200, staff] }), { hash: '#staff' });
    const emails = () => [...ui.document.querySelectorAll('main tbody tr td:first-child')].map((td) => td.textContent);
    expect(emails()).toEqual(['ade@globerush.test', ADMIN_EMAIL, 'zara@globerush.test']);
    await ui.go('#staff?role=admin&status=active');
    expect(emails()).toEqual([ADMIN_EMAIL]);
    await ui.go('#staff?q=zara');
    expect(emails()).toEqual(['zara@globerush.test']);
    await ui.go('#staff?q=nobody');
    expect(ui.text()).toContain('Nothing matches these filters.');
  });
});

const ADMIN_EMAIL = 'admin@test.globerush';

const RISK_OK = { score: 0, state: 'ok', strong: 0, network: 0, parts: [], thresholds: { hold: 40, pause: 70, network_cap: 15 }, flags: [], withheld: [], withheld_pending_rp: 0, changes: [] };

describe('step 4: detail pages and idle sign-out', () => {
  const PLAYER = '43850643-d587-40aa-8ce5-8e022e57796e';
  const record = {
    user: { id: PLAYER, name: 'Player 4821', display_name: null, country: 'NG', status: 'active', wallet_frozen_at: null, created_at: '2026-11-09T10:00:00Z', phone_last4: '2347', is_adult: true, last_active: '2026-11-10T21:00:00Z', rounds: 12, daily_puzzles: 2 },
    balances: { rp: { available: 2600, pending: 15 }, xp: { available: 840, pending: 0 } },
    ledger: [], risk_flags: [], withdrawals: [], destinations: [], referrals: [],
    devices: [{ device: 'a1b2c3d4e5', integrity_verdict: null, first_seen: '2026-11-09T10:00:00Z', last_seen: '2026-11-10T21:00:00Z', other_accounts: 2 }],
    freeze_history: [{ action: 'freeze_wallet', actor: 'staff:ops@globerush.test', reason: 'Checking activity', at: '2026-11-10T22:00:00Z' }],
    notes: [{ id: 'n1', body: 'Called the player.', created_at: '2026-11-10T22:05:00Z', staff: 'ops@globerush.test' }],
  };
  const ledger = { rows: [{ id: 'l1', currency: 'RP', amount: -400, reason: 'withdrawal', available_at: '2026-11-10T21:31:59Z', created_at: '2026-11-10T21:31:59Z' }], total: 1, page: 1, page_size: 25 };

  it('the player page shows profile, balances, notes, freeze history, devices and a paged ledger', async () => {
    const ui = await openConsole(server({
      [`GET /admin/users/${PLAYER}`]: [200, record],
      [`GET /admin/users/${PLAYER}/ledger`]: [200, ledger],
      [`GET /admin/users/${PLAYER}/risk`]: [200, RISK_OK],
      [`POST /admin/users/${PLAYER}/notes`]: [201, { id: 'n2' }],
    }), { hash: `#users/${PLAYER}` });
    const text = ui.text();
    expect(ui.document.querySelector('h1')!.textContent).toBe('Player 4821');
    expect(text).toContain('RP available2,600');
    expect(text).toContain('•••• 2347');
    expect(text).toContain('Called the player.');
    expect(text).toContain('Checking activity');
    expect(text).toContain('1 of these devices was also used by other accounts');
    expect(text).toContain('-400');
    expect(ui.calls.some((c) => c.path === `/admin/users/${PLAYER}/ledger`)).toBe(true);
    ui.fill('textarea[name="body"]', '  Confirmed the payout account.  ');
    await ui.submit(ui.document.querySelector('textarea[name="body"]')!.closest('form'));
    expect(ui.calls.find((c) => c.method === 'POST')!.body).toEqual({ body: 'Confirmed the payout account.' });
    expect(ui.toasts()).toContain('Note added.');
  });

  it('a prize pool shows the live leaderboard before settling and the winners after', async () => {
    const pool = { id: 'p1', title: 'Weekly prize', sponsor: 'Indomie', mode: 'quick', rules: 'Best single round counts.', period_start: '2026-11-09T00:00:00Z', period_end: '2099-11-15T22:59:00Z', total_rp: 1000, winners_count: 3, prizes: [500, 300, 200], status: 'live' };
    const live = await openConsole(server({
      'GET /admin/prize-pools/p1/preview': [200, { ...pool, standings: [{ rank: 1, user_id: PLAYER, score: 2140, reached_at: '2026-11-10T10:00:00Z', prize_rp: 500 }], winners: [], credited_rp: 0 }],
    }), { hash: '#pools/p1' });
    expect(live.text()).toContain('Live leaderboard');
    expect(live.text()).toContain('What each place would win if the pool ended now');
    expect(live.button('Settle now')).toBeNull(); // not ended yet
    const settled = await openConsole(server({
      'GET /admin/prize-pools/p1/preview': [200, { ...pool, status: 'settled', period_end: '2026-11-10T00:00:00Z', standings: [], winners: [{ rank: 1, user_id: PLAYER, score: 2140, reached_at: '2026-11-10T10:00:00Z', rp_amount: 500, credited_at: '2026-11-10T23:00:00Z' }], credited_rp: 500 }],
    }), { hash: '#pools/p1' });
    expect(settled.text()).toContain('Winners');
    expect(settled.text()).toContain('500 RP');
    expect(settled.text()).not.toContain('Live leaderboard');
  });

  it('a sponsor page lists payments, pools and campaigns', async () => {
    const ui = await openConsole(server({
      'GET /admin/sponsors/s1': [200, {
        sponsor: { id: 's1', name: 'Indomie', contact: 'ads@example.com', created_at: '2026-11-01T10:00:00Z' },
        campaigns: [], payments: [{ id: 'm1', amount_kobo: 5000000, received_on: '2026-11-01', reference: 'TRF-1', entered_by: 'ops@globerush.test' }],
        paid_kobo: 5000000, pools: [{ id: 'p1', title: 'Weekly prize', mode: 'quick', status: 'live', total_rp: 1000, period_end: '2026-11-15T22:59:00Z' }],
      }],
    }), { hash: '#sponsors/s1' });
    expect(ui.text()).toContain('Paid to us₦50,000.00');
    expect(ui.text()).toContain('TRF-1');
    expect(ui.document.querySelector('a[href="#pools/p1"]')).not.toBeNull();
  });

  it('changing a staff role asks first, and putting it back cancels', async () => {
    const staff = [{ id: 'z', email: 'zara@globerush.test', role: 'viewer', status: 'active', last_login_at: null }];
    const ui = await openConsole(server({ 'GET /admin/staff': [200, staff], 'POST /admin/staff/z/role': [200, { id: 'z', role: 'reviewer' }] }), { hash: '#staff' });
    const select = ui.document.querySelector('select[aria-label="Role for zara@globerush.test"]') as HTMLSelectElement;
    select.value = 'reviewer';
    select.dispatchEvent(new ui.window.Event('change'));
    await ui.settle();
    expect(ui.document.querySelector('.dialog')!.textContent).toContain('Make zara@globerush.test a reviewer?');
    await ui.click(ui.button('Change role'));
    expect(ui.calls.find((c) => c.method === 'POST')!.body).toEqual({ role: 'reviewer' });
    expect(ui.toasts()).toContain('zara@globerush.test is now a reviewer.');
  });

  it('warns a minute before the 15-minute sign-out, and signs out at 15', async () => {
    let now = Date.parse('2026-11-10T22:00:00Z');
    const ui = await openConsole(server({ 'GET /admin/overview': [500, null] }), { now });
    const tick = async (ms: number) => {
      now += ms;
      ui.window.eval(`Date.now = () => ${now}; checkIdle();`);
      await ui.settle();
    };
    await tick(13 * 60_000);
    expect(ui.document.getElementById('idle-warning')).toBeNull();
    await tick(60_000 + 5_000);
    expect(ui.document.getElementById('idle-warning')!.textContent).toContain('signed out in about');
    await tick(60_000);
    expect(ui.document.getElementById('idle-warning')).toBeNull();
    expect(ui.document.querySelector('h1')!.textContent).toBe('Sign in');
    expect(ui.toasts()).toContain('You were signed out after 15 minutes without activity.');
  });
});

describe('step 5: exports', () => {
  const users = { rows: [user(1)], total: 1, page: 1, page_size: 25 };

  it('admins export the filtered list as CSV or Excel and are told how many rows', async () => {
    const ui = await openConsole(server({
      'GET /admin/users': [200, users],
      'GET /admin/export/players': (_b, path) => [200, 'file', {
        'x-export-rows': '1',
        'content-disposition': `attachment; filename="globe-rush-players-2026-11-10.${path.includes('format=csv') ? 'csv' : 'xlsx'}"`,
      }],
    }), { hash: '#users?q=5311&age=adult' });
    await ui.click(ui.button('Export CSV'));
    expect(ui.calls.at(-1)!.path).toBe('/admin/export/players?q=5311&age=adult&format=csv');
    expect(ui.downloads).toEqual(['globe-rush-players-2026-11-10.csv']);
    expect(ui.toasts().at(-1)).toBe('Exported 1 row as CSV. Phone and account numbers show only their last 4 digits.');
    await ui.click(ui.button('Export Excel'));
    expect(ui.calls.at(-1)!.path).toBe('/admin/export/players?q=5311&age=adult&format=xlsx');
    expect(ui.downloads.at(-1)).toBe('globe-rush-players-2026-11-10.xlsx');
  });

  it('reviewers and viewers see no export buttons', async () => {
    const ui = await openConsole(server({ 'GET /admin/users': [200, users] }), { hash: '#users', me: { ...ADMIN_ME_BASE, role: 'reviewer' } });
    expect(ui.button('Export CSV')).toBeNull();
  });

  it('a refused export says why', async () => {
    const ui = await openConsole(server({ 'GET /admin/users': [200, users], 'GET /admin/export/players': [403, { error: 'forbidden' }] }), { hash: '#users' });
    await ui.click(ui.button('Export CSV'));
    expect(ui.toasts().at(-1)).toBe('Your role is not allowed to do this. Ask an admin.');
    expect(ui.downloads).toEqual([]);
  });
});

const ADMIN_ME_BASE = { id: '00000000-0000-4000-8000-000000000001', email: 'admin@test.globerush', csrf: 'csrf' };

describe('step 6: phone width and confirmations', () => {
  it('the menu button opens and closes the page list, and closes after choosing a page', async () => {
    const ui = await openConsole(server({ 'GET /admin/overview': [500, null], 'GET /admin/withdrawals': [200, { rows: [], total: 0, page: 1, page_size: 25 }] }));
    const menu = ui.document.getElementById('menu')!;
    const navEl = ui.document.getElementById('nav')!;
    expect(menu.hidden).toBe(false);
    await ui.click(menu);
    expect(navEl.classList.contains('open')).toBe(true);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    await ui.go('#withdrawals');
    expect(navEl.classList.contains('open')).toBe(false);
    expect(menu.textContent).toBe('Menu');
  });

  it('the menu button is hidden on the sign-in screen', async () => {
    const ui = await openConsole(async () => [401, { error: 'unauthorized' }], { me: undefined });
    ui.window.eval('showLogin()');
    await ui.settle();
    expect(ui.document.getElementById('menu')!.hidden).toBe(true);
  });

  it('Cancel in a confirmation box sends nothing', async () => {
    const ui = await openConsole(server({
      'GET /admin/withdrawals': [200, { rows: [{ id: 'w1', user_id: '43850643-d587-40aa-8ce5-8e022e57796e', method: 'airtime', amount_rp: 400, amount_kobo: 40000, status: 'in_review', reason: null, hold_until: null, created_at: '2026-11-10T21:31:59Z', account_last4: '2347' }], total: 1, page: 1, page_size: 25 }],
    }), { hash: '#withdrawals' });
    await ui.click(ui.button('Approve'));
    await ui.click(ui.button('Cancel', ui.document.querySelector('.dialog')!));
    expect(ui.document.querySelector('.dialog')).toBeNull();
    expect(ui.calls.some((c) => c.method === 'POST')).toBe(false);
  });
});

describe('passwords in the console', () => {
  it('a temporary password leads straight to "Choose a new password", with the rules shown', async () => {
    let changed = false;
    const ui = await openConsole(server({
      'POST /admin/auth/password': () => {
        changed = true;
        return [200, { changed: true }];
      },
      'GET /admin/overview': [500, null],
    }), { me: { ...ADMIN_ME_BASE, role: 'admin', must_change_password: true } });
    expect(ui.document.querySelector('h1')!.textContent).toBe('Choose a new password');
    expect(ui.document.getElementById('nav')!.hidden).toBe(true);
    expect(ui.text()).toContain('At least 12 characters.');
    const form = ui.document.querySelector('main form')!;
    const fill = (name: string, value: string) => { (form.querySelector(`[name="${name}"]`) as HTMLInputElement).value = value; };
    fill('current_password', 'temporary-password-123');
    fill('new_password', 'short');
    fill('confirm', 'short');
    fill('code', '123456');
    await ui.submit(form);
    expect(ui.toasts().at(-1)).toBe('The new password needs at least 12 characters.');
    fill('new_password', 'Mango-Lagoon-Kettle-42');
    fill('confirm', 'Mango-Lagoon-Kettle-41');
    await ui.submit(form);
    expect(ui.toasts().at(-1)).toBe('The two new passwords are not the same.');
    expect(changed).toBe(false);
    fill('confirm', 'Mango-Lagoon-Kettle-42');
    await ui.submit(form);
    expect(ui.calls.find((c) => c.path === '/admin/auth/password')!.body).toEqual({ current_password: 'temporary-password-123', new_password: 'Mango-Lagoon-Kettle-42', code: '123456' });
    expect(ui.toasts()).toContain('Password changed. Any other place you were signed in has been signed out.');
  });

  it('server rules come back in plain words', async () => {
    const ui = await openConsole(server({ 'POST /admin/auth/password': [400, { error: 'password_too_common' }] }), { hash: '#password' });
    expect(ui.document.querySelector('h1')!.textContent).toBe('Change password');
    const form = ui.document.querySelector('main form')!;
    for (const [name, value] of [['current_password', 'old-password-123'], ['new_password', 'Password1234!'], ['confirm', 'Password1234!'], ['code', '654321']]) {
      (form.querySelector(`[name="${name}"]`) as HTMLInputElement).value = value!;
    }
    await ui.submit(form);
    expect(ui.toasts().at(-1)).toBe('That password is too common or too easy to guess. Try a few unrelated words with a number.');
  });

  it('a "password change required" reply anywhere opens the change screen', async () => {
    const ui = await openConsole(server({ 'GET /admin/overview': [403, { error: 'password_change_required' }] }));
    await ui.settle();
    expect(ui.document.querySelector('h1')!.textContent).toBe('Choose a new password');
  });

  it('an admin resets someone else\'s password or 2FA; the details show once on screen, never in a message', async () => {
    const staff = [
      { id: 'z', email: 'zara@globerush.test', role: 'viewer', status: 'active', last_login_at: null, must_change_password: false, password_changed_at: '2026-11-01T10:00:00Z' },
      { id: 'me', email: ADMIN_EMAIL, role: 'admin', status: 'active', last_login_at: null, must_change_password: false, password_changed_at: null },
    ];
    const ui = await openConsole(server({
      'GET /admin/staff': [200, staff],
      'POST /admin/staff/z/reset-password': [200, { id: 'z', email: 'zara@globerush.test', password: 'TEMP-zX81-very-secret' }],
      'POST /admin/staff/z/reset-2fa': [200, { id: 'z', email: 'zara@globerush.test', password: 'TEMP-2fa-secret-99', totp_secret: 'NEWKEYABC', otpauth_url: 'otpauth://totp/x?secret=NEWKEYABC' }],
    }), { hash: '#staff' });
    const ownRow = [...ui.document.querySelectorAll('main tbody tr')].find((tr) => tr.textContent!.includes(ADMIN_EMAIL))!;
    expect(ownRow.querySelector('button')).toBeNull();
    expect(ownRow.textContent).toContain('Change your password');
    await ui.click(ui.button('Reset password'));
    expect(ui.document.querySelector('.dialog')!.textContent).toContain("Reset zara@globerush.test's password?");
    await ui.click(ui.button('Reset password', ui.document.querySelector('.dialog')!));
    expect(ui.text()).toContain('TEMP-zX81-very-secret');
    expect(ui.toasts().join(' ')).not.toContain('TEMP-');
    await ui.click(ui.button('Reset 2FA'));
    await ui.click(ui.button('Reset authenticator', ui.document.querySelector('.dialog')!));
    expect(ui.text()).toContain('NEWKEYABC');
    expect(ui.toasts().join(' ')).not.toMatch(/TEMP-|NEWKEY/);
    await ui.click(ui.button('Done, hide this'));
    expect(ui.text()).not.toContain('NEWKEYABC');
  });
});

describe('M6: risk review in the console', () => {
  const PLAYER = '43850643-d587-40aa-8ce5-8e022e57796e';
  const paused = {
    score: 80, state: 'pause', strong: 80, network: 0,
    parts: [{ signal: 'device_farm', weight: 45, flags: 1, network: false }, { signal: 'robotic_timing', weight: 35, flags: 1, network: false }],
    thresholds: { hold: 40, pause: 70, network_cap: 15 },
    flags: [{ id: 'f1', signal: 'device_farm', reasons: ['5 accounts sign in on the same device.'], created_at: '2026-11-11T10:00:00Z', resolved_at: null }],
    withheld: [{ id: 'w1', amount: 120, reason: 'round', status: 'pending', created_at: '2026-11-11T10:05:00Z' }],
    withheld_pending_rp: 120, changes: [],
  };
  const record = {
    user: { id: PLAYER, name: 'Player 4821', display_name: null, country: 'NG', status: 'active', wallet_frozen_at: null, created_at: '2026-11-09T10:00:00Z', phone_last4: '2347', is_adult: true, last_active: null, rounds: 3, daily_puzzles: 0 },
    balances: { rp: { available: 0, pending: 0 }, xp: { available: 10, pending: 0 } },
    ledger: [], risk_flags: [], withdrawals: [], destinations: [], referrals: [], devices: [], freeze_history: [], notes: [],
  };

  it('lists players to review, highest score first, saying nobody is banned automatically', async () => {
    const ui = await openConsole(server({
      'GET /admin/risk': [200, { rows: [{ id: PLAYER, name: 'Player 4821', risk_score: 80, risk_state: 'pause', signals: ['device_farm', 'robotic_timing'], open_flags: 2, withheld_rp: 120, last_flagged: '2026-11-11T10:00:00Z' }], total: 1, page: 1, page_size: 25 }],
    }), { hash: '#risk' });
    expect(ui.text()).toContain('nobody is banned automatically');
    const row = ui.document.querySelector('main tbody tr')!.textContent!;
    expect(row).toContain('80');
    expect(row).toContain('paused');
    expect(row).toContain('Device farm (many accounts on one device) · Robotic timing');
  });

  it('the player page shows the score, the reasons and Clear; clearing pays the withheld RP', async () => {
    const ui = await openConsole(server({
      [`GET /admin/users/${PLAYER}`]: [200, record],
      [`GET /admin/users/${PLAYER}/ledger`]: [200, { rows: [], total: 0, page: 1, page_size: 25 }],
      [`GET /admin/users/${PLAYER}/risk`]: [200, paused],
      [`POST /admin/users/${PLAYER}/risk/clear`]: [200, { flags_resolved: 1, withheld_credited_rp: 120, score: 0, state: 'ok' }],
    }), { hash: `#users/${PLAYER}` });
    const text = ui.text();
    expect(text).toContain('Earning paused');
    expect(text).toContain('5 accounts sign in on the same device.');
    expect(text).toContain('+45');
    await ui.click(ui.button('Clear player'));
    const dialog = ui.document.querySelector('.dialog')!;
    expect(dialog.textContent).toContain('120 withheld RP is credited to them');
    (dialog.querySelector('input[name="reason"]') as HTMLInputElement).value = 'Checked: family on one phone.';
    await ui.submit(dialog);
    expect(ui.calls.find((c) => c.method === 'POST')!.body).toEqual({ reason: 'Checked: family on one phone.' });
    expect(ui.toasts()).toContain('Cleared. 120 withheld RP credited (pending 24 hours).');
  });

  it('only admins see Drop withheld RP', async () => {
    const routes = server({
      [`GET /admin/users/${PLAYER}`]: [200, record],
      [`GET /admin/users/${PLAYER}/ledger`]: [200, { rows: [], total: 0, page: 1, page_size: 25 }],
      [`GET /admin/users/${PLAYER}/risk`]: [200, paused],
    });
    const asReviewer = await openConsole(routes, { hash: `#users/${PLAYER}`, me: { ...ADMIN_ME_BASE, role: 'reviewer' } });
    expect(asReviewer.button('Clear player')).not.toBeNull();
    expect(asReviewer.button('Drop withheld RP')).toBeNull();
    const asAdmin = await openConsole(routes, { hash: `#users/${PLAYER}` });
    expect(asAdmin.button('Drop withheld RP')).not.toBeNull();
  });
});

describe('Metrics page (M7b step 6)', () => {
  const metrics = {
    country: 'NG', timezone: 'Africa/Lagos', from: '2026-10-11', to: '2026-11-10',
    totals: {
      ad_income_kobo: 1000000, sponsor_kobo: 500000, payout_ratio_bp: 4500, payouts_kobo: 450000,
      ad_income_per_active_day_kobo: 2500, rewarded_views_per_active_day_x100: 150, referral_qualified_bp: 2500,
      referral_blocked_bp: 500, d1_bp: 4200, d30_bp: null, d30_never_withdrew_bp: null, ad_free_pass: 'not_in_v1',
    },
    days: [{ day: '2026-11-10', active_players: 42, new_players: 5, rounds: 310, rewarded_views: 63, rp_earned: 1250,
      ad_income_kobo: 1000000, sponsor_kobo: 0, payouts_kobo: 450000, ad_income_per_active_kobo: 23810,
      referrals_joined: 4, referrals_qualified: 1, referrals_blocked: 0 }],
    cohorts: [{ cohort: '2026-11-01', players: 12, d1: 5, d7: 3, d30: 0, never_withdrew: 12, d30_never_withdrew: 0, d30_complete: false }],
  };

  it('shows the targets, each day and return by sign-up day, and warns over 40%', async () => {
    const ui = await openConsole(server({ 'GET /admin/metrics': [200, metrics] }), { hash: '#metrics' });
    const text = ui.text();
    expect(ui.document.querySelector('h1')!.textContent).toBe('Metrics');
    expect(text).toContain('Payout ratio (target 40% or less)45.0%');
    expect(text).toContain('Payouts are over 40% of ad income for these days.');
    expect(text).toContain('Ad-free passNot in v1');
    expect(text).toContain('Day 30 return—');
    expect(text).toContain('not yet');
    expect(ui.calls.some((c) => c.path.startsWith('/admin/metrics?country=NG'))).toBe(true);
  });

  it('the date range goes into the request', async () => {
    const ui = await openConsole(server({ 'GET /admin/metrics': [200, metrics] }), { hash: '#metrics?from=2026-11-01&to=2026-11-10' });
    expect(ui.calls.some((c) => c.path.includes('from=2026-11-01') && c.path.includes('to=2026-11-10'))).toBe(true);
  });
});

describe('staging login codes page', () => {
  const CODES = { window_minutes: 15, codes: [
    { phone: '0905•••9999', code: '333333', sent_at: '2026-11-12T11:59:50Z', expires_at: '2026-11-12T12:04:50Z' },
    { phone: '0803•••4521', code: '222222', sent_at: '2026-11-12T11:59:00Z', expires_at: '2026-11-12T12:04:00Z' },
  ] };
  const NOW = Date.parse('2026-11-12T12:00:00Z');

  it('is in the menu only when the server says the page exists', async () => {
    const without = await openConsole(server({ 'GET /admin/withdrawals': [200, { rows: [], total: 0, page: 1, page_size: 25 }] }), { hash: '#login-codes' });
    expect(without.document.getElementById('nav')!.textContent).not.toContain('Login codes');
    expect(without.calls.some((c) => c.path.includes('/staging/'))).toBe(false);

    const viewer = await openConsole(server({}), { me: { ...ADMIN_ME, role: 'viewer', login_codes: true }, hash: '#audit' });
    expect(viewer.document.getElementById('nav')!.textContent).not.toContain('Login codes');
  });

  it('lists codes newest first and refreshes every 10 seconds until you leave', async () => {
    let views = 0;
    let expired = false;
    const ui = await openConsole(server({
      'GET /admin/staging/login-codes': () => { views += 1; return [200, expired ? { ...CODES, codes: [] } : CODES]; },
      'GET /admin/audit': [200, { rows: [], total: 0, page: 1, page_size: 25 }],
    }), { me: { ...ADMIN_ME, role: 'reviewer', login_codes: true }, hash: '#audit', now: NOW });
    const timers: Array<{ run: () => void; ms: number }> = [];
    (ui.window as unknown as { setInterval: (f: () => void, ms: number) => number }).setInterval = (run, ms) => { timers.push({ run, ms }); return timers.length; };
    expect(ui.document.getElementById('nav')!.textContent).toContain('Login codes');
    await ui.go('#login-codes');
    const rows = [...ui.document.querySelectorAll('main tbody tr')].map((r) => r.textContent);
    expect(rows[0]).toContain('0905•••9999');
    expect(rows[1]).toContain('0803•••4521');
    expect(rows[1]).toContain('222222');
    const refresh = timers.filter((t) => t.ms === 10_000).at(-1)!;
    expired = true;
    refresh.run();
    await ui.settle();
    expect(ui.text()).toContain('No login codes in the last 15 minutes');
    await ui.go('#audit');
    const before = views;
    refresh.run();
    await ui.settle();
    expect(views).toBe(before); // left the page: no more requests
  });
});
