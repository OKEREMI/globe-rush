// Screenshot harness only (admin/tools/make-screens.sh): replaces fetch with
// sample data so each console page can be rendered without a server. Never
// served by the API (it isn't in the allow-list).
'use strict';

(() => {
  const screen = new URLSearchParams(location.search).get('screen') || '';
  const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString();
  const hours = (offset) => new Date(Date.now() + offset * 3600000).toISOString();
  const minutes = (offset) => new Date(Date.now() + offset * 60000).toISOString();
  const id = (n) => `${String(n).repeat(8).slice(0, 8)}-aaaa-4bbb-8ccc-${String(n).repeat(12).slice(0, 12)}`;
  const paged = (rows, total = rows.length) => ({ rows, total, page: 1, page_size: 25 });
  const me = { id: id(1), email: 'ops@globerush.test', role: 'admin', csrf: 'x', idle_minutes: 15, login_codes: true };

  const withdrawals = [
    { id: id(2), user_id: id(7), method: 'airtime', amount_rp: 2000, amount_kobo: 200000, status: 'in_review', reason: null, hold_until: null, created_at: hours(-3), account_last4: '5678' },
    { id: id(3), user_id: id(8), method: 'bank', amount_rp: 5000, amount_kobo: 500000, status: 'held', reason: 'payout_limit', hold_until: null, created_at: day(-1), bank_name: 'OPay', account_last4: '4321', resolved_name: 'ADA NGOZI OKAFOR' },
    { id: id(4), user_id: id(9), method: 'bank', amount_rp: 3000, amount_kobo: 300000, status: 'approved', reason: null, hold_until: null, created_at: day(-2), bank_name: 'GTBank', account_last4: '1199', resolved_name: 'EMEKA BELLO' },
    { id: id(5), user_id: id(6), method: 'airtime', amount_rp: 1000, amount_kobo: 100000, status: 'paid', reason: null, hold_until: null, created_at: day(-3), account_last4: '9012' },
    { id: id(6), user_id: id(5), method: 'bank', amount_rp: 4000, amount_kobo: 400000, status: 'failed', reason: 'account_rejected', hold_until: null, created_at: day(-4), bank_name: 'Access Bank', account_last4: '0000', resolved_name: 'TOLU ADEYEMI' },
  ];
  const players = [
    { id: id(7), name: 'Mama Tolu', name_generated: false, phone_last4: '5678', country: 'NG', status: 'active', frozen: false, is_adult: true, rp_available: 2150, created_at: day(-40), last_active: hours(-1) },
    { id: id(8), name: 'Player 4821', name_generated: true, phone_last4: '4321', country: 'NG', status: 'active', frozen: true, is_adult: true, rp_available: 5000, created_at: day(-12), last_active: hours(-5) },
    { id: id(9), name: 'Emeka', name_generated: false, phone_last4: '1199', country: 'NG', status: 'active', frozen: false, is_adult: true, rp_available: 340, created_at: day(-9), last_active: day(-1) },
    { id: id(6), name: 'Player 7710', name_generated: true, phone_last4: '9012', country: 'NG', status: 'active', frozen: false, is_adult: false, rp_available: 0, created_at: day(-3), last_active: day(-2) },
    { id: id(5), name: 'Tolu A.', name_generated: false, phone_last4: '2468', country: 'NG', status: 'deleted', frozen: false, is_adult: true, rp_available: 0, created_at: day(-60), last_active: day(-20) },
  ];
  const pool = {
    id: id(2), title: 'Weekly Quick Round prize', sponsor: 'Indomie', mode: 'quick', rules: 'Your best single Quick Round this week counts. Ties go to whoever reached the score first. Boosted and offline rounds never count. Free to enter; adults 18+ only.',
    period_start: day(-3), period_end: screen === 'settled' ? day(-1) : day(4), total_rp: 50000, winners_count: 5, prizes: [20000, 12000, 8000, 6000, 4000],
    status: screen === 'settled' ? 'settled' : 'live',
  };
  const standings = [
    { rank: 1, user_id: id(7), score: 2140, reached_at: day(-1), prize_rp: 20000 },
    { rank: 2, user_id: id(8), score: 2140, reached_at: hours(-6), prize_rp: 12000 },
    { rank: 3, user_id: id(9), score: 1985, reached_at: day(-2), prize_rp: 8000 },
    { rank: 4, user_id: id(6), score: 1810, reached_at: day(-1), prize_rp: 6000 },
    { rank: 5, user_id: id(5), score: 1700, reached_at: day(-2), prize_rp: 4000 },
    { rank: 6, user_id: id(4), score: 1650, reached_at: day(-1), prize_rp: 0 },
  ];

  const data = {
    'GET /admin/auth/me': screen === 'login' || screen === 'code' ? [401, { error: 'unauthorized' }] : [200, me],
    'GET /admin/overview': [200, {
      country: 'NG', players_today: 1284, new_players_today: 96, rounds_today: 9410, daily_today: 1022, rp_given_today: 18450,
      withdrawals_waiting: 2, oldest_waiting_at: day(-1), paid_today: 37, paid_today_kobo: 6120000, open_risk_flags: 3, held_or_paused: 2, pending_adjustments: 1,
      month: { adIncomeKobo: 182450000, sponsorKobo: 50000000, payoutsKobo: 61200000, limitKobo: 72980000, pct: 40 }, limit_used_pct: 83.9, live_pools: 2,
      pools_ending: [{ id: id(2), title: 'Weekly Quick Round prize', sponsor: 'Indomie', total_rp: 50000, period_end: day(4) }, { id: id(3), title: 'Daily Puzzle champions', sponsor: 'MTN', total_rp: 10000, period_end: day(6) }],
    }],
    'GET /admin/withdrawals': [200, paged(withdrawals, 41)],
    'GET /admin/users': [200, paged(players, 1284)],
    'GET /admin/users/x': [200, {
      user: { id: id(7), name: 'Mama Tolu', display_name: 'Mama Tolu', country: 'NG', status: 'active', is_adult: true, wallet_frozen_at: null, created_at: day(-40), phone_last4: '5678', last_active: hours(-1), rounds: 412, daily_puzzles: 37 },
      balances: { rp: { available: 2150, pending: 300 }, xp: { available: 12840, pending: 0 } },
      risk_flags: [{ id: id(3), signal: 'shared_payout_destination', created_at: day(-3), resolved_at: null }],
      withdrawals: [{ method: 'airtime', amount_rp: 1000, amount_kobo: 100000, status: 'paid', reason: null, created_at: day(-8) }],
      destinations: [{ method: 'airtime', account_last4: '5678', status: 'verified', created_at: day(-30) }, { method: 'bank', bank_name: 'PalmPay', account_last4: '2468', resolved_name: 'TOLULOPE ADEYEMI', status: 'verified', created_at: day(-9) }],
      devices: [{ device: '9f2c41a7be', integrity_verdict: null, first_seen: day(-40), last_seen: hours(-1), other_accounts: 0 }, { device: '13d08e5c2a', integrity_verdict: null, first_seen: day(-5), last_seen: day(-4), other_accounts: 2 }],
      freeze_history: [{ action: 'unfreeze_wallet', actor: 'staff:review@globerush.test', reason: 'Checked: her daughter shares the phone', at: day(-2) }, { action: 'freeze_wallet', actor: 'staff:review@globerush.test', reason: 'Payout account used by another player', at: day(-3) }],
      notes: [{ id: id(4), body: 'Called her on 7 Nov. Her daughter also plays on the same phone; both accounts are genuine.', created_at: day(-2), staff: 'review@globerush.test' }],
      ledger: [], referrals: [],
    }],
    'GET /admin/users/x/ledger': [200, paged([
      { id: 1, currency: 'RP', amount: 400, reason: 'prize_award', created_at: hours(-2), available_at: hours(22) },
      { id: 2, currency: 'RP', amount: 5, reason: 'streak', created_at: hours(-3), available_at: hours(21) },
      { id: 3, currency: 'XP', amount: 34, reason: 'round', created_at: hours(-3), available_at: hours(-3) },
      { id: 4, currency: 'RP', amount: -1000, reason: 'withdrawal', created_at: day(-8), available_at: day(-8) },
    ], 236)],
    'GET /admin/users/x/risk': [200, {
      score: 80, state: 'pause', strong: 80, network: 0,
      parts: [{ signal: 'device_farm', weight: 45, flags: 1, network: false }, { signal: 'robotic_timing', weight: 35, flags: 1, network: false }, { signal: 'shared_network', weight: 10, flags: 2, network: true }],
      thresholds: { hold: 40, pause: 70, network_cap: 15 },
      flags: [
        { id: id(5), signal: 'device_farm', reasons: ['5 accounts sign in on the same device.'], created_at: hours(-6), resolved_at: null },
        { id: id(6), signal: 'robotic_timing', reasons: ['Answer times over the last 5 rounds hardly vary (2.1% spread over 68 answers; people usually vary 30% or more).'], created_at: hours(-3), resolved_at: null },
        { id: id(8), signal: 'shared_network', reasons: ['9 accounts used the same network address within 24 hours (common on mobile networks).'], created_at: hours(-2), resolved_at: null },
      ],
      withheld: [{ id: id(9), amount: 34, reason: 'round', status: 'pending', created_at: hours(-1) }, { id: id(4), amount: 20, reason: 'challenge', status: 'pending', created_at: hours(-1) }],
      withheld_pending_rp: 54, changes: [],
    }],
    'GET /admin/risk': [200, paged([
      { id: id(8), name: 'Player 4821', risk_score: 80, risk_state: 'pause', signals: ['device_farm', 'robotic_timing', 'shared_network'], open_flags: 4, withheld_rp: 54, last_flagged: hours(-2) },
      { id: id(9), name: 'Emeka', risk_score: 45, risk_state: 'hold', signals: ['impossible_streak'], open_flags: 1, withheld_rp: 0, last_flagged: hours(-5) },
      { id: id(7), name: 'Mama Tolu', risk_score: 15, risk_state: 'ok', signals: ['multiple_accounts_on_device'], open_flags: 1, withheld_rp: 0, last_flagged: day(-3) },
      { id: id(6), name: 'Player 7710', risk_score: 15, risk_state: 'ok', signals: ['shared_network', 'network_signup_burst'], open_flags: 2, withheld_rp: 0, last_flagged: day(-1) },
    ], 4)],
    'GET /admin/prize-pools': [200, paged([
      { id: id(2), title: 'Weekly Quick Round prize', sponsor: 'Indomie', mode: 'quick', period_start: day(-3), period_end: day(4), total_rp: 50000, winners_count: 5, status: 'live' },
      { id: id(3), title: 'Daily Puzzle champions', sponsor: 'MTN', mode: 'daily', period_start: day(-8), period_end: day(-1), total_rp: 10000, winners_count: 3, status: 'settled' },
      { id: id(4), title: 'Easter puzzle cup', sponsor: 'Peak Milk', mode: 'quick', period_start: day(25), period_end: day(30), total_rp: 80000, winners_count: 20, status: 'draft' },
    ])],
    'GET /admin/prize-pools/x/preview': [200, screen === 'settled'
      ? { ...pool, standings: [], winners: standings.slice(0, 5).map((s) => ({ rank: s.rank, user_id: s.user_id, score: s.score, reached_at: s.reached_at, rp_amount: s.prize_rp, credited_at: hours(-20) })), credited_rp: 50000 }
      : { ...pool, standings, winners: [], credited_rp: 0 }],
    'GET /admin/sponsors': [200, paged([
      { id: id(2), name: 'Indomie', contact: 'brand@indomie.example', campaigns: 1, prize_pools: 2, paid_kobo: 50000000, created_at: day(-20) },
      { id: id(3), name: 'MTN', contact: 'sponsorships@mtn.example', campaigns: 0, prize_pools: 1, paid_kobo: 25000000, created_at: day(-15) },
      { id: id(4), name: 'Peak Milk', contact: '', campaigns: 0, prize_pools: 1, paid_kobo: 0, created_at: day(-2) },
    ])],
    'GET /admin/sponsors/x': [200, {
      sponsor: { id: id(2), name: 'Indomie', contact: 'brand@indomie.example', created_at: day(-20) },
      campaigns: [{ id: id(5), placement: 'continue', status: 'draft', budget_views: 10000, views_used: 0, rp_per_view: 0, price_per_view_kobo: 5000, created_at: day(-10) }],
      payments: [{ id: id(6), amount_kobo: 30000000, received_on: day(-2).slice(0, 10), reference: 'GTB-TRF-88213', entered_by: 'ops@globerush.test' }, { id: id(7), amount_kobo: 20000000, received_on: day(-12).slice(0, 10), reference: 'GTB-TRF-80107', entered_by: 'ops@globerush.test' }],
      paid_kobo: 50000000,
      pools: [{ id: id(2), title: 'Weekly Quick Round prize', mode: 'quick', status: 'live', total_rp: 50000, period_end: day(4) }, { id: id(8), title: 'October weekly prize', mode: 'quick', status: 'settled', total_rp: 40000, period_end: day(-12) }],
    }],
    'GET /admin/sponsor-campaigns': [200, { campaigns: [{ sponsor: 'Indomie', placement: 'continue', status: 'draft', views_used: 0, budget_views: 10000, billable_kobo: 0, spent_rp: 0 }], daily: [] }],
    'GET /admin/finance': [200, {
      month: { adIncomeKobo: 182450000, sponsorKobo: 50000000, payoutsKobo: 61200000, limitKobo: 72980000, pct: 40 },
      days: Array.from({ length: 10 }, (_, i) => ({ day: day(-i).slice(0, 10), ad_income_kobo: 6000000 + i * 120000, admob_usd_micros: Math.round(((6000000 + i * 120000) / 150000) * 1e6), admob_usd_to_kobo: 150000, sponsor_kobo: i === 2 ? 30000000 : 0, payouts_kobo: 1800000 + i * 50000 })),
      from: day(-30).slice(0, 10), to: day(0).slice(0, 10),
    }],
    'GET /admin/adjustments': [200, [{ id: id(2), user_id: id(7), amount_rp: 2000, reason: 'Prize credited to the wrong account', requested_by: 'tunde@globerush.test', created_at: hours(-4) }]],
    'GET /admin/config/NG': [200, { version: 9, config: { currency: 'NGN', timezone: 'Africa/Lagos', daily_rp_cap: 300, daily_rewarded_views: 10, rp_to_minor_unit_rate: null, min_payout: { bank: null, airtime: null }, review_window_hours: 24, first_withdrawal_hold_hours: 72, payout_guardrail_pct: 40, flags: { referrals: false, sponsored_videos: false, bank_logos: false } } }],
    'GET /admin/daily-puzzles': [200, [0, 1, 2, 3, 4].map((i) => ({ date: day(i).slice(0, 10), number: 142 + i, generator: 1, rules_version: 2 }))],
    'GET /admin/payouts/status': [200, { providers: [{ name: 'flutterwave', kind: 'FlutterwaveProvider' }], withdrawals: { in_review: 4, held: 1, approved: 2, paid: 37, failed: 2 }, webhooks: [{ provider: 'flutterwave', last: hours(-2), total: 41 }] }],
    'GET /admin/staging/login-codes': [200, { window_minutes: 15, codes: [
      { phone: '0905•••7731', code: '482913', sent_at: minutes(-1), expires_at: minutes(4) },
      { phone: '0803•••4521', code: '157204', sent_at: minutes(-3), expires_at: minutes(2) },
      { phone: '0816•••0098', code: '930661', sent_at: minutes(-9), expires_at: minutes(-4) },
    ] }],
    'GET /admin/audit': [200, paged([
      { at: hours(-1), actor: 'staff:ops@globerush.test', action: 'export', entity: 'export', entity_id: 'withdrawals', after: { format: 'xlsx', filters: { status: 'paid' }, rows: 37 } },
      { at: hours(-2), actor: 'staff:ops@globerush.test', action: 'approve', entity: 'withdrawal', entity_id: id(4), after: {} },
      { at: hours(-2), actor: 'system:send-payouts', action: 'sending', entity: 'withdrawal', entity_id: id(5), after: { attempt: 1 } },
      { at: hours(-3), actor: 'webhook:flutterwave', action: 'paid', entity: 'withdrawal', entity_id: id(5), after: { transfer_id: '4421' } },
      { at: hours(-5), actor: 'staff:review@globerush.test', action: 'add_note', entity: 'user', entity_id: id(7), after: { body: 'Called her on 7 Nov.' } },
      { at: day(-1), actor: 'staff:ops@globerush.test', action: 'login', entity: 'staff_user', entity_id: id(1), after: null },
    ], 1832)],
    'GET /admin/staff': [200, [
      { id: id(1), email: 'ops@globerush.test', role: 'admin', status: 'active', last_login_at: hours(-1) },
      { id: id(2), email: 'tunde@globerush.test', role: 'admin', status: 'active', last_login_at: day(-1) },
      { id: id(3), email: 'review@globerush.test', role: 'reviewer', status: 'active', last_login_at: day(-2) },
      { id: id(4), email: 'old@globerush.test', role: 'viewer', status: 'disabled', last_login_at: day(-30) },
    ]],
  };

  window.fetch = async (url) => {
    const path = String(url).split('?')[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'x');
    if (path.startsWith('/admin/export/')) {
      return new Response('file', { status: 200, headers: { 'x-export-rows': '37', 'content-disposition': 'attachment; filename="globe-rush-withdrawals.csv"' } });
    }
    const [status, body] = data[`GET ${path}`] || [200, {}];
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  URL.createObjectURL = () => 'about:blank';
  HTMLAnchorElement.prototype.click = function click() {
    if (!this.hasAttribute('download')) this.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  };

  const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
  window.addEventListener('load', () => {
    setTimeout(() => {
      if (screen === 'code') showCode();
      if (screen === 'editincome') button('Edit')?.click();
      if (screen === 'approve') button('Approve')?.click();
      if (screen === 'menu') document.getElementById('menu').click();
      if (screen === 'idle') openIdleWarning(45000);
      if (screen === 'export') button('Export Excel')?.click();
      if (screen === 'clear') button('Clear player')?.click();
      if (screen === 'riskplayer') document.querySelector('h2:nth-of-type(1)');
    }, 500);
  });
})();
