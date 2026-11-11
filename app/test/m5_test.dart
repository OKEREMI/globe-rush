import 'dart:math';

import 'package:app/core/app_services.dart';
import 'package:app/core/platform/install_referrer.dart';
import 'package:app/features/home/notices_card.dart';
import 'package:app/features/profile/delete_account_sheet.dart';
import 'package:app/features/referrals/invite_sheet.dart';
import 'package:app/features/referrals/referral_store.dart';
import 'package:app/features/wallet/add_account_screen.dart';
import 'package:app/features/wallet/bank_avatar.dart';
import 'package:app/features/wallet/bank_picker_screen.dart';
import 'package:app/features/wallet/money.dart';
import 'package:app/features/wallet/wallet_store.dart';
import 'package:app/features/wallet/wallet_tab.dart';
import 'package:app/features/wallet/withdraw_screen.dart';
import 'package:app/features/wallet/withdrawal_status_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'm7a_test.dart' show homeJson, pumpApp, servicesFor;
import 'support/test_app.dart';

const rate = {'rp': 1, 'minor_units': 100};

Map<String, dynamic> walletJson({Map<String, dynamic>? rate = rate, List<Map<String, dynamic>> open = const []}) => {
  'available': 2150,
  'pending': 300,
  'next_release_at': null,
  'frozen': false,
  'available_kobo': rate == null ? null : 215000,
  'today_rp': 120,
  'daily_rp_cap': 300,
  'next_payout_at': null,
  'open_withdrawals': open,
  'payout_methods': {
    'bank': {'min_kobo': 100000, 'fee_kobo': 0},
    'airtime': {'min_kobo': 20000, 'fee_kobo': 0},
  },
  'rate': rate,
  'prize_pools': [
    {'id': 'pool-1', 'sponsor': 'Sponsor', 'title': 'Weekly prize', 'total_rp': 50000, 'period_end': '2026-11-15T23:00:00Z'},
  ],
};

Map<String, dynamic> withdrawalJson(String status) => {
  'id': '11111111-2222-4333-8444-555555555555',
  'method': 'airtime',
  'amount_rp': 400,
  'amount_kobo': 40000,
  'fee_kobo': 0,
  'status': status,
  'hold_until': null,
  'reason': null,
  'created_at': '2026-11-10T08:00:00Z',
};

Map<String, dynamic> referralsJson({bool enabled = true}) => {
  'enabled': enabled,
  'code': enabled ? 'ABC2345' : null,
  'link': enabled ? 'https://play.google.com/store/apps/details?id=x&referrer=gr_code%3DABC2345' : null,
  'reward_kobo': 100000,
  'play_days_needed': 3,
  'monthly_cap': 10,
  'this_month': 1,
  'friends': [
    {'status': 'playing', 'play_days': 2},
  ],
};

class FakeReferrer implements InstallReferrer {
  FakeReferrer(this.value);
  final String? value;
  @override
  Future<String?> read() async => value;
}

Handler moneyServer({
  Map<String, dynamic>? wallet,
  bool referrals = true,
  List<Map<String, dynamic>> withdrawalBodies = const [],
  int failWithdrawals = 0,
  Map<String, dynamic>? deletion,
}) {
  var failures = failWithdrawals;
  return (path, body) {
    switch (path) {
      case '/v1/home':
        return jsonResponse({...homeJson(), 'joined_at': '2026-10-01T00:00:00Z'});
      case '/v1/wallet':
        return jsonResponse(wallet ?? walletJson());
      case '/v1/wallet/activity':
        return jsonResponse({
          'items': [
            {'id': 1, 'amount': 400, 'reason': 'prize_award', 'ref_type': 'prize_award', 'created_at': '2026-11-10T08:14:00Z', 'available_at': '2099-01-01T00:00:00Z'},
            {'id': 2, 'amount': -1000, 'reason': 'withdrawal', 'ref_type': 'withdrawal', 'created_at': '2026-11-03T10:00:00Z', 'available_at': '2026-11-03T10:00:00Z', 'withdrawal_status': 'paid', 'withdrawal_method': 'airtime'},
          ],
        });
      case '/v1/referrals':
        return jsonResponse(referralsJson(enabled: referrals));
      case '/v1/referrals/claim':
        return jsonResponse({'claimed': true});
      case '/v1/payout-destinations':
        if (body.isNotEmpty) return jsonResponse({'id': '99999999-2222-4333-8444-555555555555', 'method': 'airtime'});
        return jsonResponse({'destinations': [], 'has_legal_name': false});
      case '/v1/withdrawals':
        (withdrawalBodies as List).add(body);
        if (failures > 0) {
          failures -= 1;
          throw http.ClientException('timeout');
        }
        return jsonResponse(withdrawalJson('in_review'));
      case '/v1/account/deletion':
        return jsonResponse(deletion ?? {});
      case '/v1/notices':
        return jsonResponse({
          'notices': [
            {'kind': 'withdrawal', 'at': '2026-11-10T09:00:00Z', 'title': 'airtime', 'rank': null, 'rp': 1000, 'status': 'paid'},
          ],
        });
    }
    if (path.startsWith('/v1/withdrawals/')) return jsonResponse(withdrawalJson('failed'));
    return errorResponse('not_found', 404);
  };
}

Future<AppServices> loaded(WidgetTester tester, FakeServer server) async {
  final services = await servicesFor(tester, server);
  await tester.runAsync(services.home.load);
  return services;
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('money helpers', () {
    test('convert at the country rate, rounding RP to kobo down and kobo to RP up', () {
      expect(rpToKobo(rate, 2150), 215000);
      expect(rpToKobo({'rp': 3, 'minor_units': 100}, 10), 333);
      expect(rpToKobo(null, 10), isNull);
      expect(koboToRp({'rp': 3, 'minor_units': 100}, 1000), 30);
      expect(koboToRp({'rp': 3, 'minor_units': 100}, 1001), 31);
      expect(formatNaira(215000), '2,150');
      expect(formatNaira(33350), '333.50');
    });

    test('idempotency keys are 32 hex characters and differ each time', () {
      final a = newIdempotencyKey();
      expect(a, matches(RegExp(r'^[0-9a-f]{32}$')));
      expect(newIdempotencyKey(), isNot(a));
      expect(newIdempotencyKey(Random(1)), newIdempotencyKey(Random(1)));
    });
  });

  group('invite rules (E10)', () {
    Future<ReferralStore> store({bool enabled = true, InstallReferrer? referrer}) async {
      final (services, _) = await buildServices(FakeServer(moneyServer(referrals: enabled)), installReferrer: referrer);
      await services.referrals.load();
      return services.referrals;
    }

    final now = DateTime.utc(2026, 11, 10, 12);
    bool offer(ReferralStore s, {DateTime? joined, bool watched = false}) => s.shouldOffer(
      moment: InviteMoment.greatResult,
      joinedAt: joined ?? DateTime.utc(2026, 11, 1),
      justWatchedVideo: watched,
      minAccountDays: 2,
      everyDays: 3,
      now: now,
    );

    test('only with the flag on, after the first days, not right after a video', () async {
      expect(offer(await store(enabled: false)), isFalse);
      final s = await store();
      expect(offer(s), isTrue);
      expect(offer(s, joined: DateTime.utc(2026, 11, 9)), isFalse);
      expect(offer(s, watched: true), isFalse);
    });

    test('at most once every few days; "Not now" counts as shown', () async {
      final s = await store();
      await s.markShown(now.subtract(const Duration(days: 1)));
      expect(offer(s), isFalse);
      await s.markShown(now.subtract(const Duration(days: 4)));
      expect(offer(s), isTrue);
    });

    test('a Play Store link code is read once and claimed once', () async {
      final server = FakeServer(moneyServer());
      final (services, _) = await buildServices(server, installReferrer: FakeReferrer('utm_source=x&gr_code=ABC2345'));
      final s = services.referrals;
      await s.readInstallReferrer();
      expect(s.pendingCode, 'ABC2345');
      await s.claimPending(enabled: true);
      expect(server.bodies['/v1/referrals/claim'], {'code': 'ABC2345', 'source': 'link'});
      expect(s.pendingCode, isNull);
      await s.claimPending(enabled: true);
      expect(server.requests.where((p) => p == '/v1/referrals/claim'), hasLength(1));
    });

    test('nothing is claimed while the flag is off', () async {
      final server = FakeServer(moneyServer(referrals: false));
      final (services, _) = await buildServices(server);
      await services.referrals.setTypedCode(' abc2345 ');
      await services.referrals.claimPending(enabled: false);
      expect(server.requests, isNot(contains('/v1/referrals/claim')));
      expect(services.referrals.pendingCode, 'ABC2345');
    });
  });

  group('Wallet', () {
    testWidgets('with a rate: naira value, Withdraw, today against the cap, prizes and activity', (tester) async {
      final services = await loaded(tester, FakeServer(moneyServer()));
      await pumpApp(tester, Scaffold(body: WalletTab(services: services)), height: 2200);
      expect(find.text('2,150 RP'), findsOneWidget);
      expect(find.text('≈ ₦2,150'), findsOneWidget);
      expect(find.byKey(const Key('withdraw')), findsOneWidget);
      expect(find.text('Today: 120 of 300 RP'), findsOneWidget);
      expect(find.text('Weekly prize'), findsOneWidget);
      expect(find.text('+400'), findsOneWidget);
      expect(find.text('−1,000'), findsOneWidget);
      expect(find.textContaining('Paid · '), findsOneWidget);
      expect(find.byKey(const Key('wallet-invite')), findsOneWidget);
    });

    testWidgets('no invite entry while the flag is off', (tester) async {
      final services = await loaded(tester, FakeServer(moneyServer(referrals: false)));
      await pumpApp(tester, Scaffold(body: WalletTab(services: services)), height: 2200);
      expect(find.byKey(const Key('wallet-invite')), findsNothing);
    });
  });

  group('Withdraw', () {
    testWidgets('below the minimum is refused before anything is sent', (tester) async {
      final server = FakeServer(moneyServer());
      final services = await loaded(tester, server);
      await pumpApp(tester, WithdrawScreen(services: services, wallet: WalletData.fromJson(walletJson())));
      await tester.enterText(find.byKey(const Key('amount')), '150');
      await tester.tap(find.byKey(const Key('confirm-withdrawal')));
      await tester.pump();
      expect(find.text("That's below the minimum for this method."), findsOneWidget);
      expect(server.requests, isNot(contains('/v1/withdrawals')));
    });

    testWidgets('a retry after a timeout reuses the same key, so it never pays twice', (tester) async {
      final bodies = <Map<String, dynamic>>[];
      final server = FakeServer(moneyServer(withdrawalBodies: bodies, failWithdrawals: 1));
      final services = await loaded(tester, server);
      await pumpApp(tester, WithdrawScreen(services: services, wallet: WalletData.fromJson(walletJson())));
      await tester.enterText(find.byKey(const Key('amount')), '400');
      await tester.tap(find.byKey(const Key('confirm-withdrawal')));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pump();
      expect(find.byKey(const Key('withdraw-error')), findsOneWidget);
      await tester.tap(find.byKey(const Key('confirm-withdrawal')));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pumpAndSettle();
      expect(bodies, hasLength(2));
      expect(bodies[0]['idempotency_key'], bodies[1]['idempotency_key']);
      expect(bodies[1]['amount_rp'], 400);
      expect(find.byType(WithdrawalStatusScreen), findsOneWidget);
    });

    testWidgets('a failed withdrawal says the points came back', (tester) async {
      final services = await loaded(tester, FakeServer(moneyServer()));
      await pumpApp(tester, WithdrawalStatusScreen(services: services, withdrawalId: withdrawalJson('failed')['id'] as String));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
      expect(find.byKey(const Key('withdrawal-returned')), findsOneWidget);
    });
  });

  group('Delete account (C12)', () {
    Future<void> openSheet(WidgetTester tester, Map<String, dynamic> summary) async {
      final services = await loaded(tester, FakeServer(moneyServer()));
      await pumpApp(tester, Scaffold(body: DeleteAccountSheet(services: services, summary: summary)));
    }

    testWidgets('with points: Withdraw first, and delete only after acknowledging', (tester) async {
      await openSheet(tester, {
        'available_rp': 2150, 'pending_rp': 300, 'unsent_withdrawal_rp': 0, 'can_withdraw_first': true, 'withdrawal_in_progress': false,
      });
      expect(find.text('You have 2,450 RP.'), findsOneWidget);
      expect(find.byKey(const Key('withdraw-first')), findsOneWidget);
      final confirm = find.byKey(const Key('delete-confirm'));
      expect(tester.widget<FilledButton>(confirm).onPressed, isNull);
      await tester.tap(find.byKey(const Key('delete-acknowledge')));
      await tester.pump();
      expect(tester.widget<FilledButton>(confirm).onPressed, isNotNull);
    });

    testWidgets('below the minimum there is no Withdraw first', (tester) async {
      await openSheet(tester, {
        'available_rp': 150, 'pending_rp': 0, 'unsent_withdrawal_rp': 0, 'can_withdraw_first': false, 'withdrawal_in_progress': false,
      });
      expect(find.byKey(const Key('withdraw-first')), findsNothing);
    });

    testWidgets('waits while a payout is on its way', (tester) async {
      await openSheet(tester, {
        'available_rp': 0, 'pending_rp': 0, 'can_withdraw_first': false, 'withdrawal_in_progress': true,
      });
      expect(find.byKey(const Key('delete-wait')), findsOneWidget);
      expect(find.byKey(const Key('delete-confirm')), findsNothing);
    });
  });

  group('Notices and the invite sheet', () {
    testWidgets('a paid withdrawal shows on Home until dismissed', (tester) async {
      final services = await loaded(tester, FakeServer(moneyServer()));
      await tester.runAsync(services.notices.load);
      await pumpApp(tester, Scaffold(body: NoticesCard(services: services)));
      expect(find.text('Your withdrawal of 1,000 RP was paid.'), findsOneWidget);
      await tester.tap(find.byKey(const Key('dismiss-notices')));
      await tester.pump();
      expect(find.byKey(const Key('notices')), findsNothing);
    });

    testWidgets('the invite sheet shows the reward and the fine print', (tester) async {
      final services = await loaded(tester, FakeServer(moneyServer()));
      await tester.runAsync(services.referrals.load);
      await pumpApp(tester, Scaffold(body: InviteSheet(services: services, summary: services.referrals.summary!)), height: 1000);
      expect(find.textContaining('₦1,000', findRichText: true), findsOneWidget);
      expect(find.text('Adults 18+. Paid after review. Limits apply.'), findsOneWidget);
      expect(find.byKey(const Key('share-invite')), findsOneWidget);
    });
  });

  group('bank picker', () {
    const list = BankList([
      Bank('100004', 'OPay', pinned: 1),
      Bank('100033', 'PalmPay', pinned: 2),
      Bank('033', 'UBA', pinned: 9),
      Bank('214', 'First City Monument Bank'),
      Bank('090497', 'Palmcoast Microfinance Bank'),
      Bank('035', 'Wema Bank'),
    ]);

    test('initials are one or two letters, never blank', () {
      expect(bankInitials('OPay'), 'OP');
      expect(bankInitials('PalmPay'), 'PP');
      expect(bankInitials('GTBank'), 'GT');
      expect(bankInitials('UBA'), 'UBA');
      expect(bankInitials('Kuda'), 'K');
      expect(bankInitials('Zenith Bank'), 'Z');
      expect(bankInitials('First City Monument Bank'), 'FC');
      expect(bankInitials('Palmcoast Microfinance Bank'), 'P');
      expect(bankInitials('9 Payment Service Bank'), '9P');
      expect(bankInitials('Bank'), 'B');
    });

    test('the same bank always gets the same colour', () {
      expect(bankColour('058'), bankColour('058'));
      expect({for (final code in ['044', '058', '057', '011', '033', '100004', '100033']) bankColour(code)}.length, greaterThan(1));
    });

    test('search ignores case, spaces and dashes, and matches a code', () {
      expect(bankMatches(const Bank('100033', 'PalmPay'), 'palm pay'), isTrue);
      expect(bankMatches(const Bank('090281', 'Mint-Finex Microfinance Bank'), 'mintfinex'), isTrue);
      expect(bankMatches(const Bank('058', 'GTBank'), '058'), isTrue);
      expect(bankMatches(const Bank('058', 'GTBank'), 'zenith'), isFalse);
    });

    testWidgets('shows the most-used banks first, then all A–Z, and returns the tapped bank', (tester) async {
      Bank? picked;
      await pumpApp(tester, Builder(builder: (context) => Scaffold(
        body: Center(child: TextButton(
          onPressed: () async => picked = await Navigator.of(context).push<Bank>(
            MaterialPageRoute(builder: (_) => const BankPickerScreen(list: list)),
          ),
          child: const Text('open'),
        )),
      )), height: 1400);
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      final most = tester.getTopLeft(find.text('Most used')).dy;
      final all = tester.getTopLeft(find.text('All banks')).dy;
      expect(tester.getTopLeft(find.byKey(const Key('bank-033'))).dy, inInclusiveRange(most, all));
      expect(tester.getTopLeft(find.byKey(const Key('bank-035'))).dy, greaterThan(all));
      await tester.tap(find.byKey(const Key('bank-033')));
      await tester.pumpAndSettle();
      expect(picked?.name, 'UBA');
    });

    testWidgets('search narrows the list and says when nothing matches', (tester) async {
      await pumpApp(tester, const BankPickerScreen(list: list), height: 1200);
      await tester.enterText(find.byKey(const Key('bank-search')), 'pay');
      await tester.pump();
      expect(find.text('Most used'), findsNothing);
      expect(find.byKey(const Key('bank-100004')), findsOneWidget);
      expect(find.byKey(const Key('bank-100033')), findsOneWidget);
      expect(find.byKey(const Key('bank-035')), findsNothing);
      await tester.enterText(find.byKey(const Key('bank-search')), 'qqq');
      await tester.pump();
      expect(find.byKey(const Key('no-bank-match')), findsOneWidget);
      await tester.tap(find.byKey(const Key('clear-bank-search')));
      await tester.pump();
      expect(find.text('Most used'), findsOneWidget);
    });

    testWidgets('logos stay hidden while the flag is off: initials for everyone', (tester) async {
      await pumpApp(tester, const BankPickerScreen(list: list), height: 1200);
      expect(find.byType(Image), findsNothing);
      expect(find.text('OP'), findsOneWidget);
      expect(find.text('PP'), findsOneWidget);
    });

    testWidgets('the add-account screen opens the picker and shows the chosen bank', (tester) async {
      final server = FakeServer((path, body) {
        if (path == '/v1/banks') {
          return jsonResponse({'banks': [{'code': '100004', 'name': 'OPay', 'pinned': 1}], 'logos': false});
        }
        return moneyServer()(path, body);
      });
      final services = await loaded(tester, server);
      await pumpApp(tester, AddAccountScreen(services: services, needsLegalName: false), height: 1000);
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
      await tester.pump();
      await tester.tap(find.byKey(const Key('choose-bank')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('bank-100004')));
      await tester.pumpAndSettle();
      expect(find.text('OPay'), findsOneWidget);
      expect(find.text('OP'), findsOneWidget);
    });
  });
}
