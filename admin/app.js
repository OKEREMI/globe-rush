// Globe Rush admin console (prompt 14). Plain JavaScript, no build step.
// Every value from the server is shown with textContent, never as HTML.
'use strict';

const state = { csrf: '', me: null };
const main = document.getElementById('main');
const nav = document.getElementById('nav');

/** Builds an element: h('td', { class: 'num' }, 'text', child). */
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

async function api(method, path, body) {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(method !== 'GET' ? { 'x-csrf-token': state.csrf } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (response.status === 401 && path !== '/admin/auth/login' && path !== '/admin/auth/code') {
    showLogin();
    throw new Error('Please sign in again.');
  }
  if (!response.ok) throw new Error((data && (data.error || data.message)) || `Error ${response.status}`);
  return data;
}

const naira = (kobo) => (kobo === null || kobo === undefined ? '—' : `₦${(Number(kobo) / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`);
const num = (value) => (value === null || value === undefined ? '—' : Number(value).toLocaleString('en-NG'));
const when = (value) => (value ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
/** Plain words for the codes the server stores. */
const LABELS = {
  risk_review: 'Open risk flag: check the player first',
  payout_limit: 'Over the 40% payout limit this month',
  payout_unclear: 'Provider unclear after 5 tries: check by hand',
  account_rejected: 'The bank refused the account',
  account_deleted: 'Player deleted their account',
  shared_payout_destination: 'Payout account used by another player',
  same_device_referral: 'Referral from the same device',
  shared_payout_referral: 'Referral sharing a payout account',
  self_referral: 'Tried to use their own invite code',
  prize_award: 'Prize',
  sponsor_view: 'Sponsor video',
  reversal: 'Returned (reversal)',
};
const label = (code) => (code ? LABELS[code] || String(code).replace(/_/g, ' ') : '');
const pill = (status) => h('span', { class: `pill ${status}` }, String(status).replace(/_/g, ' '));

function page(title, ...content) {
  main.replaceChildren(h('h1', {}, title), ...content);
}

function message(text, ok) {
  const el = h('div', { class: `msg ${ok ? 'ok' : 'err'}` }, text);
  main.prepend(el);
  setTimeout(() => el.remove(), 6000);
}

/** Runs an action, shows success or the error, then reloads the page. */
async function act(fn, done) {
  try {
    await fn();
    message(done, true);
    route();
  } catch (error) {
    message(error.message, false);
  }
}

function table(headers, rows) {
  return h(
    'table',
    {},
    h('thead', {}, h('tr', {}, headers.map((title) => h('th', { class: title.startsWith('#') ? 'num' : '' }, title.replace(/^#/, ''))))),
    h('tbody', {}, rows.length ? rows : h('tr', {}, h('td', { colspan: headers.length, class: 'muted' }, 'Nothing here.'))),
  );
}

function field(label, input) {
  return h('div', {}, h('label', {}, label), input);
}

function formValues(form) {
  return Object.fromEntries(new FormData(form).entries());
}

// ---------------------------------------------------------------- sign in

function showLogin() {
  nav.hidden = true;
  document.getElementById('who').textContent = '';
  const form = h(
    'form',
    {
      onsubmit: async (event) => {
        event.preventDefault();
        try {
          const result = await api('POST', '/admin/auth/login', formValues(form));
          state.csrf = result.csrf;
          showCode();
        } catch (error) {
          message(error.message === 'locked' ? 'Too many tries. Wait 15 minutes.' : 'Email or password is wrong.', false);
        }
      },
    },
    field('Email', h('input', { name: 'email', type: 'email', autocomplete: 'username', required: true })),
    field('Password', h('input', { name: 'password', type: 'password', autocomplete: 'current-password', required: true })),
    h('p', {}, h('button', { type: 'submit' }, 'Next')),
  );
  main.replaceChildren(h('div', { class: 'card narrow' }, h('h1', {}, 'Sign in'), form));
}

function showCode() {
  const form = h(
    'form',
    {
      onsubmit: async (event) => {
        event.preventDefault();
        try {
          const result = await api('POST', '/admin/auth/code', formValues(form));
          state.csrf = result.csrf;
          await start();
        } catch {
          message('That code did not work. Use the newest code from your authenticator app.', false);
        }
      },
    },
    h('p', { class: 'muted' }, 'Enter the 6-digit code from your authenticator app.'),
    field('Code', h('input', { name: 'code', inputmode: 'numeric', pattern: '[0-9]{6}', maxlength: 6, autocomplete: 'one-time-code', required: true })),
    h('p', {}, h('button', { type: 'submit' }, 'Sign in')),
  );
  main.replaceChildren(h('div', { class: 'card narrow' }, h('h1', {}, 'Authenticator code'), form));
}

// ---------------------------------------------------------------- pages

const pages = {
  withdrawals: { title: 'Withdrawals', role: 'viewer', render: withdrawalsPage },
  users: { title: 'Players', role: 'viewer', render: usersPage },
  pools: { title: 'Prize pools', role: 'viewer', render: poolsPage },
  sponsors: { title: 'Sponsors', role: 'viewer', render: sponsorsPage },
  finance: { title: 'Money in and out', role: 'viewer', render: financePage },
  adjustments: { title: 'Adjustments', role: 'viewer', render: adjustmentsPage },
  config: { title: 'Country config', role: 'viewer', render: configPage },
  daily: { title: 'Daily Puzzle', role: 'viewer', render: dailyPage },
  payouts: { title: 'Payout provider', role: 'viewer', render: providerPage },
  audit: { title: 'Audit log', role: 'viewer', render: auditPage },
  staff: { title: 'Staff', role: 'admin', render: staffPage },
};
const RANK = { viewer: 1, reviewer: 2, admin: 3 };
const can = (role) => state.me && RANK[state.me.role] >= RANK[role];

function drawNav(current) {
  nav.hidden = false;
  nav.replaceChildren(
    ...Object.entries(pages)
      .filter(([, p]) => can(p.role))
      .map(([key, p]) => h('a', { href: `#${key}`, class: key === current ? 'on' : '' }, p.title)),
    h('div', { class: 'sep' }),
    h('a', { href: '#', onclick: async (event) => { event.preventDefault(); await api('POST', '/admin/auth/logout'); showLogin(); } }, 'Sign out'),
  );
}

async function route() {
  const [key, arg] = location.hash.slice(1).split('/');
  const current = pages[key] ? key : 'withdrawals';
  drawNav(current);
  try {
    await pages[current].render(arg ? decodeURIComponent(arg) : undefined);
  } catch (error) {
    page(pages[current].title, h('div', { class: 'msg err' }, error.message));
  }
}

async function withdrawalsPage() {
  const status = new URLSearchParams(location.search).get('status') || '';
  const filter = h(
    'select',
    { onchange: (event) => { history.replaceState(null, '', `?status=${event.target.value}#withdrawals`); route(); } },
    ['', 'in_review', 'held', 'approved', 'sending', 'sent', 'paid', 'failed', 'rejected', 'cancelled'].map((s) =>
      h('option', { value: s, selected: s === status }, s ? s.replace(/_/g, ' ') : 'All'),
    ),
  );
  const rows = await api('GET', `/admin/withdrawals${status ? `?status=${status}` : ''}`);
  const review = (row, action) => {
    let reason;
    if (action !== 'approve') {
      reason = window.prompt(action === 'reject' ? 'Why reject? The player gets the points back.' : 'Why hold?');
      if (!reason) return;
    }
    act(() => api('POST', `/admin/withdrawals/${row.id}/review`, { action, ...(reason ? { reason } : {}) }), `Withdrawal ${action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'held'}.`);
  };
  page(
    'Withdrawals',
    h('div', { class: 'row filter' }, field('Show', filter)),
    table(
      ['Asked', 'Player', 'Method', 'To', '#RP', '#Naira', 'Status', 'Note', ''],
      rows.map((row) =>
        h(
          'tr',
          {},
          h('td', {}, when(row.created_at)),
          h('td', {}, h('a', { href: `#users/${row.user_id}` }, row.user_id.slice(0, 8))),
          h('td', {}, row.method),
          h('td', {}, row.method === 'bank' ? `${row.bank_name} ••${row.account_last4} · ${row.resolved_name}` : `Sign-up phone ••${row.account_last4}`),
          h('td', { class: 'num' }, num(row.amount_rp)),
          h('td', { class: 'num' }, naira(row.amount_kobo)),
          h('td', {}, pill(row.status)),
          h('td', {}, label(row.reason) || (row.hold_until && new Date(row.hold_until) > new Date() ? `First withdrawal: held until ${when(row.hold_until)}` : '')),
          h(
            'td',
            {},
            can('reviewer') && ['in_review', 'held'].includes(row.status)
              ? [
                  h('button', { class: 'small', onclick: () => review(row, 'approve') }, 'Approve'),
                  h('button', { class: 'small secondary', onclick: () => review(row, 'hold') }, 'Hold'),
                  h('button', { class: 'small danger', onclick: () => review(row, 'reject') }, 'Reject'),
                ]
              : '',
          ),
        ),
      ),
    ),
  );
}

async function usersPage(userId) {
  if (userId) return userRecordPage(userId);
  const form = h(
    'form',
    {
      onsubmit: async (event) => {
        event.preventDefault();
        const q = formValues(form).q;
        const rows = await api('GET', `/admin/users?q=${encodeURIComponent(q)}`);
        results.replaceChildren(
          table(
            ['Player', 'Name', 'Country', 'Status', 'Joined'],
            rows.map((u) =>
              h(
                'tr',
                {},
                h('td', {}, h('a', { href: `#users/${u.id}` }, u.id.slice(0, 8))),
                h('td', {}, u.display_name || '—'),
                h('td', {}, u.country),
                h('td', {}, pill(u.frozen ? 'frozen' : u.status)),
                h('td', {}, when(u.created_at)),
              ),
            ),
          ),
        );
      },
    },
    h('div', { class: 'row' }, field('Phone number, player id or name', h('input', { name: 'q', required: true })), h('button', { type: 'submit' }, 'Search')),
  );
  const results = h('div', {});
  page('Players', h('div', { class: 'card' }, form), results);
}

async function userRecordPage(userId) {
  const r = await api('GET', `/admin/users/${userId}`);
  const u = r.user;
  const reasonAct = (path, done) => {
    const reason = window.prompt('Reason (kept in the audit log)');
    if (reason) act(() => api('POST', path, { reason }), done);
  };
  const adjust = h(
    'form',
    {
      onsubmit: (event) => {
        event.preventDefault();
        const v = formValues(adjust);
        act(async () => {
          const result = await api('POST', '/admin/adjustments', { user_id: userId, amount_rp: Number(v.amount_rp), reason: v.reason });
          if (result.needs_second_admin) message('Large adjustment: waiting for a second admin.', true);
        }, 'Adjustment saved.');
      },
    },
    h('div', { class: 'row' },
      field('RP (use minus to take away)', h('input', { name: 'amount_rp', type: 'number', required: true })),
      field('Reason', h('input', { name: 'reason', required: true, minlength: 5 })),
      h('button', { type: 'submit' }, 'Adjust')),
  );
  page(
    `Player ${u.id.slice(0, 8)}`,
    h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('div', { class: 'k' }, 'Name'), h('div', { class: 'v' }, u.display_name || '—')),
      h('div', { class: 'stat' }, h('div', { class: 'k' }, 'Status'), h('div', { class: 'v' }, u.wallet_frozen_at ? 'Wallet frozen' : u.status)),
      h('div', { class: 'stat' }, h('div', { class: 'k' }, 'RP available / pending'), h('div', { class: 'v' }, `${num(r.balances.rp.available)} / ${num(r.balances.rp.pending)}`)),
      h('div', { class: 'stat' }, h('div', { class: 'k' }, 'Age'), h('div', { class: 'v' }, u.is_adult ? 'Adult' : 'Under 18')),
    ),
    can('reviewer')
      ? h('p', {},
          u.wallet_frozen_at
            ? h('button', { class: 'secondary', onclick: () => reasonAct(`/admin/users/${userId}/unfreeze`, 'Wallet unfrozen.') }, 'Unfreeze wallet')
            : h('button', { class: 'danger', onclick: () => reasonAct(`/admin/users/${userId}/freeze`, 'Wallet frozen.') }, 'Freeze wallet'))
      : '',
    can('admin') ? h('div', { class: 'card' }, h('h2', { class: 'flush' }, 'Manual adjustment'), adjust) : '',
    h('h2', {}, 'Risk flags'),
    table(['When', 'Signal', 'Resolved', ''], r.risk_flags.map((f) => h('tr', {},
      h('td', {}, when(f.created_at)), h('td', {}, label(f.signal)), h('td', {}, f.resolved_at ? `${f.resolved_by}, ${when(f.resolved_at)}` : 'Open'),
      h('td', {}, !f.resolved_at && can('reviewer') ? h('button', { class: 'small secondary', onclick: () => reasonAct(`/admin/risk-flags/${f.id}/resolve`, 'Flag resolved.') }, 'Resolve') : '')))),
    h('h2', {}, 'Withdrawals'),
    table(['Asked', 'Method', '#RP', '#Naira', 'Status'], r.withdrawals.map((w) => h('tr', {},
      h('td', {}, when(w.created_at)), h('td', {}, w.method), h('td', { class: 'num' }, num(w.amount_rp)), h('td', { class: 'num' }, naira(w.amount_kobo)), h('td', {}, pill(w.status))))),
    h('h2', {}, 'Payout accounts'),
    table(['Method', 'Account', 'Name at bank', 'Status'], r.destinations.map((d) => h('tr', {},
      h('td', {}, d.method), h('td', {}, d.bank_name ? `${d.bank_name} ••${d.account_last4}` : `••${d.account_last4 || ''}`), h('td', {}, d.resolved_name || '—'), h('td', {}, pill(d.status))))),
    h('h2', {}, 'Ledger (latest 100)'),
    table(['When', 'Currency', '#Amount', 'Reason', 'Available'], r.ledger.map((l) => h('tr', {},
      h('td', {}, when(l.created_at)), h('td', {}, l.currency), h('td', { class: 'num' }, num(l.amount)), h('td', {}, label(l.reason)), h('td', {}, when(l.available_at))))),
  );
}

async function poolsPage(poolId) {
  if (poolId) {
    const p = await api('GET', `/admin/prize-pools/${poolId}/preview`);
    return page(
      p.title,
      h('p', { class: 'muted' }, `${p.sponsor} · ${p.mode === 'daily' ? 'Daily Puzzle' : 'Quick Rounds'} · ${when(p.period_start)} to ${when(p.period_end)} · ${num(p.total_rp)} RP`),
      p.status === 'live' && can('admin') && new Date(p.period_end) <= new Date()
        ? h('p', {}, h('button', { onclick: () => act(() => api('POST', `/admin/prize-pools/${poolId}/settle`), 'Pool settled.') }, 'Settle now'))
        : '',
      table(['#Place', 'Player', '#Score', 'Reached', '#Prize RP'], p.standings.map((s) => h('tr', {},
        h('td', { class: 'num' }, s.rank), h('td', {}, h('a', { href: `#users/${s.user_id}` }, s.user_id.slice(0, 8))), h('td', { class: 'num' }, num(s.score)), h('td', {}, when(s.reached_at)), h('td', { class: 'num' }, num(s.prize_rp))))),
    );
  }
  const [pools, sponsors] = await Promise.all([api('GET', '/admin/prize-pools'), api('GET', '/admin/sponsor-campaigns')]);
  const sponsorNames = [...new Map(sponsors.campaigns.map((c) => [c.sponsor, c.sponsor])).keys()];
  const form = h(
    'form',
    {
      onsubmit: (event) => {
        event.preventDefault();
        const v = formValues(form);
        const split = v.split.split(',').map((s) => Math.round(Number(s.trim()) * 100));
        act(() => api('POST', '/admin/prize-pools', {
          sponsor_id: v.sponsor_id, country: v.country, mode: v.mode, title: v.title, rules: v.rules,
          period_start: new Date(v.period_start).toISOString(), period_end: new Date(v.period_end).toISOString(),
          total_rp: Number(v.total_rp), winners_count: split.length, payout_split: split,
        }), 'Pool created as a draft.');
      },
    },
    h('div', { class: 'row' },
      field('Sponsor id', h('input', { name: 'sponsor_id', required: true, placeholder: 'From the Sponsors page' })),
      field('Country', h('input', { name: 'country', value: 'NG', required: true })),
      field('Mode', h('select', { name: 'mode' }, h('option', { value: 'quick' }, 'Quick Rounds'), h('option', { value: 'daily' }, 'Daily Puzzle')))),
    field('Title', h('input', { name: 'title', required: true })),
    field('Rules shown to players', h('input', { name: 'rules', required: true, minlength: 10 })),
    h('div', { class: 'row' },
      field('Starts', h('input', { name: 'period_start', type: 'datetime-local', required: true })),
      field('Ends', h('input', { name: 'period_end', type: 'datetime-local', required: true })),
      field('Total RP', h('input', { name: 'total_rp', type: 'number', min: 1, required: true })),
      field('Split in % by place (e.g. 50, 30, 20)', h('input', { name: 'split', required: true }))),
    h('p', {}, h('button', { type: 'submit' }, 'Create draft')),
  );
  page(
    'Prize pools',
    table(['Title', 'Sponsor', 'Mode', 'Ends', '#Total RP', '#Winners', 'Status', ''], pools.map((p) => h('tr', {},
      h('td', {}, h('a', { href: `#pools/${p.id}` }, p.title)), h('td', {}, p.sponsor), h('td', {}, p.mode), h('td', {}, when(p.period_end)),
      h('td', { class: 'num' }, num(p.total_rp)), h('td', { class: 'num' }, p.winners_count), h('td', {}, pill(p.status)),
      h('td', {}, can('admin') && p.status === 'draft'
        ? [h('button', { class: 'small', onclick: () => act(() => api('POST', `/admin/prize-pools/${p.id}/status`, { status: 'live' }), 'Pool is live.') }, 'Publish'),
           h('button', { class: 'small danger', onclick: () => act(() => api('POST', `/admin/prize-pools/${p.id}/status`, { status: 'cancelled' }), 'Pool cancelled.') }, 'Cancel')]
        : '')))),
    can('admin') ? h('div', { class: 'card spaced' }, h('h2', { class: 'flush' }, 'New pool'), form) : '',
    sponsorNames.length ? h('p', { class: 'muted' }, `Sponsors with campaigns: ${sponsorNames.join(', ')}`) : '',
  );
}

async function sponsorsPage() {
  const report = await api('GET', '/admin/sponsor-campaigns');
  const form = h(
    'form',
    { onsubmit: (event) => { event.preventDefault(); act(async () => { const s = await api('POST', '/admin/sponsors', formValues(form)); message(`Sponsor id: ${s.id}`, true); }, 'Sponsor added.'); } },
    h('div', { class: 'row' }, field('Sponsor name', h('input', { name: 'name', required: true })), field('Contact', h('input', { name: 'contact' })), h('button', { type: 'submit' }, 'Add sponsor')),
  );
  page(
    'Sponsors',
    h('p', { class: 'muted' }, 'Direct sponsor videos stay off until the lawyer approves (flag sponsored_videos).'),
    table(['Sponsor', 'Placement', 'Status', '#Views used', '#Budget views', '#Billable', '#RP spent'], report.campaigns.map((c) => h('tr', {},
      h('td', {}, c.sponsor), h('td', {}, c.placement), h('td', {}, pill(c.status)), h('td', { class: 'num' }, num(c.views_used)),
      h('td', { class: 'num' }, num(c.budget_views)), h('td', { class: 'num' }, naira(c.billable_kobo)), h('td', { class: 'num' }, num(c.spent_rp))))),
    can('admin') ? h('div', { class: 'card spaced' }, form) : '',
  );
}

async function financePage() {
  const f = await api('GET', '/admin/finance?country=NG');
  const editor = h('div', {});
  const m = f.month;
  const over = m.payoutsKobo > m.limitKobo;
  const income = h(
    'form',
    {
      onsubmit: (event) => {
        event.preventDefault();
        const v = formValues(income);
        act(() => api('POST', '/admin/finance/ad-income', {
          day: v.day, network: 'admob', country: 'NG',
          amount_usd_micros: Math.round(Number(v.usd) * 1e6), usd_to_kobo: Math.round(Number(v.rate) * 100),
        }), 'Ad income saved.');
      },
    },
    h('div', { class: 'row' },
      field('Day', h('input', { name: 'day', type: 'date', required: true })),
      field('AdMob earnings (US$)', h('input', { name: 'usd', type: 'number', step: '0.01', min: 0, required: true })),
      field('Naira per US$ that day', h('input', { name: 'rate', type: 'number', step: '0.01', min: 1, required: true })),
      h('button', { type: 'submit' }, 'Save')),
    h('p', { class: 'muted' }, 'Each day can be added once. To fix a day, use Edit in the table below.'),
  );
  const sponsor = h(
    'form',
    {
      onsubmit: (event) => {
        event.preventDefault();
        const v = formValues(sponsor);
        act(() => api('POST', '/admin/finance/sponsor-payments', {
          sponsor_id: v.sponsor_id, amount_kobo: Math.round(Number(v.naira) * 100), received_on: v.received_on, reference: v.reference,
        }), 'Sponsor payment saved.');
      },
    },
    h('div', { class: 'row' },
      field('Sponsor id', h('input', { name: 'sponsor_id', required: true })),
      field('Amount (₦)', h('input', { name: 'naira', type: 'number', step: '0.01', min: 0.01, required: true })),
      field('Received on', h('input', { name: 'received_on', type: 'date', required: true })),
      field('Reference', h('input', { name: 'reference', required: true })),
      h('button', { type: 'submit' }, 'Save')),
  );
  page(
    'Money in and out',
    h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('div', { class: 'k' }, 'AdMob income this month'), h('div', { class: 'v' }, naira(m.adIncomeKobo))),
      h('div', { class: 'stat' }, h('div', { class: 'k' }, 'Sponsor money this month'), h('div', { class: 'v' }, naira(m.sponsorKobo))),
      h('div', { class: `stat ${over ? 'warn' : ''}` }, h('div', { class: 'k' }, `Payouts (limit ${m.pct}% of ad income)`), h('div', { class: 'v' }, `${naira(m.payoutsKobo)} of ${naira(m.limitKobo)}`)),
    ),
    over ? h('div', { class: 'msg err' }, 'Payouts are over the limit: new approvals are held automatically.') : '',
    can('admin') ? h('div', { class: 'card' }, h('h2', { class: 'flush' }, 'Add a day of AdMob income'), income) : '',
    can('admin') ? h('div', { class: 'card' }, h('h2', { class: 'flush' }, 'Add a sponsor payment'), sponsor) : '',
    h('h2', {}, 'Last 31 days'),
    editor,
    table(['Day', '#AdMob income', '#Sponsor money', '#Payouts paid', ''], f.days.map((d) => h('tr', {},
      h('td', {}, d.day), h('td', { class: 'num' }, naira(d.ad_income_kobo)), h('td', { class: 'num' }, naira(d.sponsor_kobo)), h('td', { class: 'num' }, naira(d.payouts_kobo)),
      h('td', {}, can('admin') && d.admob_usd_micros !== null
        ? h('button', { class: 'secondary small', onclick: () => editIncome(editor, d) }, 'Edit')
        : '')))),
  );
}

/** Corrects one day's AdMob figure; the reason goes in the audit log with the old and new figures. */
function editIncome(editor, d) {
  const form = h(
    'form',
    {
      onsubmit: (event) => {
        event.preventDefault();
        const v = formValues(form);
        act(() => api('POST', `/admin/finance/ad-income/${d.day}/edit`, {
          network: 'admob', country: 'NG',
          amount_usd_micros: Math.round(Number(v.usd) * 1e6), usd_to_kobo: Math.round(Number(v.rate) * 100),
          reason: v.reason,
        }), `Ad income for ${d.day} corrected.`);
      },
    },
    h('div', { class: 'row' },
      field('AdMob earnings (US$)', h('input', { name: 'usd', type: 'number', step: '0.01', min: 0, required: true, value: String(d.admob_usd_micros / 1e6) })),
      field('Naira per US$ that day', h('input', { name: 'rate', type: 'number', step: '0.01', min: 1, required: true, value: String(d.admob_usd_to_kobo / 100) }))),
    field('Reason for the change (kept in the audit log)', h('input', { name: 'reason', required: true, minlength: 5, maxlength: 300 })),
    h('p', { class: 'muted' }, 'To remove a day entered by mistake, save US$0.'),
    h('div', { class: 'row' },
      h('button', { type: 'submit' }, 'Save correction'),
      h('button', { type: 'button', class: 'secondary', onclick: () => editor.replaceChildren() }, 'Cancel')),
  );
  editor.replaceChildren(h('div', { class: 'card' }, h('h2', { class: 'flush' }, `Correct AdMob income for ${d.day}`), form));
  editor.scrollIntoView({ block: 'nearest' });
}

async function adjustmentsPage() {
  const rows = await api('GET', '/admin/adjustments');
  page(
    'Adjustments waiting for a second admin',
    h('p', { class: 'muted' }, 'Large manual adjustments need a different admin to approve them.'),
    table(['Asked', 'Player', '#RP', 'Reason', 'Asked by', ''], rows.map((a) => h('tr', {},
      h('td', {}, when(a.created_at)), h('td', {}, h('a', { href: `#users/${a.user_id}` }, a.user_id.slice(0, 8))),
      h('td', { class: 'num' }, num(a.amount_rp)), h('td', {}, a.reason), h('td', {}, a.requested_by),
      h('td', {}, can('admin') ? [
        h('button', { class: 'small', onclick: () => act(() => api('POST', `/admin/adjustments/${a.id}/decide`, { approve: true }), 'Adjustment applied.') }, 'Approve'),
        h('button', { class: 'small danger', onclick: () => act(() => api('POST', `/admin/adjustments/${a.id}/decide`, { approve: false }), 'Adjustment declined.') }, 'Decline')] : '')))),
  );
}

async function configPage() {
  const live = await api('GET', '/admin/config/NG');
  const editor = h('textarea', { spellcheck: 'false' }, JSON.stringify(live.config, null, 2));
  page(
    'Country config',
    h('p', { class: 'muted' }, `Nigeria, version ${live.version}. Publishing makes a new version; the app picks it up without an update.`),
    editor,
    can('admin')
      ? h('p', {}, h('button', { onclick: () => act(async () => { await api('POST', '/admin/config/NG', JSON.parse(editor.value)); }, 'New version published.') }, 'Publish new version'))
      : '',
  );
}

async function dailyPage() {
  const rows = await api('GET', '/admin/daily-puzzles');
  page(
    'Daily Puzzle',
    table(['Date', '#Number', 'Generator', ''], rows.map((d) => h('tr', {},
      h('td', {}, d.date), h('td', { class: 'num' }, d.number), h('td', {}, `v${d.generator}, rules v${d.rules_version}`),
      h('td', {}, can('admin') ? h('button', { class: 'small secondary', onclick: () => { if (window.confirm(`Replace the puzzle for ${d.date}?`)) act(() => api('POST', `/admin/daily-puzzles/${d.date}/replace`), 'Puzzle replaced.'); } }, 'Replace') : '')))),
  );
}

async function providerPage() {
  const s = await api('GET', '/admin/payouts/status');
  page(
    'Payout provider',
    table(['Name', 'Kind'], s.providers.map((p) => h('tr', {}, h('td', {}, p.name), h('td', {}, p.kind === 'MockPayoutProvider' ? 'Mock (no money moves)' : p.kind)))),
    h('h2', {}, 'Withdrawals by status'),
    table(['Status', '#Count'], Object.entries(s.withdrawals).map(([k, v]) => h('tr', {}, h('td', {}, pill(k)), h('td', { class: 'num' }, num(v))))),
    h('h2', {}, 'Webhooks received'),
    table(['Provider', 'Last', '#Total'], s.webhooks.map((w) => h('tr', {}, h('td', {}, w.provider), h('td', {}, when(w.last)), h('td', { class: 'num' }, num(w.total))))),
  );
}

async function auditPage() {
  const rows = await api('GET', '/admin/audit');
  page(
    'Audit log',
    table(['When', 'Who', 'Did', 'To', 'Details'], rows.map((a) => h('tr', {},
      h('td', {}, when(a.at)), h('td', {}, a.actor), h('td', {}, a.action), h('td', {}, `${a.entity} ${String(a.entity_id).slice(0, 12)}`),
      h('td', {}, h('pre', {}, a.after ? JSON.stringify(a.after).slice(0, 160) : ''))))),
  );
}

async function staffPage() {
  const rows = await api('GET', '/admin/staff');
  const created = h('div', {});
  const form = h(
    'form',
    {
      onsubmit: async (event) => {
        event.preventDefault();
        try {
          const s = await api('POST', '/admin/staff', formValues(form));
          created.replaceChildren(h('div', { class: 'card' },
            h('h2', { class: 'flush' }, `Created ${s.email}`),
            h('p', {}, 'Shown only now. Give these to them privately.'),
            h('label', {}, 'One-time password'), h('div', { class: 'secret' }, s.password),
            h('label', {}, 'Authenticator key'), h('div', { class: 'secret' }, s.totp_secret),
            h('label', {}, 'Or this link in an authenticator app'), h('div', { class: 'secret' }, s.otpauth_url)));
        } catch (error) {
          message(error.message, false);
        }
      },
    },
    h('div', { class: 'row' },
      field('Email', h('input', { name: 'email', type: 'email', required: true })),
      field('Role', h('select', { name: 'role' }, ['viewer', 'reviewer', 'admin'].map((r) => h('option', { value: r }, r)))),
      h('button', { type: 'submit' }, 'Add staff')),
  );
  page(
    'Staff',
    table(['Email', 'Role', 'Status', 'Last sign-in', ''], rows.map((s) => h('tr', {},
      h('td', {}, s.email), h('td', {}, s.role), h('td', {}, pill(s.status)), h('td', {}, when(s.last_login_at)),
      h('td', {}, s.email !== state.me.email
        ? h('button', { class: `small ${s.status === 'active' ? 'danger' : 'secondary'}`, onclick: () => act(() => api('POST', `/admin/staff/${s.id}/status`, { status: s.status === 'active' ? 'disabled' : 'active' }), 'Staff updated.') }, s.status === 'active' ? 'Disable' : 'Enable')
        : '')))),
    h('div', { class: 'card spaced' }, form),
    created,
  );
}

// ---------------------------------------------------------------- start

async function start() {
  try {
    state.me = await api('GET', '/admin/auth/me');
    state.csrf = state.me.csrf;
    document.getElementById('who').textContent = `${state.me.email} · ${state.me.role}`;
    window.onhashchange = route;
    route();
  } catch {
    showLogin();
  }
}

start();
