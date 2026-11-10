// Screenshot harness only (admin/tools/make-screens.sh): replaces fetch with
// sample data so each console page can be rendered without a server. Never
// served by the API.
'use strict';

(() => {
  const screen = new URLSearchParams(location.search).get('screen') || '';
  const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString();
  const id = (n) => `${String(n).repeat(8).slice(0, 8)}-aaaa-4bbb-8ccc-${String(n).repeat(12).slice(0, 12)}`;
  const me = { id: id(1), email: 'ops@globerush.test', role: 'admin', csrf: 'x' };

  const data = {
    'GET /admin/auth/me': screen === 'login' || screen === 'code' ? [401, { error: 'unauthorized' }] : [200, me],
    'GET /admin/withdrawals': [200, [
      { id: id(2), user_id: id(7), method: 'airtime', amount_rp: 2000, amount_kobo: 200000, status: 'in_review', reason: null, hold_until: day(2), created_at: day(-1), account_last4: '5678' },
      { id: id(3), user_id: id(8), method: 'bank', amount_rp: 5000, amount_kobo: 500000, status: 'held', reason: 'risk_review', hold_until: null, created_at: day(-2), bank_name: 'OPay', account_last4: '4321', resolved_name: 'ADA NGOZI OKAFOR' },
      { id: id(4), user_id: id(9), method: 'bank', amount_rp: 3000, amount_kobo: 300000, status: 'approved', reason: null, hold_until: null, created_at: day(-3), bank_name: 'GTBank', account_last4: '1199', resolved_name: 'EMEKA BELLO' },
      { id: id(5), user_id: id(6), method: 'airtime', amount_rp: 1000, amount_kobo: 100000, status: 'paid', reason: null, hold_until: null, created_at: day(-5), account_last4: '9012' },
      { id: id(6), user_id: id(5), method: 'bank', amount_rp: 4000, amount_kobo: 400000, status: 'failed', reason: 'account_rejected', hold_until: null, created_at: day(-6), bank_name: 'Access Bank', account_last4: '0000', resolved_name: 'TOLU ADEYEMI' },
    ]],
    'GET /admin/users/x': [200, {
      user: { id: id(7), display_name: 'Mama Tolu', country: 'NG', status: 'active', is_adult: true, wallet_frozen_at: null, created_at: day(-40) },
      balances: { rp: { available: 2150, pending: 300 }, xp: { available: 12840, pending: 0 } },
      risk_flags: [{ id: id(3), signal: 'shared_payout_destination', created_at: day(-3), resolved_at: null }],
      withdrawals: [{ method: 'airtime', amount_rp: 1000, amount_kobo: 100000, status: 'paid', created_at: day(-8) }],
      destinations: [{ method: 'airtime', account_last4: '5678', status: 'verified' }, { method: 'bank', bank_name: 'PalmPay', account_last4: '2468', resolved_name: 'TOLULOPE ADEYEMI', status: 'verified' }],
      ledger: [
        { currency: 'RP', amount: 400, reason: 'prize_award', created_at: day(0), available_at: day(1) },
        { currency: 'RP', amount: 5, reason: 'streak', created_at: day(0), available_at: day(1) },
        { currency: 'XP', amount: 34, reason: 'round', created_at: day(0), available_at: day(0) },
        { currency: 'RP', amount: -1000, reason: 'withdrawal', created_at: day(-8), available_at: day(-8) },
      ],
    }],
    'GET /admin/prize-pools': [200, [
      { id: id(2), title: 'Weekly Quick Round prize', sponsor: 'Indomie', mode: 'quick', period_end: day(4), total_rp: 50000, winners_count: 10, status: 'live' },
      { id: id(3), title: 'Daily Puzzle champions', sponsor: 'MTN', mode: 'daily', period_end: day(-1), total_rp: 10000, winners_count: 3, status: 'settled' },
      { id: id(4), title: 'Easter puzzle cup', sponsor: 'Peak Milk', mode: 'quick', period_end: day(30), total_rp: 80000, winners_count: 20, status: 'draft' },
    ]],
    'GET /admin/prize-pools/x/preview': [200, {
      id: id(2), title: 'Weekly Quick Round prize', sponsor: 'Indomie', mode: 'quick', period_start: day(-3), period_end: day(4), total_rp: 50000, status: 'live',
      standings: [
        { rank: 1, user_id: id(7), score: 2140, reached_at: day(-1), prize_rp: 15000 },
        { rank: 2, user_id: id(8), score: 2140, reached_at: day(0), prize_rp: 10000 },
        { rank: 3, user_id: id(9), score: 1985, reached_at: day(-2), prize_rp: 7500 },
        { rank: 4, user_id: id(6), score: 1810, reached_at: day(-1), prize_rp: 5000 },
      ],
    }],
    'GET /admin/sponsor-campaigns': [200, { campaigns: [
      { sponsor: 'Indomie', placement: 'continue', status: 'draft', views_used: 0, budget_views: 10000, billable_kobo: 0, spent_rp: 0 },
    ], daily: [] }],
    'GET /admin/finance': [200, {
      month: { adIncomeKobo: 182450000, sponsorKobo: 50000000, payoutsKobo: 61200000, limitKobo: 72980000, pct: 40 },
      days: Array.from({ length: 8 }, (_, i) => ({ day: day(-i).slice(0, 10), ad_income_kobo: 6000000 + i * 120000, admob_usd_micros: Math.round(((6000000 + i * 120000) / 150000) * 1e6), admob_usd_to_kobo: 150000, sponsor_kobo: i === 2 ? 50000000 : 0, payouts_kobo: 1800000 + i * 50000 })),
    }],
    'GET /admin/adjustments': [200, [
      { id: id(2), user_id: id(7), amount_rp: 2000, reason: 'Prize credited to the wrong account', requested_by: 'tunde@globerush.test', created_at: day(0) },
    ]],
    'GET /admin/config/NG': [200, { version: 6, config: { currency: 'NGN', timezone: 'Africa/Lagos', daily_rp_cap: 300, daily_rewarded_views: 10, rp_to_minor_unit_rate: null, min_payout: { bank: null, airtime: null }, review_window_hours: 24, first_withdrawal_hold_hours: 72, payout_guardrail_pct: 40, flags: { referrals: false, sponsored_videos: false } } }],
    'GET /admin/daily-puzzles': [200, [0, 1, 2].map((i) => ({ date: day(i).slice(0, 10), number: 142 + i, generator: 1, rules_version: 2 }))],
    'GET /admin/payouts/status': [200, { providers: [{ name: 'flutterwave', kind: 'FlutterwaveProvider' }], withdrawals: { in_review: 4, held: 1, approved: 2, paid: 37, failed: 2 }, webhooks: [{ provider: 'flutterwave', last: day(0), total: 41 }] }],
    'GET /admin/audit': [200, [
      { at: day(0), actor: 'staff:ops@globerush.test', action: 'approve', entity: 'withdrawal', entity_id: id(4), after: {} },
      { at: day(0), actor: 'system:send-payouts', action: 'sending', entity: 'withdrawal', entity_id: id(5), after: { attempt: 1 } },
      { at: day(-1), actor: 'webhook:flutterwave', action: 'paid', entity: 'withdrawal', entity_id: id(5), after: { transfer_id: '4421' } },
      { at: day(-1), actor: 'staff:ops@globerush.test', action: 'login', entity: 'staff_user', entity_id: id(1), after: null },
    ]],
    'GET /admin/staff': [200, [
      { id: id(1), email: 'ops@globerush.test', role: 'admin', status: 'active', last_login_at: day(0) },
      { id: id(2), email: 'tunde@globerush.test', role: 'admin', status: 'active', last_login_at: day(-1) },
      { id: id(3), email: 'review@globerush.test', role: 'reviewer', status: 'active', last_login_at: day(-2) },
      { id: id(4), email: 'old@globerush.test', role: 'viewer', status: 'disabled', last_login_at: day(-30) },
    ]],
  };

  window.fetch = async (url) => {
    const path = String(url).split('?')[0].replace(/[0-9a-f-]{36}/g, 'x');
    const [status, body] = data[`GET ${path}`] || [200, {}];
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  window.addEventListener('load', () => {
    if (screen === 'code') setTimeout(() => showCode(), 50);
    if (screen === 'editincome') setTimeout(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Edit')?.click(), 400);
  });
})();
