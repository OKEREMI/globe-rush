import 'package:app/core/app_services.dart';
import 'package:app/features/home/home_screen.dart';
import 'package:app/features/prizes/prize_details_screen.dart';
import 'package:app/features/prizes/prize_store.dart';
import 'package:app/features/profile/delete_account_sheet.dart';
import 'package:app/features/profile/profile_screen.dart';
import 'package:app/features/referrals/invite_screen.dart';
import 'package:app/features/referrals/invite_sheet.dart';
import 'package:app/features/rounds/result_screen.dart';
import 'package:app/features/rounds/round_repository.dart';
import 'package:app/features/wallet/add_account_screen.dart';
import 'package:app/features/wallet/bank_picker_screen.dart';
import 'package:app/features/wallet/wallet_store.dart';
import 'package:app/features/wallet/withdraw_screen.dart';
import 'package:app/features/wallet/withdrawal_status_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../support/test_app.dart';
import 'm7a_golden_test.dart' show expectGolden, home, loadFont, pumpScreen;

String inHours(int hours) => DateTime.now().toUtc().add(Duration(hours: hours)).toIso8601String();

Map<String, dynamic> wallet() => {
  'available': 2150,
  'pending': 300,
  'next_release_at': inHours(18),
  'frozen': false,
  'available_kobo': 215000,
  'today_rp': 120,
  'daily_rp_cap': 300,
  'next_payout_at': null,
  'open_withdrawals': <Object>[],
  'payout_methods': {
    'bank': {'min_kobo': 100000, 'fee_kobo': 0},
    'airtime': {'min_kobo': 20000, 'fee_kobo': 0},
  },
  'rate': {'rp': 1, 'minor_units': 100},
  'prize_pools': [
    {'id': 'p1', 'sponsor': 'Sponsor', 'title': 'Weekly prize', 'total_rp': 50000, 'period_end': '2026-11-15T22:59:00Z'},
  ],
};

const activity = [
  {'id': 1, 'amount': 400, 'reason': 'prize_award', 'ref_type': 'prize_award', 'created_at': '2026-11-10T08:14:00Z', 'available_at': '2099-01-01T00:00:00Z'},
  {'id': 2, 'amount': 50, 'reason': 'streak', 'ref_type': 'streak', 'created_at': '2026-11-10T07:50:00Z', 'available_at': '2026-11-10T07:50:00Z'},
  {'id': 3, 'amount': 34, 'reason': 'round', 'ref_type': 'round', 'created_at': '2026-11-09T21:03:00Z', 'available_at': '2026-11-09T21:03:00Z'},
  {
    'id': 4, 'amount': -1000, 'reason': 'withdrawal', 'ref_type': 'withdrawal', 'created_at': '2026-11-03T10:00:00Z',
    'available_at': '2026-11-03T10:00:00Z', 'withdrawal_status': 'paid', 'withdrawal_method': 'airtime',
  },
];

Map<String, dynamic> withdrawal(String status, {String? holdUntil}) => {
  'id': '11111111-2222-4333-8444-555555555555',
  'method': 'airtime',
  'amount_rp': 2000,
  'amount_kobo': 200000,
  'fee_kobo': 0,
  'status': status,
  'hold_until': holdUntil,
  'reason': null,
  'created_at': '2026-11-10T08:00:00Z',
};

Map<String, dynamic> pool() => {
  'id': 'p1',
  'sponsor': 'Sponsor',
  'mode': 'quick',
  'title': 'Weekly prize',
  'rules': 'Your best single Quick Round this week counts. Ties go to whoever reached the score first. '
      'Boosted and offline rounds don\'t count. Free to enter; adults 18+ only.',
  'period_start': '2026-11-09T00:00:00Z',
  'period_end': '2026-11-15T22:59:00Z',
  'total_rp': 50000,
  'winners_count': 10,
  'prizes': [15000, 10000, 7500, 5000, 4000, 3000, 2000, 1500, 1000, 1000],
  'status': 'live',
  'you': {'rank': 4, 'score': 2140, 'of': 1832},
  'top': [
    for (var i = 1; i <= 10; i += 1) {'rank': i, 'score': 2600 - i * 60, 'is_you': i == 4},
  ],
  'winners': <Object>[],
  'adults_only': false,
};

const referrals = {
  'enabled': true,
  'code': 'K7MPQ2X',
  'link': 'https://play.google.com/store/apps/details?id=app&referrer=gr_code%3DK7MPQ2X',
  'reward_kobo': 100000,
  'play_days_needed': 3,
  'monthly_cap': 10,
  'this_month': 1,
  'friends': [
    {'status': 'paid', 'play_days': 3},
    {'status': 'playing', 'play_days': 2},
    {'status': 'joined', 'play_days': 0},
  ],
};

/// As the server sends them (tidied, the most-used first), from Flutterwave's list.
const banks = [
  {'code': '100004', 'name': 'OPay', 'pinned': 1},
  {'code': '100033', 'name': 'PalmPay', 'pinned': 2},
  {'code': '090405', 'name': 'Moniepoint', 'pinned': 3},
  {'code': '090267', 'name': 'Kuda', 'pinned': 4},
  {'code': '058', 'name': 'GTBank', 'pinned': 5},
  {'code': '044', 'name': 'Access Bank', 'pinned': 6},
  {'code': '057', 'name': 'Zenith Bank', 'pinned': 7},
  {'code': '011', 'name': 'First Bank', 'pinned': 8},
  {'code': '033', 'name': 'UBA', 'pinned': 9},
  {'code': '110005', 'name': '3Line Card Management', 'pinned': null},
  {'code': '120001', 'name': '9 Payment Service Bank', 'pinned': null},
  {'code': '070', 'name': 'Fidelity Bank', 'pinned': null},
  {'code': '214', 'name': 'First City Monument Bank', 'pinned': null},
  {'code': '100022', 'name': 'GoMoney', 'pinned': null},
  {'code': '090497', 'name': 'Palmcoast Microfinance Bank', 'pinned': null},
  {'code': '076', 'name': 'Polaris Bank', 'pinned': null},
  {'code': '221', 'name': 'Stanbic IBTC Bank', 'pinned': null},
  {'code': '232', 'name': 'Sterling Bank', 'pinned': null},
  {'code': '035', 'name': 'Wema Bank', 'pinned': null},
];

BankList bankList() => BankList(
  [for (final b in banks) Bank(b['code']! as String, b['name']! as String, pinned: b['pinned'] as int?)],
);

Future<AppServices> servicesFor(WidgetTester tester) async {
  final server = FakeServer((path, body) {
    return switch (path) {
      '/v1/home' => jsonResponse({...home(), 'joined_at': '2026-09-01T00:00:00Z'}),
      '/v1/settings' => jsonResponse({'large_text': false, 'calm_mode': false, 'sound': true, 'haptics': true}),
      '/v1/daily/today' => jsonResponse({
        'date': '2031-05-14',
        'number': 142,
        'status': 'available',
        'seconds_to_reset': 22360,
        'streak': {'current': 7, 'longest': 23},
        'result': null,
        'rank': null,
      }),
      '/v1/challenges/today' => jsonResponse({'challenges': <Object>[]}),
      '/v1/wallet' => jsonResponse(wallet()),
      '/v1/wallet/activity' => jsonResponse({'items': activity}),
      '/v1/referrals' => jsonResponse(referrals),
      '/v1/banks' => jsonResponse({'banks': banks, 'logos': false}),
      '/v1/payout-destinations' => jsonResponse({'destinations': <Object>[], 'has_legal_name': false}),
      '/v1/notices' => jsonResponse({
        'notices': [
          {'kind': 'prize', 'at': '2026-11-10T09:00:00Z', 'title': 'Weekly prize', 'rank': 4, 'rp': 5000, 'status': null},
          {'kind': 'withdrawal', 'at': '2026-11-10T08:00:00Z', 'title': 'airtime', 'rank': null, 'rp': 1000, 'status': 'paid'},
        ],
      }),
      _ => errorResponse('not_found', 404),
    };
  });
  final services = (await tester.runAsync(() => buildServices(server)))!.$1;
  await tester.runAsync(services.home.load);
  await tester.runAsync(services.referrals.load);
  return services;
}

const outcome = RoundOutcome(
  kind: RoundOutcomeKind.verified,
  score: 2140,
  correct: 17,
  attempted: 18,
  accuracyBp: 9444,
  bestCombo: 6,
  stars: 3,
  xp: 45,
  newBest: true,
  weeklyRank: 412,
);

/// Lets the stores' fake requests finish, then draws the frame.
Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 3; i += 1) {
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
    await tester.pump();
  }
}

void main() {
  setUpAll(() async {
    await loadFont('Fredoka');
    await loadFont('Inter');
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final (suffix, scale) in const [('', 1.0), ('_large', 1.25)]) {
    final large = scale > 1;

    Future<void> shot(
      WidgetTester tester,
      String name,
      Widget Function(AppServices) screen, {
      double height = 844,
      double largeHeight = 1000,
    }) async {
      final services = await servicesFor(tester);
      await pumpScreen(tester, screen(services), scale, height: large ? largeHeight : height);
      await settle(tester);
      await expectGolden('m5_$name$suffix');
      services.sync.stop();
      await tester.pumpWidget(const SizedBox());
    }

    testWidgets('Wallet$suffix', (t) => shot(t, 'wallet', (s) => HomeScreen(services: s, initialTab: AppTab.wallet), height: 1500, largeHeight: 1800));

    testWidgets('Withdraw$suffix', (t) => shot(t, 'withdraw', (s) => WithdrawScreen(services: s, wallet: WalletData.fromJson(wallet())), largeHeight: 1080));

    testWidgets('Add account$suffix', (t) => shot(t, 'add_account', (s) => AddAccountScreen(services: s, needsLegalName: true), largeHeight: 960));

    testWidgets('Withdrawal in review$suffix', (t) => shot(
      t,
      'withdrawal_review',
      (s) => WithdrawalStatusScreen(services: s, withdrawalId: 'x', first: Withdrawal.fromJson(withdrawal('in_review', holdUntil: '2026-11-13T08:00:00Z'))),
      largeHeight: 1000,
    ));

    testWidgets('Withdrawal failed$suffix', (t) => shot(
      t,
      'withdrawal_failed',
      (s) => WithdrawalStatusScreen(services: s, withdrawalId: 'x', first: Withdrawal.fromJson(withdrawal('failed'))),
    ));

    testWidgets('Prize details$suffix', (t) => shot(
      t,
      'prize_details',
      (s) => PrizeDetailsScreen(services: s, poolId: 'p1', pool: PrizePool.fromJson(pool())),
      height: 1450,
      largeHeight: 1750,
    ));

    testWidgets('Result with prize card$suffix', (t) => shot(
      t,
      'result_prize',
      (s) => ResultScreen(services: s, outcome: outcome, prizePools: [PrizePool.fromJson(pool())]),
      largeHeight: 1060,
    ));

    testWidgets('Invite sheet$suffix', (t) => shot(
      t,
      'invite_sheet',
      (s) => Stack(
        children: [
          ResultScreen(services: s, outcome: outcome),
          const ModalBarrier(color: Color(0x8C9A9DB0), dismissible: false),
          Align(
            alignment: Alignment.bottomCenter,
            child: Material(color: Colors.transparent, child: InviteSheet(services: s, summary: s.referrals.summary!)),
          ),
        ],
      ),
      largeHeight: 1000,
    ));

    testWidgets('Invite progress$suffix', (t) => shot(t, 'invite', (s) => InviteScreen(services: s), height: 1150, largeHeight: 1400));

    testWidgets('Delete account$suffix', (t) => shot(
      t,
      'delete_account',
      (s) => Scaffold(
        backgroundColor: const Color(0xFF8A8DA0),
        body: Align(
          alignment: Alignment.bottomCenter,
          child: Material(
            color: Colors.white,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
            child: DeleteAccountSheet(
              services: s,
              summary: const {
                'available_rp': 2150, 'pending_rp': 300, 'unsent_withdrawal_rp': 0,
                'can_withdraw_first': true, 'withdrawal_in_progress': false,
              },
            ),
          ),
        ),
      ),
    ));

    testWidgets('Home notices$suffix', (t) => shot(t, 'home_notices', (s) => HomeScreen(services: s), height: 1000, largeHeight: 1200));

    testWidgets('Bank picker$suffix', (t) => shot(t, 'bank_picker', (s) => BankPickerScreen(list: bankList()), height: 1500, largeHeight: 1700));

    testWidgets('Bank picker search$suffix', (t) => shot(t, 'bank_picker_search', (s) => BankPickerScreen(list: bankList(), initialQuery: 'pay')));

    testWidgets('Profile$suffix', (t) => shot(t, 'profile', (s) => ProfileScreen(services: s), height: 1250, largeHeight: 1550));
  }
}
