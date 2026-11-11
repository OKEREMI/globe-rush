import 'dart:io';

import 'package:app/core/app_services.dart';
import 'package:app/core/network/api_client.dart';
import 'package:app/features/auth/auth_messages.dart';
import 'package:app/features/home/home_tab.dart';
import 'package:app/features/wallet/wallet_tab.dart';
import 'package:http/http.dart' as http;
import 'package:app/features/help/help_screen.dart';
import 'package:app/features/help/privacy_screen.dart';
import 'package:app/features/help/support_contact.dart';
import 'package:app/features/profile/profile_screen.dart';
import 'package:app/features/wallet/verify_identity_screen.dart';
import 'package:app/features/wallet/wallet_store.dart';
import 'package:app/features/wallet/withdraw_screen.dart';
import 'package:app/features/wallet/withdrawal_status_screen.dart';
import 'package:app/l10n/generated/app_localizations_en.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'golden/m7a_golden_test.dart' show home;
import 'm5_test.dart' show loaded, moneyServer, walletJson;
import 'm7a_test.dart' show homeJson;
import 'm7a_test.dart' show pumpApp;
import 'support/test_app.dart';

/// The public config the server sends (only the fields these screens read).
Map<String, dynamic> publicConfig({Map<String, dynamic>? support}) => {
  'daily_rp_cap': 300,
  'review_window_hours': 24,
  'first_withdrawal_hold_hours': 72,
  'network_retention_days': 90,
  'support': support ?? {'email': 'support@playgloberush.com', 'whatsapp': null},
};

/// Services with home and config loaded, for an adult or an under-18 player.
Future<AppServices> m7bServices(WidgetTester tester, {bool adult = true, Map<String, dynamic>? config}) async {
  final server = FakeServer((path, body) {
    return switch (path) {
      '/v1/config' => jsonResponse({'version': 3, 'config': config ?? publicConfig()}),
      '/v1/home' => jsonResponse({...home(), 'is_adult': adult}),
      '/v1/settings' => jsonResponse({'large_text': false, 'calm_mode': false, 'sound': true, 'haptics': true}),
      '/v1/referrals' => jsonResponse({
        'enabled': false,
        'code': null,
        'link': null,
        'reward_kobo': 100000,
        'play_days_needed': 3,
        'monthly_cap': 10,
        'this_month': 0,
        'friends': <Object>[],
      }),
      _ => errorResponse('not_found', 404),
    };
  });
  final services = (await tester.runAsync(() => buildServices(server)))!.$1;
  await tester.runAsync(services.config.load);
  await tester.runAsync(services.home.load);
  return services;
}

/// The money server plus identity answers (screen 18).
Handler identityServer({
  required Map<String, dynamic> status,
  Map<String, dynamic>? afterCheck,
  String? checkError,
  List<Map<String, dynamic>>? checks,
  List<Map<String, dynamic>>? withdrawals,
}) {
  final money = moneyServer(withdrawalBodies: withdrawals ?? []);
  var current = status;
  return (path, body) {
    switch (path) {
      case '/v1/identity':
        return jsonResponse(current);
      case '/v1/identity/check':
        checks?.add(body);
        if (checkError != null) return errorResponse(checkError, checkError == 'identity_unavailable' ? 503 : 502);
        current = afterCheck ?? current;
        return jsonResponse(current);
      case '/v1/withdrawals':
        // The first try needs a check; after it passes the same request goes through.
        if (current['status'] != 'passed') {
          withdrawals?.add(body);
          return errorResponse('id_check_required', 409);
        }
        return money(path, body);
    }
    return money(path, body);
  };
}

Map<String, dynamic> idStatus({String status = 'none', bool available = false}) => {
  'status': status,
  'checked_at': null,
  'required_above_kobo': 500000,
  'available': available,
};

void main() {
  final l10n = AppLocalizationsEn();
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('support contact (M7b step 1)', () {
    test('comes from config, with WhatsApp only when config has one', () {
      final contact = SupportContact.fromConfig({
        'support': {'email': 'help@example.com', 'whatsapp': '+2348012345678'},
      });
      expect(contact.email, 'help@example.com');
      expect(contact.whatsapp, '+2348012345678');
      expect(SupportContact.fromConfig(publicConfig()).whatsapp, isNull);
    });

    test('falls back to the one constant before config has loaded', () {
      expect(SupportContact.fromConfig(null).email, 'support@playgloberush.com');
      expect(SupportContact.fromConfig({'support': 'broken'}).email, fallbackSupportEmail);
      expect(
        SupportContact.fromConfig({
          'support': {'email': 'nope'},
        }).email,
        fallbackSupportEmail,
      );
    });
  });

  group('Help & FAQ (screen 21)', () {
    testWidgets('answers use the numbers from config and open when tapped', (tester) async {
      final services = await m7bServices(tester);
      await pumpApp(tester, HelpScreen(services: services), height: 2400);
      expect(find.text(l10n.helpSectionMoney), findsOneWidget);
      expect(find.text(l10n.faqEarnA(300)), findsNothing);
      await tester.tap(find.text(l10n.faqEarnQ));
      await tester.pump();
      expect(find.text(l10n.faqEarnA(300)), findsOneWidget);
      await tester.tap(find.text(l10n.faqPendingQ));
      await tester.pump();
      expect(find.textContaining('waits 24 hours'), findsOneWidget);
      expect(find.textContaining('also waits 72 hours'), findsOneWidget);
      await tester.tap(find.text(l10n.faqEarnQ));
      await tester.pump();
      expect(find.text(l10n.faqEarnA(300)), findsNothing);
    });

    testWidgets('without the numbers in config, the answers stay honest and general', (tester) async {
      final services = await m7bServices(tester, config: {'support': publicConfig()['support']});
      await pumpApp(tester, HelpScreen(services: services, openFirst: true), height: 2400);
      expect(find.text(l10n.faqEarnANoCap), findsOneWidget);
    });

    testWidgets('shows the support email from config and copies it', (tester) async {
      final copied = <String>[];
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'Clipboard.setData') copied.add((call.arguments as Map)['text'] as String);
        return null;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
      final services = await m7bServices(tester);
      await pumpApp(tester, HelpScreen(services: services), height: 2400);
      expect(find.text('support@\u200Bplaygloberush.com'), findsOneWidget);
      expect(find.byKey(const Key('copy-whatsapp')), findsNothing);
      await tester.tap(find.byKey(const Key('copy-email')));
      await tester.pump();
      expect(copied, ['support@playgloberush.com']);
      expect(find.text(l10n.emailCopied), findsOneWidget);
    });

    testWidgets('a WhatsApp number appears once config has one', (tester) async {
      final services = await m7bServices(
        tester,
        config: publicConfig(support: {'email': 'support@playgloberush.com', 'whatsapp': '+2348012345678'}),
      );
      await pumpApp(tester, HelpScreen(services: services), height: 2600);
      expect(find.text('+2348012345678'), findsOneWidget);
      expect(find.byKey(const Key('copy-whatsapp')), findsOneWidget);
    });

    testWidgets('under-18 players see no money questions (no wallet)', (tester) async {
      final services = await m7bServices(tester, adult: false);
      await pumpApp(tester, HelpScreen(services: services), height: 2400);
      expect(find.text(l10n.helpSectionMoney), findsNothing);
      expect(find.text(l10n.faqCashOutQ), findsNothing);
      expect(find.text(l10n.faqOfflineQ), findsOneWidget);
      expect(find.text(l10n.faqAgeQ), findsOneWidget);
    });

    testWidgets('Profile opens Help from the Help and FAQ row', (tester) async {
      final services = await m7bServices(tester);
      await pumpApp(tester, ProfileScreen(services: services), height: 2400);
      await tester.tap(find.byKey(const Key('profile-help')));
      await tester.pumpAndSettle();
      expect(find.byType(HelpScreen), findsOneWidget);
    });

    testWidgets('questions are buttons that say when they are open (screen readers)', (tester) async {
      final handle = tester.ensureSemantics();
      final services = await m7bServices(tester);
      await pumpApp(tester, HelpScreen(services: services), height: 2400);
      final item = find.byKey(const Key('faq-money-0'));
      expect(tester.getSize(item).height, greaterThanOrEqualTo(44));
      final node = tester.getSemantics(find.descendant(of: item, matching: find.byType(InkWell)));
      expect(node, matchesSemantics(label: l10n.faqEarnQ, isButton: true, hasExpandedState: true, hasTapAction: true));
      // A screen reader's double-tap opens the answer.
      tester.semantics.tap(find.semantics.byLabel(l10n.faqEarnQ));
      await tester.pump();
      expect(find.text(l10n.faqEarnA(300)), findsOneWidget);
      handle.dispose();
    });

    test('the wording is calm: videos never give points, and no scary words', () {
      expect(l10n.faqVideosA, startsWith('No.'));
      expect(l10n.faqVideosA, contains('XP, not RP'));
      final all = [
        l10n.faqReviewA,
        l10n.faqReturnedA,
        l10n.faqEarnA(300),
        l10n.faqPendingA(24, 72),
        l10n.faqRatesA,
        l10n.faqCashOutA,
        l10n.helpContactBody,
        l10n.helpIntro,
      ];
      for (final text in all) {
        expect(text.toLowerCase(), isNot(matches(RegExp(r'\b(cheat|fraud|ban|banned|suspicious|risk)\b'))));
      }
    });
  });

  group('Privacy and data (M7b step 2)', () {
    testWidgets('says what we keep, with the retention days from config', (tester) async {
      final services = await m7bServices(tester);
      await pumpApp(tester, PrivacyScreen(services: services), height: 3200);
      expect(find.text(l10n.privacyPhoneTitle), findsOneWidget);
      expect(find.text(l10n.privacyChecksBody(90)), findsOneWidget);
      expect(find.text(l10n.privacyPayoutTitle), findsOneWidget);
      expect(find.text(l10n.privacyNeverSell), findsOneWidget);
      expect(find.byKey(const Key('privacy-draft-note')), findsOneWidget);
    });

    testWidgets('under 18: no payout details row', (tester) async {
      final services = await m7bServices(tester, adult: false);
      await pumpApp(tester, PrivacyScreen(services: services), height: 3200);
      expect(find.text(l10n.privacyPayoutTitle), findsNothing);
      expect(find.text(l10n.privacyAgeTitle), findsOneWidget);
    });

    testWidgets('without the retention days in config, says "a short time"', (tester) async {
      final services = await m7bServices(tester, config: {'support': publicConfig()['support']});
      await pumpApp(tester, PrivacyScreen(services: services), height: 3200);
      expect(find.text(l10n.privacyChecksBodyNoDays), findsOneWidget);
    });

    testWidgets('Profile opens Privacy; Delete account there opens the usual delete sheet', (tester) async {
      final services = await m7bServices(tester);
      await pumpApp(tester, ProfileScreen(services: services), height: 2600);
      await tester.tap(find.byKey(const Key('profile-privacy')));
      await tester.pumpAndSettle();
      expect(find.byType(PrivacyScreen), findsOneWidget);
      await tester.ensureVisible(find.byKey(const Key('privacy-delete')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('privacy-delete')));
      await tester.pumpAndSettle();
      expect(find.byType(PrivacyScreen), findsNothing);
      expect(find.byKey(const Key('delete-cancel')), findsOneWidget);
    });

    test('the summary promises nothing the app does not do', () {
      // The Privacy screen says we never ask for these: keep the manifest honest.
      final manifest = File('android/app/src/main/AndroidManifest.xml').readAsStringSync();
      for (final permission in [
        'CONTACTS',
        'CAMERA',
        'RECORD_AUDIO',
        'LOCATION',
        'READ_MEDIA',
        'READ_EXTERNAL_STORAGE',
      ]) {
        expect(manifest, isNot(contains(permission)), reason: 'Privacy screen promises no $permission');
      }
      expect(l10n.privacyNeverPermissions, contains('contacts'));
      expect(l10n.privacyEventsBody, contains('only to our own server'));
      expect(l10n.privacyAdsBody, contains('never earns points or cash'));
    });
  });

  group('Verify identity (M7b step 3, screen 18)', () {
    Future<void> open(WidgetTester tester, Handler handler) async {
      final services = await loaded(tester, FakeServer(handler));
      await pumpApp(tester, VerifyIdentityScreen(services: services), height: 1400);
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
      await tester.pump();
    }

    testWidgets('no checking service yet: says so plainly, with the amount, and offers a smaller withdrawal', (
      tester,
    ) async {
      await open(tester, identityServer(status: idStatus()));
      expect(find.byKey(const Key('id-not-available')), findsOneWidget);
      expect(find.textContaining('₦5,000 or more'), findsOneWidget);
      expect(find.byKey(const Key('id-number')), findsNothing);
      expect(find.byKey(const Key('id-smaller-amount')), findsOneWidget);
      expect(find.byKey(const Key('help-link')), findsOneWidget);
    });

    testWidgets('with a service: the button waits for 11 digits, then a passed check says so', (tester) async {
      final checks = <Map<String, dynamic>>[];
      await open(
        tester,
        identityServer(
          status: idStatus(available: true),
          afterCheck: idStatus(status: 'passed', available: true),
          checks: checks,
        ),
      );
      FilledButton button() => tester.widget<FilledButton>(find.byKey(const Key('id-check')));
      expect(button().onPressed, isNull);
      await tester.tap(find.byKey(const Key('id-type-nin')));
      await tester.enterText(find.byKey(const Key('id-number')), '1234567890');
      await tester.pump();
      expect(button().onPressed, isNull);
      await tester.enterText(find.byKey(const Key('id-number')), '12345678901');
      await tester.pump();
      await tester.tap(find.byKey(const Key('id-check')));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
      await tester.pump();
      expect(checks, [
        {'id_type': 'nin', 'id_number': '12345678901'},
      ]);
      expect(find.byKey(const Key('id-passed')), findsOneWidget);
    });

    testWidgets('a failed check explains calmly and lets the player try again', (tester) async {
      await open(tester, identityServer(status: idStatus(status: 'failed', available: true)));
      expect(find.byKey(const Key('id-failed')), findsOneWidget);
      expect(find.byKey(const Key('id-number')), findsOneWidget);
    });

    testWidgets('a provider error keeps the form and asks to try again later', (tester) async {
      await open(tester, identityServer(status: idStatus(available: true), checkError: 'identity_provider_error'));
      await tester.enterText(find.byKey(const Key('id-number')), '12345678901');
      await tester.pump();
      await tester.tap(find.byKey(const Key('id-check')));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
      await tester.pump();
      expect(find.text(l10n.idCheckTryLater), findsOneWidget);
      expect(find.byKey(const Key('id-number')), findsOneWidget);
    });

    testWidgets('Withdraw opens the check when needed; once passed, the same withdrawal is sent again', (tester) async {
      final tries = <Map<String, dynamic>>[];
      final handler = identityServer(
        status: idStatus(available: true),
        afterCheck: idStatus(status: 'passed', available: true),
        withdrawals: tries,
      );
      final services = await loaded(tester, FakeServer(handler));
      await pumpApp(
        tester,
        WithdrawScreen(services: services, wallet: WalletData.fromJson(walletJson())),
        height: 1400,
      );
      await tester.enterText(find.byKey(const Key('amount')), '400');
      await tester.tap(find.byKey(const Key('confirm-withdrawal')));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pumpAndSettle();
      expect(find.byType(VerifyIdentityScreen), findsOneWidget);
      await tester.enterText(find.byKey(const Key('id-number')), '12345678901');
      await tester.pump();
      await tester.tap(find.byKey(const Key('id-check')));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
      await tester.pump();
      await tester.tap(find.byKey(const Key('id-back-to-withdraw')));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pumpAndSettle();
      expect(find.byType(WithdrawalStatusScreen), findsOneWidget);
      // The refused try and the resend: the same key, so it can never pay twice.
      expect(tries, hasLength(2));
      expect(tries[0]['idempotency_key'], tries[1]['idempotency_key']);
      expect(tries[1]['amount_rp'], 400);
    });
  });

  group('States pass (M7b step 4)', () {
    /// A server that can be switched off, like losing the network.
    Handler switchable(Handler online, bool Function() isOffline) {
      return (path, body) {
        if (isOffline()) throw http.ClientException('offline');
        return online(path, body);
      };
    }

    Future<void> settle(WidgetTester tester) async {
      for (var i = 0; i < 3; i += 1) {
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
        await tester.pump();
      }
    }

    testWidgets('wallet offline: the last balance is shown as saved, and Withdraw is disabled', (tester) async {
      var offline = false;
      final services = await loaded(tester, FakeServer(switchable(moneyServer(), () => offline)));
      await tester.runAsync(services.wallet.wallet);
      offline = true;
      await pumpApp(tester, Scaffold(body: WalletTab(services: services)), height: 2200);
      await settle(tester);
      expect(find.text(l10n.offlineBanner), findsOneWidget);
      expect(find.byKey(const Key('balance-card')), findsOneWidget);
      expect(find.byKey(const Key('wallet-saved-at')), findsOneWidget);
      expect(find.byKey(const Key('withdraw-offline')), findsOneWidget);
      expect(find.byKey(const Key('withdraw')), findsNothing);
    });

    testWidgets('wallet offline with nothing saved: only the banner, never a made-up balance', (tester) async {
      final services = await loaded(tester, FakeServer(switchable(moneyServer(), () => true)));
      await pumpApp(tester, Scaffold(body: WalletTab(services: services)), height: 2200);
      await settle(tester);
      expect(find.text(l10n.offlineBanner), findsOneWidget);
      expect(find.byKey(const Key('balance-card')), findsNothing);
    });

    testWidgets('sign-out forgets the saved balance', (tester) async {
      final services = await loaded(tester, FakeServer(moneyServer()));
      await tester.runAsync(services.wallet.wallet);
      expect(services.wallet.cachedWallet(), isNotNull);
      await tester.runAsync(services.wallet.clear);
      expect(services.wallet.cachedWallet(), isNull);
    });

    testWidgets('0 RP: a friendly empty state instead of Withdraw', (tester) async {
      final empty = {...walletJson(), 'available': 0, 'pending': 0, 'available_kobo': 0};
      final services = await loaded(tester, FakeServer(moneyServer(wallet: empty)));
      await pumpApp(tester, Scaffold(body: WalletTab(services: services)), height: 2200);
      await settle(tester);
      expect(find.byKey(const Key('wallet-empty')), findsOneWidget);
      expect(find.byKey(const Key('withdraw')), findsNothing);
    });

    testWidgets("daily cap reached: says today's limit is reached and prizes still count", (tester) async {
      final capped = {...walletJson(), 'today_rp': 300, 'daily_rp_cap': 300};
      final services = await loaded(tester, FakeServer(moneyServer(wallet: capped)));
      await pumpApp(tester, Scaffold(body: WalletTab(services: services)), height: 2200);
      await settle(tester);
      expect(find.byKey(const Key('cap-reached')), findsOneWidget);
    });

    testWidgets('the review note opens Help', (tester) async {
      final review = {
        ...walletJson(),
        'review': {'under_review': true, 'on_hold_rp': 0},
      };
      final services = await loaded(tester, FakeServer(moneyServer(wallet: review)));
      await pumpApp(tester, Scaffold(body: WalletTab(services: services)), height: 2200);
      await settle(tester);
      await tester.tap(find.byKey(const Key('review-note')));
      await tester.pumpAndSettle();
      expect(find.byType(HelpScreen), findsOneWidget);
    });

    testWidgets('a prize that has not started says when it starts', (tester) async {
      final pools = {
        ...walletJson(),
        'prize_pools': [
          {
            'id': '11111111-2222-4333-8444-555555555555',
            'sponsor': 'Sponsor',
            'title': 'Weekly prize',
            'total_rp': 50000,
            'period_start': '2099-01-05T00:00:00Z',
            'period_end': '2099-01-12T00:00:00Z',
          },
        ],
      };
      final services = await loaded(tester, FakeServer(moneyServer(wallet: pools)));
      await pumpApp(tester, Scaffold(body: WalletTab(services: services)), height: 2400);
      await settle(tester);
      expect(find.text(l10n.prizePoolLineStarts('Sponsor', '50,000', '5 Jan')), findsOneWidget);
    });

    test('leaderboards offline: the last copy, marked with when it was saved', () async {
      var offline = false;
      final board = {
        'entries': [
          {'rank': 1, 'name': 'Ada', 'value': 4200, 'is_you': false},
        ],
        'you': null,
      };
      final server = FakeServer(switchable((path, _) => jsonResponse(board), () => offline));
      final services = (await buildServices(server)).$1;
      final fresh = await services.daily.leaderboard('weekly', 'country');
      expect(fresh.savedAt, isNull);
      offline = true;
      final saved = await services.daily.leaderboard('weekly', 'country');
      expect(saved.savedAt, isNotNull);
      expect(saved.entries.single.rank, 1);
      // Another board was never saved: the error stays.
      await expectLater(services.daily.leaderboard('weekly', 'global'), throwsA(isA<ApiException>()));
      await services.daily.clearLocal();
      await expectLater(services.daily.leaderboard('weekly', 'country'), throwsA(isA<ApiException>()));
    });

    testWidgets('Home offline: the wallet card is greyed and not tappable; Quick Round still works', (tester) async {
      var offline = false;
      final services = await loaded(
        tester,
        FakeServer(
          switchable((path, body) {
            if (path == '/v1/home') return jsonResponse(homeJson());
            return errorResponse('not_found', 404);
          }, () => offline),
        ),
      );
      offline = true;
      await tester.runAsync(services.home.load);
      await pumpApp(tester, HomeTab(services: services, onOpenWallet: () {}), height: 1600);
      await settle(tester);
      expect(find.text(l10n.offlineBanner), findsOneWidget);
      expect(find.byKey(const Key('offline-dim')), findsWidgets);
      expect(find.byKey(const Key('quick-round')), findsWidgets);
    });

    test('a banned account is told how to reach support', () {
      final text = authErrorMessage(l10n, const ApiException('banned', 403), supportEmail: 'support@playgloberush.com');
      expect(text, contains('support@playgloberush.com'));
    });
  });

  group('First-party analytics (M7b step 6)', () {
    test('no analytics or tracking SDK in the app: events go only to our server', () {
      // The only outside services allowed: Firebase Crashlytics for crash
      // reports (owner-approved in M8, Google Analytics off).
      const allowedFirebase = {'firebase_core', 'firebase_crashlytics'};
      final pubspec = File('pubspec.yaml').readAsStringSync().toLowerCase();
      final dependencies = pubspec.split(RegExp(r'^dev_dependencies:', multiLine: true)).first;
      final names = RegExp(r'^  ([a-z0-9_]+):', multiLine: true).allMatches(dependencies).map((m) => m.group(1)!).toSet();
      for (final name in names.where((n) => n.contains('firebase'))) {
        expect(allowedFirebase, contains(name), reason: '$name is not an approved Firebase package');
      }
      for (final sdk in [
        'analytics',
        'amplitude',
        'mixpanel',
        'segment',
        'appsflyer',
        'adjust_sdk',
        'branch',
        'facebook',
        'sentry',
        'clevertap',
        'onesignal',
      ]) {
        expect(names.where((n) => n.contains(sdk)), isEmpty, reason: '$sdk would send data outside Globe Rush');
      }
    });

    test('Crashlytics sends crash reports only: Analytics and the advertising id are off', () {
      final manifest = File('android/app/src/main/AndroidManifest.xml').readAsStringSync();
      for (final setting in [
        'android:name="firebase_crashlytics_collection_enabled" android:value="false"',
        'android:name="firebase_analytics_collection_deactivated" android:value="true"',
        'android:name="google_analytics_adid_collection_enabled" android:value="false"',
      ]) {
        expect(manifest, contains(setting));
      }
      final reporter = File('lib/core/platform/android/firebase_crash_reporter.dart').readAsStringSync();
      expect(reporter, isNot(contains('setUserIdentifier')), reason: 'crash reports carry no player id');
      expect(File('../.gitignore').readAsStringSync(), contains('app/android/app/google-services.json'));
    });

    test('a batch the server refuses as invalid is dropped; a network failure keeps it', () async {
      SharedPreferences.setMockInitialValues({});
      var reply = 'invalid';
      final server = FakeServer((path, body) {
        if (path != '/v1/events') return errorResponse('not_found', 404);
        if (reply == 'offline') throw http.ClientException('offline');
        return reply == 'invalid' ? errorResponse('invalid_input', 400) : http.Response('', 204);
      });
      final (services, _) = await buildServices(server);
      await services.analytics.track('app_open');
      reply = 'offline';
      await services.analytics.flush();
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getString('analytics_queue'), contains('app_open'));
      reply = 'invalid';
      await services.analytics.flush();
      expect(prefs.getString('analytics_queue'), '[]');
      await services.analytics.track('share');
      reply = 'ok';
      await services.analytics.flush();
      expect(prefs.getString('analytics_queue'), '[]');
      expect(server.requests.where((p) => p == '/v1/events'), hasLength(3));
    });
  });
}
