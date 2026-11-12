// Globe Rush admin console (prompt 14): pages and routing. Helpers are in core.js.
// Every value from the server is shown with textContent, never as HTML.
'use strict';

const nav = () => document.getElementById('nav');

// ---------------------------------------------------------------- sign in

function showLogin(why) {
  state.me = null;
  if (typeof stopLoginCodes === 'function') stopLoginCodes();
  if (typeof closeIdleWarning === 'function') closeIdleWarning();
  nav().hidden = true;
  document.getElementById('menu').hidden = true;
  document.getElementById('who').textContent = '';
  if (why === 'idle') toast(ERRORS.session_idle, false);
  const form = h('form', {},
    field('Email', h('input', { name: 'email', type: 'email', autocomplete: 'username', required: true })),
    field('Password', h('input', { name: 'password', type: 'password', autocomplete: 'current-password', required: true })),
    h('p', {}, h('button', { type: 'submit' }, 'Next')));
  onSubmit(form,
    (v) => (!v.email || !v.password ? 'Enter your email and password.' : ''),
    async (v) => {
      const result = await api('POST', '/admin/auth/login', v);
      state.csrf = result.csrf;
      showCode();
    },
    'Password accepted. Now the code from your authenticator app.',
    { reload: false });
  main().replaceChildren(h('div', { class: 'card narrow' }, h('h1', {}, 'Sign in'), form));
}

function showCode() {
  const form = h('form', {},
    h('p', { class: 'muted' }, 'Enter the 6-digit code from your authenticator app.'),
    field('Code', h('input', { name: 'code', inputmode: 'numeric', pattern: '[0-9]{6}', maxlength: 6, autocomplete: 'one-time-code', required: true })),
    h('p', {}, h('button', { type: 'submit' }, 'Sign in')));
  onSubmit(form,
    (v) => (/^[0-9]{6}$/.test(v.code || '') ? '' : 'The code is 6 digits.'),
    async (v) => {
      let result;
      try {
        result = await api('POST', '/admin/auth/code', v);
        state.csrf = result.csrf;
      } catch (error) {
        throw new Error(error.code === 'locked' ? ERRORS.locked : 'That code did not work. Use the newest code from your authenticator app.');
      }
      if (result.must_change_password) return showChangePassword(true);
      await start();
      return undefined;
    },
    'Signed in.',
    { reload: false });
  main().replaceChildren(h('div', { class: 'card narrow' }, h('h1', {}, 'Authenticator code'), form));
}

// ---------------------------------------------------------------- pages

const pages = {
  overview: { title: 'Overview', role: 'viewer', render: overviewPage },
  withdrawals: { title: 'Withdrawals', role: 'viewer', render: withdrawalsPage },
  risk: { title: 'Risk review', role: 'viewer', render: riskPage },
  users: { title: 'Players', role: 'viewer', render: usersPage },
  pools: { title: 'Prize pools', role: 'viewer', render: poolsPage },
  sponsors: { title: 'Sponsors', role: 'viewer', render: sponsorsPage },
  finance: { title: 'Money in and out', role: 'viewer', render: financePage },
  metrics: { title: 'Metrics', role: 'viewer', render: metricsPage },
  adjustments: { title: 'Adjustments', role: 'viewer', render: adjustmentsPage },
  config: { title: 'Country config', role: 'viewer', render: configPage },
  daily: { title: 'Daily Puzzle', role: 'viewer', render: dailyPage },
  payouts: { title: 'Payout provider', role: 'viewer', render: providerPage },
  audit: { title: 'Audit log', role: 'viewer', render: auditPage },
  'login-codes': { title: 'Login codes', role: 'reviewer', render: loginCodesPage, only: () => Boolean(state.me && state.me.login_codes) },
  staff: { title: 'Staff', role: 'admin', render: staffPage },
  password: { title: 'Change password', role: 'viewer', render: passwordPage },
};

/** The menu button at phone width opens and closes the page list. */
function setupMenu() {
  const button = document.getElementById('menu');
  if (!button || button.dataset.ready) return;
  button.dataset.ready = 'yes';
  button.addEventListener('click', () => {
    const open = !nav().classList.contains('open');
    nav().classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? 'Close' : 'Menu';
  });
}

function closeMenu() {
  const button = document.getElementById('menu');
  nav().classList.remove('open');
  if (button) {
    button.setAttribute('aria-expanded', 'false');
    button.textContent = 'Menu';
  }
}

function drawNav(current) {
  setupMenu();
  closeMenu();
  document.getElementById('menu').hidden = false;
  nav().hidden = false;
  nav().replaceChildren(
    ...Object.entries(pages)
      .filter(([, p]) => can(p.role) && available(p))
      .map(([key, p]) => h('a', { href: `#${key}`, class: key === current ? 'on' : '', 'aria-current': key === current ? 'page' : null }, p.title)),
    h('div', { class: 'sep' }),
    h('a', { href: '#', onclick: async (event) => { event.preventDefault(); await api('POST', '/admin/auth/logout').catch(() => {}); showLogin(); } }, 'Sign out'),
  );
}

/** Staging-only pages exist only when the server says so. */
const available = (p) => !p.only || p.only();

/** The page named in the address bar, e.g. #users/<id>?q=0803. */
function currentRoute() {
  const [path, query = ''] = location.hash.slice(1).split('?');
  const [key, arg] = path.split('/');
  return { key: pages[key] && available(pages[key]) ? key : 'overview', arg: arg ? decodeURIComponent(arg) : undefined, params: new URLSearchParams(query) };
}

async function route() {
  if (!state.me) return;
  const { key, arg, params } = currentRoute();
  drawNav(key);
  stopLoginCodes();
  if (!can(pages[key].role)) return page(pages[key].title, h('p', { class: 'muted' }, ERRORS.forbidden));
  loading();
  try {
    await pages[key].render(arg, params);
  } catch (error) {
    if (error.status === 401 || error.code === 'password_change_required') return undefined;
    page(pages[key].title, h('div', { class: 'msg err' }, error.message), h('p', {}, h('button', { class: 'secondary', onclick: () => route() }, 'Try again')));
  }
  return undefined;
}

// ---------------------------------------------------------------- overview

/** "3 h", "2 days": how long something has waited. */
function ago(value) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h`;
  return `${Math.round(minutes / 1440)} days`;
}

function stat(label, value, note, extra = '') {
  return h('div', { class: `stat ${extra}` }, h('div', { class: 'k' }, label), h('div', { class: 'v' }, value), note ? h('div', { class: 'note' }, note) : '');
}

async function overviewPage() {
  const o = await api('GET', '/admin/overview?country=NG');
  const m = o.month;
  const used = o.limit_used_pct;
  const level = used === null ? 'none' : used >= 100 ? 'over' : used >= 80 ? 'near' : 'ok';
  const attention = [
    o.withdrawals_waiting
      ? h('li', {}, h('a', { href: '#withdrawals?status=in_review' }, `${num(o.withdrawals_waiting)} withdrawal${o.withdrawals_waiting === 1 ? '' : 's'} waiting for review`),
          h('span', { class: 'muted' }, ` · oldest ${ago(o.oldest_waiting_at)}`))
      : null,
    o.pending_adjustments
      ? h('li', {}, h('a', { href: '#adjustments' }, `${num(o.pending_adjustments)} large adjustment${o.pending_adjustments === 1 ? ' needs' : 's need'} a second admin`))
      : null,
    o.held_or_paused
      ? h('li', {}, h('a', { href: '#risk' }, `${num(o.held_or_paused)} player${o.held_or_paused === 1 ? '' : 's'} on hold or paused`), h('span', { class: 'muted' }, ' · a person decides on each'))
      : null,
    o.open_risk_flags
      ? h('li', {}, h('a', { href: '#risk' }, `${num(o.open_risk_flags)} open risk flag${o.open_risk_flags === 1 ? '' : 's'}`), h('span', { class: 'muted' }, ' · see Risk review'))
      : null,
    level === 'over' ? h('li', {}, h('a', { href: '#finance' }, 'Payouts are over the 40% limit: new approvals are held')) : null,
    level === 'none' && o.withdrawals_waiting ? h('li', {}, h('a', { href: '#finance' }, 'No ad income entered this month: every approval will be held')) : null,
  ].filter(Boolean);
  page(
    'Overview',
    h('p', { class: 'muted' }, `Nigeria · today in Lagos time · ${when(new Date().toISOString())}`),
    h('div', { class: 'stats' },
      stat('Players today', num(o.players_today), `${num(o.new_players_today)} new · ${num(o.rounds_today)} rounds · ${num(o.daily_today)} Daily Puzzles`),
      stat('RP given out today', num(o.rp_given_today), 'Play, streaks, challenges, prizes and corrections'),
      stat('Withdrawals waiting', num(o.withdrawals_waiting), o.withdrawals_waiting ? `Oldest waiting ${ago(o.oldest_waiting_at)}` : 'Nothing to review', o.withdrawals_waiting ? 'warn' : ''),
      stat('Paid today', num(o.paid_today), naira(o.paid_today_kobo)),
      stat('AdMob income this month', naira(m.adIncomeKobo), m.sponsorKobo ? `Plus ${naira(m.sponsorKobo)} from sponsors` : 'Entered on Money in and out'),
      stat('Live prize pools', num(o.live_pools), o.pools_ending.length ? `Next ends ${when(o.pools_ending[0].period_end)}` : 'None running'),
    ),
    h('div', { class: 'card' },
      h('h2', { class: 'flush' }, `40% payout limit this month`),
      h('div', { class: `meter ${level}`, role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': used ?? 0, 'aria-label': 'Share of the payout limit used' },
        h('span', { class: `fill w${Math.min(100, Math.round((used ?? 0) / 5) * 5)}` })),
      h('p', { class: 'muted' }, used === null
        ? 'No ad income entered this month, so the limit is ₦0. Add each day of AdMob income on Money in and out.'
        : `${used}% used: ${naira(m.payoutsKobo)} paid or approved of ${naira(m.limitKobo)} allowed (${m.pct}% of ${naira(m.adIncomeKobo)} ad income).`)),
    h('div', { class: 'card' },
      h('h2', { class: 'flush' }, 'Needs attention'),
      attention.length ? h('ul', { class: 'attention' }, attention) : h('p', { class: 'muted' }, 'Nothing needs a person right now.')),
    h('h2', {}, 'Prize pools ending soon'),
    table(['Pool', 'Sponsor', '#Total RP', 'Ends'], o.pools_ending.map((p) => h('tr', {},
      h('td', {}, h('a', { href: `#pools/${p.id}` }, p.title)), h('td', {}, p.sponsor), h('td', { class: 'num' }, num(p.total_rp)), h('td', {}, when(p.period_end)))),
      'No live prize pools. Create one on the Prize pools page.'),
  );
}

// ---------------------------------------------------------------- withdrawals

async function withdrawalsPage(_arg, params) {
  const review = async (button, row, action) => {
    let reason;
    if (action === 'approve') {
      const to = row.method === 'bank' ? `${row.bank_name} ••${row.account_last4}` : `the sign-up phone ••${row.account_last4}`;
      const ok = await confirmBox({ title: `Approve ${num(row.amount_rp)} RP (${naira(row.amount_kobo)})?`, body: `It will be sent to ${to} within a few minutes.`, confirm: 'Approve' });
      if (!ok) return;
    } else {
      reason = await confirmBox({
        title: action === 'reject' ? 'Reject this withdrawal?' : 'Hold this withdrawal?',
        body: action === 'reject' ? `${num(row.amount_rp)} RP go back to the player's wallet.` : 'It stays waiting until someone approves or rejects it.',
        reason: action === 'reject' ? 'Why reject?' : 'Why hold?',
        confirm: action === 'reject' ? 'Reject' : 'Hold',
        danger: action === 'reject',
      });
      if (!reason) return;
    }
    act(button, () => api('POST', `/admin/withdrawals/${row.id}/review`, { action, ...(reason ? { reason } : {}) }),
      (result) => (result.status === 'held' && result.reason === 'payout_limit'
        ? 'Not approved: payouts are over the 40% limit this month. It is held; add the ad income first.'
        : `Withdrawal ${action === 'approve' ? 'approved' : action === 'reject' ? 'rejected, points returned' : 'held'}.`));
  };
  const { element } = await listView({
    endpoint: '/admin/withdrawals',
    exportKind: 'withdrawals',
    params,
    search: 'Player id, account last 4 digits, or name at the bank',
    filters: [
      { name: 'status', label: 'Status', options: [['in_review', 'In review'], ['held', 'Held'], ['approved', 'Approved'], ['sending', 'Sending'], ['sent', 'Sent'], ['paid', 'Paid'], ['failed', 'Failed'], ['rejected', 'Rejected'], ['cancelled', 'Cancelled']] },
      { name: 'method', label: 'Method', options: [['airtime', 'Airtime'], ['bank', 'Bank transfer']] },
    ],
    dates: 'Asked between',
    sort: { sort: 'asked', dir: 'desc' },
    columns: [
      { title: 'Asked', sort: 'asked', cell: (row) => when(row.created_at) },
      { title: 'Player', cell: (row) => h('a', { href: `#users/${row.user_id}` }, row.user_id.slice(0, 8)) },
      { title: 'Method', cell: (row) => (row.method === 'bank' ? 'Bank' : 'Airtime') },
      { title: 'To', cell: (row) => (row.method === 'bank' ? `${row.bank_name} ••${row.account_last4} · ${row.resolved_name}` : `Sign-up phone ••${row.account_last4}`) },
      { title: 'RP', sort: 'amount', num: true, cell: (row) => num(row.amount_rp) },
      { title: 'Naira', num: true, cell: (row) => naira(row.amount_kobo) },
      { title: 'Status', sort: 'status', cell: (row) => pill(row.status) },
      { title: 'Note', cell: (row) => label(row.reason) || (row.hold_until && new Date(row.hold_until) > new Date() ? `First withdrawal: held until ${when(row.hold_until)}` : '') },
      {
        title: '', cls: 'actions-cell',
        cell: (row) => (can('reviewer') && ['in_review', 'held'].includes(row.status)
          ? [
              h('button', { class: 'small', onclick: (e) => review(e.currentTarget, row, 'approve') }, 'Approve'),
              h('button', { class: 'small secondary', onclick: (e) => review(e.currentTarget, row, 'hold') }, 'Hold'),
              h('button', { class: 'small danger', onclick: (e) => review(e.currentTarget, row, 'reject') }, 'Reject'),
            ]
          : ''),
      },
    ],
    empty: 'No withdrawals yet. They appear here as soon as a player asks for one.',
    emptyFiltered: 'No withdrawals match these filters. Try another status or Clear filters.',
  });
  page('Withdrawals', element);
}

// ---------------------------------------------------------------- players

async function usersPage(userId, params) {
  if (userId) return userRecordPage(userId, params);
  const q = params.get('q') || '';
  const { element } = await listView({
    endpoint: '/admin/users',
    exportKind: 'players',
    params,
    search: '0803 123 4567, last 4 digits, player id or name',
    filters: [
      { name: 'status', label: 'Status', options: [['active', 'Active'], ['frozen', 'Wallet frozen'], ['deleted', 'Deleted']] },
      { name: 'age', label: 'Age', options: [['adult', 'Adults'], ['under18', 'Under 18']] },
    ],
    dates: 'Joined between',
    sort: { sort: 'joined', dir: 'desc' },
    columns: [
      { title: 'Player', cell: (u) => h('a', { href: `#users/${u.id}` }, u.id.slice(0, 8)) },
      { title: 'Name', sort: 'name', cell: (u) => [u.name, u.name_generated ? h('span', { class: 'muted' }, ' (not chosen)') : ''] },
      { title: 'Phone', cell: (u) => (u.phone_last4 ? `•••• ${u.phone_last4}` : '—') },
      { title: 'Status', cell: (u) => pill(u.frozen ? 'frozen' : u.status) },
      { title: 'Age', cell: (u) => (u.is_adult ? 'Adult' : 'Under 18') },
      { title: 'RP available', sort: 'rp', num: true, cell: (u) => num(u.rp_available) },
      { title: 'Joined', sort: 'joined', cell: (u) => when(u.created_at) },
      { title: 'Last active', sort: 'last_active', cell: (u) => when(u.last_active) },
    ],
    empty: 'No players yet.',
    emptyFiltered: q ? `No player matches "${q}". Try the full phone number, the last 4 digits or the player id.` : 'No players match these filters.',
  });
  page('Players', h('p', { class: 'muted' }, 'Search by the full phone number in any form, the last 4 digits, the player id (or its first 8 characters), or a name.'), element);
  return undefined;
}

async function userRecordPage(userId, params) {
  const [r, ledger, risk] = await Promise.all([
    api('GET', `/admin/users/${userId}`),
    listView({
      endpoint: `/admin/users/${userId}/ledger`,
      params,
      filters: [
        { name: 'currency', label: 'Currency', options: [['RP', 'RP'], ['XP', 'XP']] },
        { name: 'reason', label: 'Reason', options: [['round', 'Round'], ['streak', 'Streak'], ['challenge', 'Challenge'], ['prize_award', 'Prize'], ['referral', 'Referral'], ['withdrawal', 'Withdrawal'], ['reversal', 'Returned'], ['adjustment', 'Correction']] },
      ],
      dates: 'Between',
      sort: { sort: 'at', dir: 'desc' },
      columns: [
        { title: 'When', sort: 'at', cell: (l) => when(l.created_at) },
        { title: 'Currency', cell: (l) => l.currency },
        { title: 'Amount', sort: 'amount', num: true, cell: (l) => h('span', { class: l.amount < 0 ? 'neg' : 'pos' }, `${l.amount > 0 ? '+' : ''}${num(l.amount)}`) },
        { title: 'Reason', cell: (l) => label(l.reason) },
        { title: 'Available', cell: (l) => (new Date(l.available_at) > new Date() ? h('span', { class: 'pill pending' }, `pending until ${when(l.available_at)}`) : when(l.available_at)) },
      ],
      empty: 'No ledger entries yet.',
    }),
    api('GET', `/admin/users/${userId}/risk`),
  ]);
  const u = r.user;
  const reasonAct = async (button, path, title, done, danger) => {
    const reason = await confirmBox({ title, reason: 'Reason', confirm: 'Confirm', danger });
    if (reason) act(button, () => api('POST', path, { reason }), done);
  };
  const adjust = onSubmit(
    h('form', {},
      h('div', { class: 'row' },
        field('RP (use minus to take away)', h('input', { name: 'amount_rp', type: 'number', step: 1, required: true })),
        field('Reason', h('input', { name: 'reason', required: true, minlength: 5 })),
        h('button', { type: 'submit' }, 'Adjust'))),
    (v) => {
      if (!Number.isInteger(Number(v.amount_rp)) || Number(v.amount_rp) === 0) return 'Enter a whole number of RP, not 0. Use a minus sign to take points away.';
      if ((v.reason || '').trim().length < 5) return ERRORS.reason_required;
      return '';
    },
    (v) => api('POST', '/admin/adjustments', { user_id: userId, amount_rp: Number(v.amount_rp), reason: v.reason.trim() }),
    (result) => (result.needs_second_admin ? 'Large adjustment saved: it waits for a different admin to approve it (Adjustments page).' : 'Adjustment applied.'),
    { confirm: { title: 'Change this player\'s points?', body: 'A new ledger entry is added; nothing is edited.', confirm: 'Adjust' } },
  );
  const note = onSubmit(
    h('form', {},
      field('Add a note (kept for good: notes cannot be edited or deleted)', h('textarea', { name: 'body', class: 'note-input', required: true, minlength: 3, maxlength: 2000 })),
      h('p', {}, h('button', { type: 'submit' }, 'Add note'))),
    (v) => ((v.body || '').trim().length < 3 ? 'The note needs at least 3 characters.' : ''),
    (v) => api('POST', `/admin/users/${userId}/notes`, { body: v.body.trim() }),
    'Note added.',
  );
  const sharedDevices = r.devices.filter((d) => d.other_accounts > 0).length;
  page(
    u.name,
    h('p', { class: 'muted' }, `Player ${u.id}`),
    h('div', { class: 'stats' },
      stat('Status', u.wallet_frozen_at ? 'Wallet frozen' : u.status, u.wallet_frozen_at ? `Since ${when(u.wallet_frozen_at)}` : '', u.wallet_frozen_at ? 'warn' : ''),
      stat('RP available', num(r.balances.rp.available), `${num(r.balances.rp.pending)} pending`),
      stat('XP', num(r.balances.xp.available), `${num(u.rounds)} rounds · ${num(u.daily_puzzles)} Daily Puzzles`),
      stat('Phone', u.phone_last4 ? `•••• ${u.phone_last4}` : '—', 'Only the last 4 digits are shown'),
      stat('Age', u.is_adult ? 'Adult' : 'Under 18', u.is_adult ? 'Cash rewards on' : 'XP only, no wallet'),
      stat('Joined', day(u.created_at), u.last_active ? `Last active ${when(u.last_active)}` : 'Not active yet'),
    ),
    h('div', { class: 'button-row' },
      can('reviewer')
        ? (u.wallet_frozen_at
            ? h('button', { class: 'secondary', onclick: (e) => reasonAct(e.currentTarget, `/admin/users/${userId}/unfreeze`, 'Unfreeze this wallet?', 'Wallet unfrozen.') }, 'Unfreeze wallet')
            : h('button', { class: 'danger', onclick: (e) => reasonAct(e.currentTarget, `/admin/users/${userId}/freeze`, 'Freeze this wallet? The player can still play but cannot withdraw.', 'Wallet frozen.', true) }, 'Freeze wallet'))
        : '',
      h('a', { class: 'button secondary', href: `#withdrawals?q=${userId}` }, 'All their withdrawals'),
      h('a', { class: 'button secondary', href: `#audit?entity=user&entity_id=${userId}` }, 'Their audit log')),
    can('admin') ? h('div', { class: 'card' }, h('h2', { class: 'flush' }, 'Manual adjustment'), adjust) : '',
    h('h2', {}, 'Staff notes'),
    can('reviewer') ? h('div', { class: 'card' }, note) : '',
    r.notes.length
      ? h('ul', { class: 'notes' }, r.notes.map((n) => h('li', {}, h('div', { class: 'note-meta' }, `${n.staff} · ${when(n.created_at)}`), h('div', {}, n.body))))
      : h('p', { class: 'muted' }, 'No notes yet.'),
    riskSection(userId, risk, reasonAct),
    h('h2', {}, 'Freeze history'),
    table(['When', 'What', 'By', 'Reason'], r.freeze_history.map((f) => h('tr', {},
      h('td', {}, when(f.at)), h('td', {}, f.action === 'freeze_wallet' ? 'Frozen' : 'Unfrozen'), h('td', {}, f.actor), h('td', {}, f.reason || '—'))),
      'Never frozen.'),
    h('h2', {}, 'Withdrawals (latest 50)'),
    table(['Asked', 'Method', '#RP', '#Naira', 'Status', 'Note'], r.withdrawals.map((w) => h('tr', {},
      h('td', {}, when(w.created_at)), h('td', {}, w.method === 'bank' ? 'Bank' : 'Airtime'), h('td', { class: 'num' }, num(w.amount_rp)), h('td', { class: 'num' }, naira(w.amount_kobo)), h('td', {}, pill(w.status)), h('td', {}, label(w.reason)))),
      'No withdrawals yet.'),
    h('h2', {}, 'Payout accounts'),
    table(['Method', 'Account', 'Name at bank', 'Added', 'Status'], r.destinations.map((d) => h('tr', {},
      h('td', {}, d.method === 'bank' ? 'Bank' : 'Airtime'), h('td', {}, d.bank_name ? `${d.bank_name} ••${d.account_last4}` : `Sign-up phone ••${d.account_last4 || ''}`), h('td', {}, d.resolved_name || '—'), h('td', {}, when(d.created_at)), h('td', {}, pill(d.status)))),
      'No payout accounts added.'),
    h('h2', {}, 'Devices'),
    sharedDevices ? h('div', { class: 'msg err' }, `${sharedDevices === 1 ? '1 of these devices was' : `${sharedDevices} of these devices were`} also used by other accounts. Check before approving payouts.`) : '',
    table(['Device (hashed)', 'Check', 'First seen', 'Last seen', '#Other accounts'], r.devices.map((d) => h('tr', {},
      h('td', {}, h('code', {}, d.device)), h('td', {}, d.integrity_verdict || '—'), h('td', {}, when(d.first_seen)), h('td', {}, when(d.last_seen)),
      h('td', { class: 'num' }, d.other_accounts ? h('span', { class: 'pill failed' }, num(d.other_accounts)) : '0'))),
      'No devices recorded.'),
    h('h2', {}, 'Ledger'),
    ledger.element,
  );
}

// ---------------------------------------------------------------- risk review

const STATE_WORDS = { ok: 'No action', hold: 'On hold', pause: 'Earning paused' };
const STATE_NOTES = {
  ok: 'Nothing is held back.',
  hold: 'Withdrawals and prize places wait for a person to review.',
  pause: 'RP is held back (play and XP go on) until a person reviews.',
};

/** Players the risk score has flagged, highest score first. A person decides on each. */
async function riskPage(_arg, params) {
  const { element } = await listView({
    endpoint: '/admin/risk',
    params,
    search: 'Player id (or its first 8 characters)',
    filters: [
      { name: 'state', label: 'Action', options: [['pause', 'Earning paused'], ['hold', 'On hold'], ['ok', 'No action (flags or withheld RP only)']] },
      { name: 'signal', label: 'Signal', options: ['device_farm', 'robotic_timing', 'impossible_streak', 'shared_payout_destination', 'referral_ring', 'ad_reward_burst', 'multiple_accounts_on_device', 'integrity_failed', 'shared_network', 'network_signup_burst'].map((s) => [s, label(s)]) },
    ],
    dates: 'Score changed between',
    sort: { sort: 'score', dir: 'desc' },
    columns: [
      { title: 'Player', cell: (r) => h('a', { href: `#users/${r.id}` }, r.name) },
      { title: 'Score', sort: 'score', num: true, cell: (r) => h('span', { class: `score ${r.risk_state}` }, String(r.risk_score)) },
      { title: 'Action', cell: (r) => pill(r.risk_state === 'ok' ? 'no_action' : r.risk_state === 'hold' ? 'on_hold' : 'paused') },
      { title: 'Signals', cell: (r) => (r.signals || []).map((s) => label(s)).join(' · ') || '—' },
      { title: 'Withheld RP', sort: 'withheld', num: true, cell: (r) => num(r.withheld_rp) },
      { title: 'Last flagged', sort: 'flagged', cell: (r) => when(r.last_flagged) },
    ],
    empty: 'Nobody needs reviewing. Players appear here when the risk score flags them.',
  });
  page('Risk review',
    h('p', { class: 'muted' }, 'The score only ever holds or pauses: nobody is banned automatically, and players never see these reasons. Network signals are weak (many mobile users share one address) and never act alone. Open a player to clear them, or to drop withheld RP.'),
    element);
}

/** The risk part of a player's page: score, how it was built, reasons, withheld RP and decisions. */
function riskSection(userId, risk, reasonAct) {
  const pending = risk.withheld.filter((w) => w.status === 'pending');
  const clear = (button) => act(button, () => api('POST', `/admin/users/${userId}/risk/clear`, { reason: button.dataset.reason }), (r) =>
    r.withheld_credited_rp ? `Cleared. ${num(r.withheld_credited_rp)} withheld RP credited (pending 24 hours).` : 'Cleared. Their score is back to normal.');
  const ask = async (button, kind) => {
    const reason = await confirmBox(kind === 'clear'
      ? { title: 'Clear this player?', body: `All open flags are resolved${pending.length ? ` and ${num(risk.withheld_pending_rp)} withheld RP is credited to them` : ''}. Use this when the flags were a false alarm.`, reason: 'What you checked', confirm: 'Clear player' }
      : { title: 'Drop the withheld RP?', body: `${num(risk.withheld_pending_rp)} RP will never be paid. The player is not told why.`, reason: 'Why it should not be paid', confirm: 'Drop RP', danger: true });
    if (!reason) return;
    if (kind === 'clear') {
      button.dataset.reason = reason;
      clear(button);
    } else {
      act(button, () => api('POST', `/admin/users/${userId}/risk/drop-withheld`, { reason }), (r) => `Dropped ${num(r.rp)} withheld RP.`);
    }
  };
  return [
    h('h2', {}, 'Risk'),
    h('div', { class: `card risk ${risk.state}` },
      h('div', { class: 'risk-head' },
        h('div', {}, h('div', { class: 'k' }, 'Risk score'), h('div', { class: 'risk-score' }, `${risk.score}`, h('span', { class: 'muted' }, ' / 100'))),
        h('div', {}, h('div', { class: 'k' }, 'Automatic action'), h('div', { class: 'v' }, STATE_WORDS[risk.state]), h('div', { class: 'muted' }, STATE_NOTES[risk.state])),
        h('div', {}, h('div', { class: 'k' }, 'Withheld RP'), h('div', { class: 'v' }, num(risk.withheld_pending_rp)))),
      h('p', { class: 'muted' }, `Hold at ${risk.thresholds.hold}, pause at ${risk.thresholds.pause}. Network signals add at most ${risk.thresholds.network_cap} and never act alone.`),
      risk.parts.length
        ? table(['Signal', '#Adds', 'Open flags'], risk.parts.map((p) => h('tr', {},
            h('td', {}, label(p.signal), p.network ? h('span', { class: 'pill weak' }, 'weak') : ''), h('td', { class: 'num' }, `+${p.weight}`), h('td', {}, String(p.flags)))))
        : '',
      can('reviewer') && (risk.parts.length || pending.length)
        ? h('div', { class: 'button-row' },
            h('button', { onclick: (e) => ask(e.currentTarget, 'clear') }, 'Clear player'),
            can('admin') && pending.length ? h('button', { class: 'danger', onclick: (e) => ask(e.currentTarget, 'drop') }, 'Drop withheld RP') : '')
        : ''),
    h('h3', {}, 'Flags and reasons'),
    table(['When', 'Signal', 'Reasons', 'Resolved', ''], risk.flags.map((f) => h('tr', {},
      h('td', {}, when(f.created_at)), h('td', {}, label(f.signal)), h('td', {}, (f.reasons || []).join(' ') || '—'),
      h('td', {}, f.resolved_at ? `${f.resolved_by}, ${when(f.resolved_at)}` : 'Open'),
      h('td', {}, !f.resolved_at && can('reviewer') ? h('button', { class: 'small secondary', onclick: (e) => reasonAct(e.currentTarget, `/admin/risk-flags/${f.id}/resolve`, 'Resolve just this flag?', 'Flag resolved. Withheld RP still waits for Clear or Drop.') }, 'Resolve') : ''))),
      'No risk flags.'),
    risk.withheld.length
      ? [h('h3', {}, 'Withheld RP'),
         table(['When', 'For', '#RP', 'Status', 'Decided'], risk.withheld.map((w) => h('tr', {},
           h('td', {}, when(w.created_at)), h('td', {}, label(w.reason)), h('td', { class: 'num' }, num(w.amount)), h('td', {}, pill(w.status)),
           h('td', {}, w.decided_at ? `${w.decided_by}: ${w.decision_reason}` : '—'))))]
      : '',
  ];
}

// ---------------------------------------------------------------- prize pools

async function poolsPage(poolId, params) {
  if (poolId) return poolDetailPage(poolId);
  const [list, sponsorList] = await Promise.all([
    listView({
      endpoint: '/admin/prize-pools',
    exportKind: 'prize-pools',
      params,
      search: 'Title or sponsor',
      filters: [
        { name: 'status', label: 'Status', options: [['draft', 'Draft'], ['live', 'Live'], ['settling', 'Settling'], ['settled', 'Settled'], ['cancelled', 'Cancelled']] },
        { name: 'mode', label: 'Mode', options: [['quick', 'Quick Rounds'], ['daily', 'Daily Puzzle']] },
      ],
      dates: 'Ending between',
      sort: { sort: 'ends', dir: 'desc' },
      columns: [
        { title: 'Title', sort: 'title', cell: (p) => h('a', { href: `#pools/${p.id}` }, p.title) },
        { title: 'Sponsor', cell: (p) => p.sponsor },
        { title: 'Mode', cell: (p) => (p.mode === 'daily' ? 'Daily Puzzle' : 'Quick Rounds') },
        { title: 'Starts', sort: 'starts', cell: (p) => when(p.period_start) },
        { title: 'Ends', sort: 'ends', cell: (p) => when(p.period_end) },
        { title: 'Total RP', sort: 'total', num: true, cell: (p) => num(p.total_rp) },
        { title: 'Winners', num: true, cell: (p) => num(p.winners_count) },
        { title: 'Status', cell: (p) => pill(p.status) },
        { title: '', cls: 'actions-cell', cell: (p) => poolActions(p) },
      ],
      empty: 'No prize pools yet. Create one below.',
    }),
    api('GET', '/admin/sponsors?page_size=100&sort=name&dir=asc'),
  ]);
  const sponsors = sponsorList.rows;
  const start = Math.ceil(Date.now() / 300_000) * 300_000;
  const form = onSubmit(
    h('form', {},
      h('div', { class: 'row' },
        field('Sponsor', h('select', { name: 'sponsor_id', required: true },
          h('option', { value: '' }, sponsors.length ? 'Choose a sponsor' : 'Add a sponsor first (Sponsors page)'),
          sponsors.map((s) => h('option', { value: s.id }, s.name)))),
        field('Country', h('input', { name: 'country', value: 'NG', required: true, maxlength: 2 })),
        field('Mode', h('select', { name: 'mode' }, h('option', { value: 'quick' }, 'Quick Rounds'), h('option', { value: 'daily' }, 'Daily Puzzle')))),
      field('Title', h('input', { name: 'title', required: true, minlength: 3, maxlength: 80, placeholder: 'Weekly Quick Round prize' }), 'Shown to players. 3 to 80 characters.'),
      field('Rules shown to players', h('input', { name: 'rules', required: true, minlength: 10, maxlength: 2000, placeholder: 'Your best single Quick Round this week counts. Free to enter; adults 18+.' }), 'At least 10 characters.'),
      h('div', { class: 'row' },
        field('Starts (Lagos time, WAT)', h('input', { name: 'period_start', type: 'datetime-local', required: true, value: toLagosInput(start) })),
        field('Ends (Lagos time, WAT)', h('input', { name: 'period_end', type: 'datetime-local', required: true, value: toLagosInput(start + 7 * 86400_000) })),
        field('Total RP', h('input', { name: 'total_rp', type: 'number', min: 1, step: 1, required: true })),
        field('Split in % by place', h('input', { name: 'split', required: true, placeholder: '50, 30, 20' }), 'One number per winning place, adding up to 100 or less.')),
      h('p', {}, h('button', { type: 'submit' }, 'Create draft'))),
    checkPool,
    (v) => api('POST', '/admin/prize-pools', {
      sponsor_id: v.sponsor_id, country: v.country.trim().toUpperCase(), mode: v.mode, title: v.title.trim(), rules: v.rules.trim(),
      period_start: fromLagosInput(v.period_start), period_end: fromLagosInput(v.period_end),
      total_rp: Number(v.total_rp), winners_count: splitOf(v.split).length, payout_split: splitOf(v.split),
    }),
    'Pool created as a draft. Press Publish in the list to make it live.',
  );
  page(
    'Prize pools',
    list.element,
    can('admin') ? h('div', { class: 'card spaced' }, h('h2', { class: 'flush' }, 'New pool'), form) : '',
  );
  return undefined;
}

/** One prize pool: the live leaderboard before settling, the credited winners after. */
async function poolDetailPage(poolId) {
  const p = await api('GET', `/admin/prize-pools/${poolId}/preview`);
  const ended = new Date(p.period_end) <= new Date();
  const settled = p.status === 'settled';
  const playerCell = (id) => h('a', { href: `#users/${id}` }, id.slice(0, 8));
  page(
    p.title,
    h('p', { class: 'muted' }, `${p.sponsor} · ${p.mode === 'daily' ? 'Daily Puzzle' : 'Quick Rounds'} · ${when(p.period_start)} to ${when(p.period_end)} (Lagos time)`),
    h('div', { class: 'stats' },
      stat('Status', p.status, settled ? 'Winners credited' : ended ? 'Ended: ready to settle' : 'Running', ended && !settled && p.status === 'live' ? 'warn' : ''),
      stat('Prize pool', `${num(p.total_rp)} RP`, `${num(p.winners_count)} winning places`),
      stat(settled ? 'Credited' : 'Players with a score', settled ? `${num(p.credited_rp)} RP` : num(p.standings.length), settled ? 'Pending 24 hours in their wallets' : 'Boosted and offline rounds never count'),
    ),
    h('div', { class: 'card' }, h('h2', { class: 'flush' }, 'Prize split'),
      h('div', { class: 'chips' }, p.prizes.map((rp, i) => h('span', { class: 'chip' }, `#${i + 1} · ${num(rp)} RP`))),
      h('p', { class: 'muted' }, p.rules)),
    p.status === 'live' && can('admin') && ended
      ? h('p', {}, h('button', { onclick: (e) => act(e.currentTarget, () => api('POST', `/admin/prize-pools/${poolId}/settle`), 'Pool settled. Winners have been credited.', { confirm: { title: 'Settle this pool now?', body: 'Winners are credited at once (pending 24 hours). This cannot be undone.', confirm: 'Settle' } }) }, 'Settle now'))
      : '',
    settled
      ? [h('h2', {}, 'Winners'),
         table(['#Place', 'Player', '#Score', 'Reached', '#Credited RP', 'Credited'], p.winners.map((w) => h('tr', {},
           h('td', { class: 'num' }, w.rank), h('td', {}, playerCell(w.user_id)), h('td', { class: 'num' }, num(w.score)), h('td', {}, when(w.reached_at)), h('td', { class: 'num' }, num(w.rp_amount)), h('td', {}, when(w.credited_at)))),
           'Nobody qualified, so nothing was credited.')]
      : [h('h2', {}, 'Live leaderboard'),
         h('p', { class: 'muted' }, 'What each place would win if the pool ended now. It changes as people play.'),
         table(['#Place', 'Player', '#Score', 'Reached', '#Would win RP'], p.standings.map((st) => h('tr', { class: st.prize_rp ? 'winning' : '' },
           h('td', { class: 'num' }, st.rank), h('td', {}, playerCell(st.user_id)), h('td', { class: 'num' }, num(st.score)), h('td', {}, when(st.reached_at)), h('td', { class: 'num' }, st.prize_rp ? num(st.prize_rp) : '—'))),
           'Nobody has a score in this pool yet.')],
  );
}

/** Publish and Cancel for a draft pool. */
function poolActions(p) {
  if (!can('admin') || p.status !== 'draft') return '';
  return [
    h('button', { class: 'small', onclick: (e) => act(e.currentTarget, () => api('POST', `/admin/prize-pools/${p.id}/status`, { status: 'live' }), 'Pool is live. Players can see it now.', { confirm: { title: `Publish "${p.title}"?`, body: 'Players will see it at once.', confirm: 'Publish' } }) }, 'Publish'),
    h('button', { class: 'small danger', onclick: (e) => act(e.currentTarget, () => api('POST', `/admin/prize-pools/${p.id}/status`, { status: 'cancelled' }), 'Pool cancelled.', { confirm: { title: `Cancel "${p.title}"?`, confirm: 'Cancel pool', danger: true } }) }, 'Cancel'),
  ];
}

function splitOf(text) {
  return String(text || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => Math.round(Number(s) * 100));
}

/** The pool form's checks, in plain words, before anything is sent. */
function checkPool(v) {
  if (!v.sponsor_id) return 'Choose a sponsor. If the list is empty, add the sponsor on the Sponsors page first.';
  if ((v.title || '').trim().length < 3) return 'The title needs at least 3 characters.';
  if ((v.rules || '').trim().length < 10) return 'The rules need at least 10 characters, so players know how to win.';
  if (!v.period_start || !v.period_end) return 'Choose when the pool starts and ends.';
  if (Date.parse(fromLagosInput(v.period_end)) <= Date.parse(fromLagosInput(v.period_start))) return 'The end must be after the start.';
  if (!(Number(v.total_rp) >= 1) || !Number.isInteger(Number(v.total_rp))) return 'Total RP must be a whole number of at least 1.';
  const split = splitOf(v.split);
  if (!split.length || split.some((bp) => !(bp >= 1))) return 'Write the split as numbers separated by commas, for example 50, 30, 20.';
  if (split.reduce((sum, bp) => sum + bp, 0) > 10000) return 'The split adds up to more than 100%.';
  return '';
}

// ---------------------------------------------------------------- sponsors

async function sponsorsPage(sponsorId, params) {
  if (sponsorId) return sponsorDetailPage(sponsorId);
  const [list, report, all] = await Promise.all([
    listView({
      endpoint: '/admin/sponsors',
      params,
      search: 'Sponsor name or contact',
      dates: 'Added between',
      sort: { sort: 'added', dir: 'desc' },
      columns: [
        { title: 'Sponsor', sort: 'name', cell: (s) => h('a', { href: `#sponsors/${s.id}` }, s.name) },
        { title: 'Contact', cell: (s) => s.contact || '—' },
        { title: 'Campaigns', num: true, cell: (s) => num(s.campaigns) },
        { title: 'Prize pools', sort: 'pools', num: true, cell: (s) => num(s.prize_pools) },
        { title: 'Paid to us', sort: 'paid', num: true, cell: (s) => naira(s.paid_kobo) },
        { title: 'Added', sort: 'added', cell: (s) => when(s.created_at) },
      ],
      empty: 'No sponsors yet. Add the first one above.',
      emptyFiltered: 'No sponsor matches. Check the spelling or Clear filters.',
    }),
    api('GET', '/admin/sponsor-campaigns'),
    api('GET', '/admin/sponsors?page_size=100'),
  ]);
  const known = new Set(all.rows.map((s) => s.name.trim().toLowerCase()));
  const form = onSubmit(
    h('form', {}, h('div', { class: 'row' },
      field('Sponsor name', h('input', { name: 'name', required: true, maxlength: 120 })),
      field('Contact', h('input', { name: 'contact', maxlength: 200, placeholder: 'Email or phone (optional)' })),
      h('button', { type: 'submit' }, 'Add sponsor'))),
    (v) => {
      const name = (v.name || '').trim();
      if (name.length < 2) return 'The name needs at least 2 characters.';
      if (known.has(name.toLowerCase())) return ERRORS.sponsor_exists;
      return '';
    },
    (v) => api('POST', '/admin/sponsors', { name: v.name.trim(), ...(v.contact.trim() ? { contact: v.contact.trim() } : {}) }),
    'Sponsor added. You can now choose it when creating a prize pool.',
  );
  page(
    'Sponsors',
    can('admin') ? h('div', { class: 'card' }, h('h2', { class: 'flush' }, 'Add a sponsor'), form) : '',
    list.element,
    h('h2', {}, 'Sponsor video campaigns'),
    h('p', { class: 'muted' }, 'Direct sponsor videos stay off until the lawyer approves (flag sponsored_videos).'),
    table(['Sponsor', 'Placement', 'Status', '#Views used', '#Budget views', '#Billable', '#RP spent'], report.campaigns.map((c) => h('tr', {},
      h('td', {}, c.sponsor), h('td', {}, c.placement), h('td', {}, pill(c.status)), h('td', { class: 'num' }, num(c.views_used)),
      h('td', { class: 'num' }, num(c.budget_views)), h('td', { class: 'num' }, naira(c.billable_kobo)), h('td', { class: 'num' }, num(c.spent_rp)))),
      'No video campaigns.'),
  );
}

/** One sponsor: campaigns, payments received and prize pools. */
async function sponsorDetailPage(id) {
  const d = await api('GET', `/admin/sponsors/${id}`);
  page(
    d.sponsor.name,
    h('p', { class: 'muted' }, `${d.sponsor.contact || 'No contact saved'} · added ${day(d.sponsor.created_at)}`),
    h('div', { class: 'stats' },
      stat('Paid to us', naira(d.paid_kobo), `${num(d.payments.length)} payment${d.payments.length === 1 ? '' : 's'}`),
      stat('Prize pools', num(d.pools.length), `${num(d.pools.filter((p) => p.status === 'live').length)} live`),
      stat('Video campaigns', num(d.campaigns.length), 'Off until the lawyer approves')),
    h('h2', {}, 'Payments received'),
    table(['Received', '#Amount', 'Reference', 'Entered by'], d.payments.map((p) => h('tr', {},
      h('td', {}, day(p.received_on)), h('td', { class: 'num' }, naira(p.amount_kobo)), h('td', {}, p.reference), h('td', {}, p.entered_by || '—'))),
      'No payments recorded. Add them on Money in and out.'),
    h('h2', {}, 'Prize pools'),
    table(['Pool', 'Mode', 'Ends', '#Total RP', 'Status'], d.pools.map((p) => h('tr', {},
      h('td', {}, h('a', { href: `#pools/${p.id}` }, p.title)), h('td', {}, p.mode === 'daily' ? 'Daily Puzzle' : 'Quick Rounds'), h('td', {}, when(p.period_end)), h('td', { class: 'num' }, num(p.total_rp)), h('td', {}, pill(p.status)))),
      'No prize pools for this sponsor yet.'),
    h('h2', {}, 'Video campaigns'),
    table(['Placement', 'Status', '#Views used', '#Budget views', '#Price per view'], d.campaigns.map((c) => h('tr', {},
      h('td', {}, c.placement), h('td', {}, pill(c.status)), h('td', { class: 'num' }, num(c.views_used)), h('td', { class: 'num' }, num(c.budget_views)), h('td', { class: 'num' }, naira(c.price_per_view_kobo)))),
      'No video campaigns.'),
  );
}

// ---------------------------------------------------------------- money

async function financePage(_arg, params) {
  const range = new URLSearchParams({ country: 'NG' });
  for (const name of ['from', 'to']) if (params.get(name)) range.set(name, params.get(name));
  const [f, sponsorList] = await Promise.all([api('GET', `/admin/finance?${range}`), api('GET', '/admin/sponsors?page_size=100&sort=name&dir=asc')]);
  const sponsors = sponsorList.rows;
  const m = f.month;
  const over = m.payoutsKobo > m.limitKobo;
  const editor = h('div', {});
  const income = onSubmit(
    h('form', {},
      h('div', { class: 'row' },
        field('Day', h('input', { name: 'day', type: 'date', required: true, max: lagosToday() })),
        field('AdMob earnings (US$)', h('input', { name: 'usd', type: 'number', step: '0.01', min: 0, required: true })),
        field('Naira per US$ that day', h('input', { name: 'rate', type: 'number', step: '0.01', min: 1, required: true })),
        h('button', { type: 'submit' }, 'Save')),
      h('p', { class: 'muted' }, 'Each day can be added once. To fix a day, use Edit in the table below.')),
    (v) => {
      if (!v.day) return 'Choose the day.';
      if (f.days.some((d) => d.day === v.day && d.admob_usd_micros !== null)) return ERRORS.already_recorded;
      if (!(Number(v.usd) >= 0)) return 'Enter the AdMob earnings in US$ (0 or more).';
      if (!(Number(v.rate) >= 1)) return 'Enter the naira rate for that day (1 or more).';
      return '';
    },
    (v) => api('POST', '/admin/finance/ad-income', {
      day: v.day, network: 'admob', country: 'NG',
      amount_usd_micros: Math.round(Number(v.usd) * 1e6), usd_to_kobo: Math.round(Number(v.rate) * 100),
    }),
    'Ad income saved. The 40% payout limit has been updated.',
  );
  const sponsor = onSubmit(
    h('form', {},
      h('div', { class: 'row' },
        field('Sponsor', h('select', { name: 'sponsor_id', required: true }, h('option', { value: '' }, 'Choose a sponsor'), sponsors.map((s) => h('option', { value: s.id }, s.name)))),
        field('Amount (₦)', h('input', { name: 'naira', type: 'number', step: '0.01', min: 0.01, required: true })),
        field('Received on', h('input', { name: 'received_on', type: 'date', required: true, max: lagosToday() })),
        field('Reference', h('input', { name: 'reference', required: true, maxlength: 120 })),
        h('button', { type: 'submit' }, 'Save'))),
    (v) => {
      if (!v.sponsor_id) return 'Choose the sponsor who paid.';
      if (!(Number(v.naira) > 0)) return 'Enter the amount received in naira.';
      if (!v.received_on) return 'Choose the day the money arrived.';
      if (!(v.reference || '').trim()) return 'Enter the bank reference, so the payment can be traced.';
      return '';
    },
    (v) => api('POST', '/admin/finance/sponsor-payments', {
      sponsor_id: v.sponsor_id, amount_kobo: Math.round(Number(v.naira) * 100), received_on: v.received_on, reference: v.reference.trim(),
    }),
    'Sponsor payment saved.',
  );
  page(
    'Money in and out',
    h('div', { class: 'stats' },
      h('div', { class: 'stat' }, h('div', { class: 'k' }, 'AdMob income this month'), h('div', { class: 'v' }, naira(m.adIncomeKobo))),
      h('div', { class: 'stat' }, h('div', { class: 'k' }, 'Sponsor money this month'), h('div', { class: 'v' }, naira(m.sponsorKobo))),
      h('div', { class: `stat ${over ? 'warn' : ''}` }, h('div', { class: 'k' }, `Payouts (limit ${m.pct}% of ad income)`), h('div', { class: 'v' }, `${naira(m.payoutsKobo)} of ${naira(m.limitKobo)}`))),
    over ? h('div', { class: 'msg err' }, 'Payouts are over the limit: new approvals are held automatically.') : '',
    can('admin') ? h('div', { class: 'card' }, h('h2', { class: 'flush' }, 'Add a day of AdMob income'), income) : '',
    can('admin') ? h('div', { class: 'card' }, h('h2', { class: 'flush' }, 'Add a sponsor payment'), sponsor) : '',
    h('h2', {}, params.get('from') || params.get('to') ? `${day(f.from)} to ${day(f.to)}` : 'Last 31 days'),
    toolbar({ params, dates: 'Show days', exportKind: 'money' }),
    editor,
    table(['Day', '#AdMob income', '#Sponsor money', '#Payouts paid', ''], f.days.map((d) => h('tr', {},
      h('td', {}, d.day), h('td', { class: 'num' }, naira(d.ad_income_kobo)), h('td', { class: 'num' }, naira(d.sponsor_kobo)), h('td', { class: 'num' }, naira(d.payouts_kobo)),
      h('td', {}, can('admin') && d.admob_usd_micros !== null && d.admob_usd_micros !== undefined
        ? h('button', { class: 'secondary small', onclick: () => editIncome(editor, d) }, 'Edit')
        : '')))),
  );
}

/** Corrects one day's AdMob figure; the reason goes in the audit log with the old and new figures. */
function editIncome(editor, d) {
  const form = onSubmit(
    h('form', {},
      h('div', { class: 'row' },
        field('AdMob earnings (US$)', h('input', { name: 'usd', type: 'number', step: '0.01', min: 0, required: true, value: String(d.admob_usd_micros / 1e6) })),
        field('Naira per US$ that day', h('input', { name: 'rate', type: 'number', step: '0.01', min: 1, required: true, value: String(d.admob_usd_to_kobo / 100) }))),
      field('Reason for the change (kept in the audit log)', h('input', { name: 'reason', required: true, minlength: 5, maxlength: 300 })),
      h('p', { class: 'muted' }, 'To remove a day entered by mistake, save US$0.'),
      h('div', { class: 'row' },
        h('button', { type: 'submit' }, 'Save correction'),
        h('button', { type: 'button', class: 'secondary', onclick: () => editor.replaceChildren() }, 'Cancel'))),
    (v) => {
      if (!(Number(v.usd) >= 0)) return 'Enter the AdMob earnings in US$ (0 or more).';
      if (!(Number(v.rate) >= 1)) return 'Enter the naira rate for that day (1 or more).';
      if ((v.reason || '').trim().length < 5) return ERRORS.reason_required;
      return '';
    },
    (v) => api('POST', `/admin/finance/ad-income/${d.day}/edit`, {
      network: 'admob', country: 'NG',
      amount_usd_micros: Math.round(Number(v.usd) * 1e6), usd_to_kobo: Math.round(Number(v.rate) * 100),
      reason: v.reason.trim(),
    }),
    `Ad income for ${d.day} corrected.`,
  );
  editor.replaceChildren(h('div', { class: 'card' }, h('h2', { class: 'flush' }, `Correct AdMob income for ${d.day}`), form));
  editor.scrollIntoView?.({ block: 'nearest' });
}

// ---------------------------------------------------------------- metrics

/** A share in basis points as a percentage ("—" when there is nothing to divide). */
const share = (bp) => (bp === null || bp === undefined ? '—' : `${(bp / 100).toFixed(1)}%`);

/**
 * Daily metrics (prompt 20, docs/analytics-plan.md). First-party only; money
 * figures come from server records, never from the app.
 */
async function metricsPage(_arg, params) {
  const range = new URLSearchParams({ country: 'NG' });
  for (const name of ['from', 'to']) if (params.get(name)) range.set(name, params.get(name));
  const m = await api('GET', `/admin/metrics?${range}`);
  const t = m.totals;
  const over = t.payout_ratio_bp !== null && t.payout_ratio_bp > 4000;
  const stat = (label, value, warn) => h('div', { class: `stat ${warn ? 'warn' : ''}` }, h('div', { class: 'k' }, label), h('div', { class: 'v' }, value));
  page(
    'Metrics',
    h('p', { class: 'muted' }, 'Counted from our own records only: no outside analytics. Money comes from server records (ad income you enter, verified ad callbacks, the ledger and paid withdrawals), never from the app.'),
    h('h2', {}, `${day(m.from)} to ${day(m.to)}`),
    toolbar({ params, dates: 'Show days' }),
    h('div', { class: 'stats' },
      stat('Payout ratio (target 40% or less)', share(t.payout_ratio_bp), over),
      stat('Ad income per active player a day', naira(t.ad_income_per_active_day_kobo)),
      stat('Rewarded videos per active player a day', t.rewarded_views_per_active_day_x100 === null ? '—' : (t.rewarded_views_per_active_day_x100 / 100).toFixed(2)),
      stat('Sponsor money (kept separate)', naira(t.sponsor_kobo)),
      stat('Day 1 return', share(t.d1_bp)),
      stat('Day 30 return', share(t.d30_bp)),
      stat('Day 30 return, never withdrew', share(t.d30_never_withdrew_bp)),
      stat('Invites that qualified', share(t.referral_qualified_bp)),
      stat('Ad-free pass', 'Not in v1')),
    over ? h('div', { class: 'msg err' }, 'Payouts are over 40% of ad income for these days.') : '',
    h('h2', {}, 'Each day'),
    table(['Day', '#Active players', '#New', '#Rounds', '#Rewarded videos', '#RP earned', '#Ad income', '#Per active player', '#Payouts paid', '#Invites joined', '#Qualified', '#Blocked'],
      m.days.map((d) => h('tr', {},
        h('td', {}, d.day), h('td', { class: 'num' }, num(d.active_players)), h('td', { class: 'num' }, num(d.new_players)),
        h('td', { class: 'num' }, num(d.rounds)), h('td', { class: 'num' }, num(d.rewarded_views)), h('td', { class: 'num' }, num(d.rp_earned)),
        h('td', { class: 'num' }, naira(d.ad_income_kobo)), h('td', { class: 'num' }, naira(d.ad_income_per_active_kobo)),
        h('td', { class: 'num' }, naira(d.payouts_kobo)), h('td', { class: 'num' }, num(d.referrals_joined)),
        h('td', { class: 'num' }, num(d.referrals_qualified)), h('td', { class: 'num' }, num(d.referrals_blocked))))),
    h('h2', {}, 'Return by sign-up day'),
    h('p', { class: 'muted' }, 'Players who signed up on a day and came back exactly 1, 7 or 30 days later (opened the app or played). Day 30 shows once 30 days have passed.'),
    table(['Signed up', '#Players', '#Day 1', '#Day 7', '#Day 30', '#Never withdrew', '#Day 30, never withdrew'],
      m.cohorts.map((c) => h('tr', {},
        h('td', {}, c.cohort), h('td', { class: 'num' }, num(c.players)), h('td', { class: 'num' }, num(c.d1)), h('td', { class: 'num' }, num(c.d7)),
        h('td', { class: 'num' }, c.d30_complete ? num(c.d30) : 'not yet'), h('td', { class: 'num' }, num(c.never_withdrew)),
        h('td', { class: 'num' }, c.d30_complete ? num(c.d30_never_withdrew) : 'not yet'))),
      'No sign-ups in these days.'),
  );
}

// ---------------------------------------------------------------- adjustments

async function adjustmentsPage(_arg, params) {
  const rows = await api('GET', '/admin/adjustments');
  page(
    'Adjustments waiting for a second admin',
    h('p', { class: 'muted' }, 'Large manual adjustments need a different admin to approve them.'),
    localList(rows, {
      params,
      search: 'Player id, reason or who asked',
      text: (a) => `${a.user_id} ${a.reason} ${a.requested_by}`,
      dates: 'Asked between',
      date: (a) => a.created_at,
      sort: { sort: 'asked', dir: 'desc' },
      columns: [
        { title: 'Asked', sort: 'asked', sortValue: (a) => a.created_at, cell: (a) => when(a.created_at) },
        { title: 'Player', cell: (a) => h('a', { href: `#users/${a.user_id}` }, a.user_id.slice(0, 8)) },
        { title: 'RP', sort: 'rp', sortValue: (a) => a.amount_rp, num: true, cell: (a) => num(a.amount_rp) },
        { title: 'Reason', cell: (a) => a.reason },
        { title: 'Asked by', cell: (a) => a.requested_by },
        {
          title: '', cls: 'actions-cell',
          cell: (a) => (can('admin') ? [
            h('button', { class: 'small', onclick: (e) => act(e.currentTarget, () => api('POST', `/admin/adjustments/${a.id}/decide`, { approve: true }), 'Adjustment applied.', { confirm: { title: `Apply ${num(a.amount_rp)} RP to this player?`, confirm: 'Approve' } }) }, 'Approve'),
            h('button', { class: 'small danger', onclick: (e) => act(e.currentTarget, () => api('POST', `/admin/adjustments/${a.id}/decide`, { approve: false }), 'Adjustment declined.', { confirm: { title: 'Decline this adjustment?', confirm: 'Decline', danger: true } }) }, 'Decline')] : ''),
        },
      ],
      empty: 'Nothing is waiting. Adjustments over the limit appear here for a second admin.',
    }),
  );
}

// ---------------------------------------------------------------- config

async function configPage() {
  const live = await api('GET', '/admin/config/NG');
  const editor = h('textarea', { spellcheck: 'false', 'aria-label': 'Country config (JSON)' }, JSON.stringify(live.config, null, 2));
  const publish = (button) => {
    let parsed;
    try {
      parsed = JSON.parse(editor.value);
    } catch (error) {
      toast(`The config isn't valid JSON: ${error.message}`, false);
      return;
    }
    act(button, () => api('POST', '/admin/config/NG', parsed), 'New version published. The app picks it up on its next start.', {
      confirm: { title: 'Publish a new config version for Nigeria?', body: 'Rates, caps and flags change for every player at once.', confirm: 'Publish', danger: true },
    });
  };
  page(
    'Country config',
    h('p', { class: 'muted' }, `Nigeria, version ${live.version}. Publishing makes a new version; the app picks it up without an update.`),
    editor,
    can('admin') ? h('p', {}, h('button', { onclick: (e) => publish(e.currentTarget) }, 'Publish new version')) : '',
  );
}

// ---------------------------------------------------------------- daily puzzle

async function dailyPage(_arg, params) {
  const rows = await api('GET', '/admin/daily-puzzles');
  const today = new Date().toISOString().slice(0, 10); // the Daily Puzzle runs on UTC days
  page(
    'Daily Puzzle',
    h('p', { class: 'muted' }, "Only future days can be replaced: today's and past puzzles may already have been played."),
    localList(rows, {
      params,
      sort: { sort: 'date', dir: 'asc' },
      columns: [
        { title: 'Date', sort: 'date', sortValue: (d) => d.date, cell: (d) => [d.date, d.date === today ? h('span', { class: 'pill live' }, 'today') : ''] },
        { title: 'Number', sort: 'number', sortValue: (d) => d.number, num: true, cell: (d) => d.number },
        { title: 'Generator', cell: (d) => `v${d.generator}, rules v${d.rules_version}` },
        {
          title: '',
          cell: (d) => (can('admin') && d.date > today
            ? h('button', { class: 'small secondary', onclick: (e) => act(e.currentTarget, () => api('POST', `/admin/daily-puzzles/${d.date}/replace`), `Puzzle for ${d.date} replaced with a new one.`, { confirm: { title: `Replace the puzzle for ${d.date}?`, body: 'A new puzzle is made for that day. Players have not seen it yet.', confirm: 'Replace' } }) }, 'Replace')
            : ''),
        },
      ],
      empty: 'No puzzles made yet. They are made 7 days ahead.',
    }),
  );
}

// ---------------------------------------------------------------- provider, audit, staff

async function providerPage() {
  const s = await api('GET', '/admin/payouts/status');
  page(
    'Payout provider',
    table(['Name', 'Kind'], s.providers.map((p) => h('tr', {}, h('td', {}, p.name), h('td', {}, p.kind === 'MockPayoutProvider' ? 'Mock (no money moves)' : p.kind)))),
    h('h2', {}, 'Withdrawals by status'),
    table(['Status', '#Count'], Object.entries(s.withdrawals).map(([k, v]) => h('tr', {}, h('td', {}, pill(k)), h('td', { class: 'num' }, num(v)))), 'No withdrawals yet.'),
    h('h2', {}, 'Webhooks received'),
    table(['Provider', 'Last', '#Total'], s.webhooks.map((w) => h('tr', {}, h('td', {}, w.provider), h('td', {}, when(w.last)), h('td', { class: 'num' }, num(w.total)))), 'No webhooks received yet.'),
  );
}

async function auditPage(_arg, params) {
  const { element } = await listView({
    endpoint: '/admin/audit',
    exportKind: 'audit',
    params,
    search: 'Who, what, or the id of the thing changed',
    filters: [
      { name: 'actor', label: 'Done by', options: [['staff', 'Staff'], ['system', 'System jobs'], ['user', 'Players'], ['webhook', 'Webhooks'], ['cli', 'Command line'], ['dev', 'Dev scripts']] },
      { name: 'entity', label: 'Changed', options: [['withdrawal', 'Withdrawals'], ['user', 'Players'], ['prize_pool', 'Prize pools'], ['sponsor', 'Sponsors'], ['ad_revenue_daily', 'Ad income'], ['adjustment', 'Adjustments'], ['staff_user', 'Staff'], ['country_config', 'Config'], ['daily_puzzle', 'Daily Puzzle'], ['export', 'Exports']] },
    ],
    dates: 'Between',
    sort: { sort: 'at', dir: 'desc' },
    columns: [
      { title: 'When', sort: 'at', cell: (a) => when(a.at) },
      { title: 'Who', cell: (a) => a.actor },
      { title: 'Did', cell: (a) => a.action },
      { title: 'To', cell: (a) => `${a.entity} ${String(a.entity_id).slice(0, 12)}` },
      { title: 'Details', cell: (a) => h('pre', {}, a.after ? JSON.stringify(a.after).slice(0, 160) : '') },
    ],
    empty: 'Nothing recorded yet.',
  });
  page('Audit log', element);
}

// ---------------------------------------------------------------- login codes (staging only)

const LOGIN_CODES_REFRESH_MS = 10_000;
let loginCodesTimer = null;

function stopLoginCodes() {
  clearInterval(loginCodesTimer);
  loginCodesTimer = null;
}

/** Lagos time of day, e.g. 14:56 (everything on this page is under 15 minutes old). */
const clock = (value) => new Date(value).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: LAGOS });

function loginCodesTable(codes) {
  return table(['Phone', 'Code', 'Sent', 'Expires'], codes.map((c) => h('tr', {},
    h('td', { class: 'nowrap' }, c.phone),
    h('td', {}, h('span', { class: 'login-code' }, c.code)),
    h('td', {}, clock(c.sent_at)),
    h('td', {}, Date.parse(c.expires_at) <= Date.now() ? 'Expired' : clock(c.expires_at)))),
  'No login codes in the last 15 minutes. Ask the tester to tap "Send code" again.');
}

/** Codes the dev SMS provider printed, for pilot testers while there is no SMS provider. */
async function loginCodesPage() {
  const result = await api('GET', '/admin/staging/login-codes');
  const holder = h('div', {}, loginCodesTable(result.codes));
  const updated = h('p', { class: 'hint' }, `Updated ${clock(Date.now())} (Lagos time). Refreshes every 10 seconds.`);
  page('Login codes',
    h('div', { class: 'msg note' }, 'Staging only. This page disappears when real SMS (Infobip) is switched on. Each view is written to the audit log. Give a code only to the tester whose number it is.'),
    updated, holder);
  stopLoginCodes();
  const timer = setInterval(async () => {
    if (currentRoute().key !== 'login-codes' || !state.me || timer !== loginCodesTimer) return clearInterval(timer);
    try {
      const fresh = await api('GET', '/admin/staging/login-codes');
      holder.replaceChildren(loginCodesTable(fresh.codes));
      updated.textContent = `Updated ${clock(Date.now())} (Lagos time). Refreshes every 10 seconds.`;
    } catch {
      clearInterval(timer);
    }
    return undefined;
  }, LOGIN_CODES_REFRESH_MS);
  loginCodesTimer = timer;
}

async function staffPage(_arg, params) {
  const rows = await api('GET', '/admin/staff');
  const created = h('div', {});
  const secrets = created;
  const form = onSubmit(
    h('form', {}, h('div', { class: 'row' },
      field('Email', h('input', { name: 'email', type: 'email', required: true })),
      field('Role', h('select', { name: 'role' }, ['viewer', 'reviewer', 'admin'].map((r) => h('option', { value: r }, r)))),
      h('button', { type: 'submit' }, 'Add staff'))),
    (v) => (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email || '') ? '' : 'Enter a valid email address.'),
    async (v) => {
      const s = await api('POST', '/admin/staff', v);
      created.replaceChildren(h('div', { class: 'card' },
        h('h2', { class: 'flush' }, `Created ${s.email}`),
        h('p', {}, 'Shown only now, and never saved or logged. Give these to them in person or by phone, not in a chat. They must choose their own password at the first sign-in.'),
        h('label', {}, 'One-time password'), h('div', { class: 'secret' }, s.password),
        h('label', {}, 'Authenticator key'), h('div', { class: 'secret' }, s.totp_secret),
        h('label', {}, 'Or this link in an authenticator app'), h('div', { class: 'secret' }, s.otpauth_url)));
      return s;
    },
    (s) => `Staff login created for ${s.email}. Copy their details below now.`,
    { reload: false },
  );
  page(
    'Staff',
    h('p', { class: 'muted' }, 'Everyone signs in with a password and an authenticator code, and is signed out after 15 minutes without activity. New logins and reset passwords are temporary: they must be changed at the next sign-in.'),
    created,
    localList(rows, {
      params,
      search: 'Email',
      text: (s) => s.email,
      filters: [
        { name: 'role', label: 'Role', options: [['admin', 'Admin'], ['reviewer', 'Reviewer'], ['viewer', 'Viewer']] },
        { name: 'status', label: 'Status', options: [['active', 'Active'], ['disabled', 'Disabled']] },
      ],
      value: (s, name) => s[name],
      sort: { sort: 'email', dir: 'asc' },
      columns: [
        { title: 'Email', sort: 'email', sortValue: (s) => s.email, cell: (s) => s.email },
        { title: 'Role', sort: 'role', sortValue: (s) => s.role, cell: (s) => roleCell(s) },
        { title: 'Status', cell: (s) => pill(s.status) },
        { title: 'Last sign-in', sort: 'last', sortValue: (s) => s.last_login_at || '', cell: (s) => when(s.last_login_at) },
        { title: 'Password', cell: (s) => (s.must_change_password ? h('span', { class: 'pill pending' }, 'temporary') : s.password_changed_at ? `changed ${day(s.password_changed_at)}` : '—') },
        { title: '', cls: 'actions-cell', cell: (s) => staffActions(s, secrets) },
      ],
      empty: 'No staff yet.',
    }),
    h('div', { class: 'card spaced' }, h('h2', { class: 'flush' }, 'Add a staff login'), form),
  );
}

/** A role menu for other logins; changing it signs them out so it applies at once. */
function roleCell(s) {
  if (s.email === state.me.email) return s.role;
  const select = h('select', { 'aria-label': `Role for ${s.email}`, class: 'compact' },
    ['viewer', 'reviewer', 'admin'].map((r) => h('option', { value: r, selected: r === s.role }, r)));
  select.addEventListener('change', async () => {
    const role = select.value;
    const ok = await confirmBox({ title: `Make ${s.email} ${role === 'admin' ? 'an' : 'a'} ${role}?`, body: 'They are signed out now and sign in again with the new role.', confirm: 'Change role', danger: role === 'admin' });
    if (!ok) {
      select.value = s.role;
      return;
    }
    act(select, () => api('POST', `/admin/staff/${s.id}/role`, { role }), `${s.email} is now ${role === 'admin' ? 'an' : 'a'} ${role}.`);
  });
  return select;
}

/** Reset password, reset authenticator, and disable or enable another staff login. */
function staffActions(s, secrets) {
  if (s.email === state.me.email) return h('a', { href: '#password' }, 'Change your password');
  const reset = (button, kind) => act(button, () => (kind === 'reset-2fa'
    ? api('POST', `/admin/staff/${s.id}/reset-2fa`)
    : api('POST', `/admin/staff/${s.id}/reset-password`)),
    (result) => {
      showOnce(secrets, kind === 'reset-2fa' ? `New authenticator and temporary password for ${result.email}` : `Temporary password for ${result.email}`, result);
      return `${result.email} has been signed out. Their new details are shown below, once.`;
    },
    { reload: false, confirm: kind === 'reset-2fa'
      ? { title: `Reset ${s.email}'s authenticator?`, body: 'For a lost phone. Their old codes stop working, they are signed out, and they set up the app again with a new key and a temporary password.', confirm: 'Reset authenticator', danger: true }
      : { title: `Reset ${s.email}'s password?`, body: 'They are signed out and get a temporary password, which they must change at the next sign-in.', confirm: 'Reset password', danger: true } });
  return [
    h('button', { class: 'small secondary', onclick: (e) => reset(e.currentTarget, 'reset-password') }, 'Reset password'),
    h('button', { class: 'small secondary', onclick: (e) => reset(e.currentTarget, 'reset-2fa') }, 'Reset 2FA'),
    staffStatusButton(s),
  ];
}

function staffStatusButton(s) {
  return h('button', {
    class: `small ${s.status === 'active' ? 'danger' : 'secondary'}`,
    onclick: (e) => act(e.currentTarget, () => api('POST', `/admin/staff/${s.id}/status`, { status: s.status === 'active' ? 'disabled' : 'active' }),
      s.status === 'active' ? `${s.email} can no longer sign in.` : `${s.email} can sign in again.`,
      { confirm: s.status === 'active' ? { title: `Disable ${s.email}?`, body: 'They are signed out at once.', confirm: 'Disable', danger: true } : undefined }),
  }, s.status === 'active' ? 'Disable' : 'Enable');
}

// ---------------------------------------------------------------- passwords

/** The change-password form: current password, new one twice, and a fresh code. `done` runs after a change. */
function passwordForm(done) {
  const form = h('form', { autocomplete: 'on' },
    field('Current password', h('input', { name: 'current_password', type: 'password', autocomplete: 'current-password', required: true })),
    field('New password', h('input', { name: 'new_password', type: 'password', autocomplete: 'new-password', required: true, minlength: 12, maxlength: 200 })),
    field('New password again', h('input', { name: 'confirm', type: 'password', autocomplete: 'new-password', required: true })),
    field('6-digit code from your authenticator app', h('input', { name: 'code', inputmode: 'numeric', pattern: '[0-9]{6}', maxlength: 6, autocomplete: 'one-time-code', required: true })),
    h('div', { class: 'rules' }, h('strong', {}, 'Password rules'), h('ul', {}, PASSWORD_RULES.map((rule) => h('li', {}, rule)))),
    h('p', {}, h('button', { type: 'submit' }, 'Change password')));
  return onSubmit(form,
    (v) => {
      if (!v.current_password) return 'Enter your current password.';
      if ((v.new_password || '').length < 12) return ERRORS.password_too_short;
      if (v.new_password !== v.confirm) return 'The two new passwords are not the same.';
      if (v.new_password === v.current_password) return ERRORS.password_same;
      if (!/^[0-9]{6}$/.test(v.code || '')) return 'The code is 6 digits.';
      return '';
    },
    async (v) => {
      const result = await api('POST', '/admin/auth/password', { current_password: v.current_password, new_password: v.new_password, code: v.code });
      form.reset();
      if (done) await done();
      return result;
    },
    'Password changed. Any other place you were signed in has been signed out.',
    { reload: false },
  );
}

/** After signing in with a temporary password: nothing else works until it's changed. */
function showChangePassword(forced) {
  nav().hidden = true;
  document.getElementById('menu').hidden = true;
  const form = passwordForm(() => start());
  main().replaceChildren(h('div', { class: 'card narrow wide' },
    h('h1', {}, 'Choose a new password'),
    forced ? h('p', { class: 'muted' }, 'You signed in with a temporary password. Choose your own before you continue. Never share it, and nobody at Globe Rush will ask for it.') : '',
    form));
}

async function passwordPage() {
  const form = passwordForm();
  page('Change password',
    h('p', { class: 'muted' }, 'You need your current password and a code from your authenticator app. Lost your phone? Ask another admin to reset your authenticator (see admin/README.md).'),
    h('div', { class: 'card narrow-form' }, form));
}

/** Shows a new temporary password (and key) once, for an admin to hand over privately. */
function showOnce(container, title, s) {
  container.replaceChildren(h('div', { class: 'card secret-card' },
    h('h2', { class: 'flush' }, title),
    h('p', {}, 'Shown only now, and never saved or logged. Give it to them in person or by phone, not in a chat. They must choose their own password at the next sign-in.'),
    h('label', {}, 'Temporary password'), h('div', { class: 'secret' }, s.password),
    s.totp_secret ? [h('label', {}, 'New authenticator key'), h('div', { class: 'secret' }, s.totp_secret), h('label', {}, 'Or this link in an authenticator app'), h('div', { class: 'secret' }, s.otpauth_url)] : '',
    h('p', {}, h('button', { type: 'button', class: 'secondary', onclick: () => container.replaceChildren() }, 'Done, hide this'))));
  container.scrollIntoView?.({ block: 'nearest' });
}

// ---------------------------------------------------------------- idle sign-out

/**
 * The server signs staff out after 15 minutes without a request. Clicks and
 * typing count as activity (a quiet request keeps the session), and a box
 * warns one minute before the end.
 */
const idle = { timer: null, warning: null, minutes: 15, lastTouch: 0 };

function watchIdle(minutes) {
  idle.minutes = minutes;
  clearInterval(idle.timer);
  idle.timer = setInterval(checkIdle, 5000);
  if (!idle.listening) {
    idle.listening = true;
    for (const name of ['pointerdown', 'keydown']) {
      document.addEventListener(name, () => {
        if (!state.me) return;
        if (Date.now() - activity.last > 60_000 && Date.now() - idle.lastTouch > 60_000) {
          idle.lastTouch = Date.now();
          api('GET', '/admin/auth/me').catch(() => {});
        }
      }, { passive: true });
    }
  }
}

function checkIdle() {
  if (!state.me) return;
  const quiet = Date.now() - activity.last;
  const limit = idle.minutes * 60_000;
  if (quiet >= limit) {
    closeIdleWarning();
    clearInterval(idle.timer);
    showLogin('idle');
  } else if (quiet >= limit - 60_000) {
    if (!idle.warning) openIdleWarning(limit - quiet);
  } else {
    closeIdleWarning();
  }
}

function openIdleWarning(msLeft) {
  const seconds = Math.max(1, Math.round(msLeft / 1000));
  const stay = h('button', { type: 'button', onclick: () => act(stay, () => api('GET', '/admin/auth/me'), 'You are still signed in.', { reload: false }).then(closeIdleWarning) }, 'Stay signed in');
  idle.warning = h('div', { class: 'backdrop', id: 'idle-warning' }, h('div', { class: 'dialog', role: 'alertdialog', 'aria-label': 'Signing out soon' },
    h('h2', { class: 'flush' }, 'Still there?'),
    h('p', { class: 'muted' }, `For safety you will be signed out in about ${seconds} seconds because nothing has happened for a while.`),
    h('div', { class: 'actions' }, stay)));
  document.body.append(idle.warning);
  stay.focus();
}

function closeIdleWarning() {
  if (idle.warning) idle.warning.remove();
  idle.warning = null;
}

// ---------------------------------------------------------------- start

async function start() {
  try {
    state.me = await api('GET', '/admin/auth/me');
    state.csrf = state.me.csrf;
    watchIdle(state.me.idle_minutes || 15);
    if (state.me.must_change_password) return showChangePassword(true);
    document.getElementById('who').textContent = `${state.me.email} · ${state.me.role}`;
    window.onhashchange = route;
    await route();
  } catch (error) {
    if (error.status !== 401) showLogin();
  }
}

if (!window.__GR_NO_AUTOSTART__) start();
