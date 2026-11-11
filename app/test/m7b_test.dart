import 'dart:io';

import 'package:app/core/app_services.dart';
import 'package:app/features/help/help_screen.dart';
import 'package:app/features/help/privacy_screen.dart';
import 'package:app/features/help/support_contact.dart';
import 'package:app/features/profile/profile_screen.dart';
import 'package:app/l10n/generated/app_localizations_en.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'golden/m7a_golden_test.dart' show home;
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
      await pumpApp(tester, PrivacyScreen(services: services), height: 2600);
      expect(find.text(l10n.privacyPhoneTitle), findsOneWidget);
      expect(find.text(l10n.privacyChecksBody(90)), findsOneWidget);
      expect(find.text(l10n.privacyPayoutTitle), findsOneWidget);
      expect(find.text(l10n.privacyNeverSell), findsOneWidget);
      expect(find.byKey(const Key('privacy-draft-note')), findsOneWidget);
    });

    testWidgets('under 18: no payout details row', (tester) async {
      final services = await m7bServices(tester, adult: false);
      await pumpApp(tester, PrivacyScreen(services: services), height: 2600);
      expect(find.text(l10n.privacyPayoutTitle), findsNothing);
      expect(find.text(l10n.privacyAgeTitle), findsOneWidget);
    });

    testWidgets('without the retention days in config, says "a short time"', (tester) async {
      final services = await m7bServices(tester, config: {'support': publicConfig()['support']});
      await pumpApp(tester, PrivacyScreen(services: services), height: 2600);
      expect(find.text(l10n.privacyChecksBodyNoDays), findsOneWidget);
    });

    testWidgets('Profile opens Privacy; Delete account there opens the usual delete sheet', (tester) async {
      final services = await m7bServices(tester);
      await pumpApp(tester, ProfileScreen(services: services), height: 2600);
      await tester.tap(find.byKey(const Key('profile-privacy')));
      await tester.pumpAndSettle();
      expect(find.byType(PrivacyScreen), findsOneWidget);
      await tester.tap(find.byKey(const Key('privacy-delete')));
      await tester.pumpAndSettle();
      expect(find.byType(PrivacyScreen), findsNothing);
      expect(find.byKey(const Key('delete-cancel')), findsOneWidget);
    });

    test('the summary promises nothing the app does not do', () {
      // The Privacy screen says we never ask for these: keep the manifest honest.
      final manifest = File('android/app/src/main/AndroidManifest.xml').readAsStringSync();
      for (final permission in ['CONTACTS', 'CAMERA', 'RECORD_AUDIO', 'LOCATION', 'READ_MEDIA', 'READ_EXTERNAL_STORAGE']) {
        expect(manifest, isNot(contains(permission)), reason: 'Privacy screen promises no $permission');
      }
      expect(l10n.privacyNeverPermissions, contains('contacts'));
      expect(l10n.privacyEventsBody, contains('only to our own server'));
      expect(l10n.privacyAdsBody, contains('not personalised'));
    });
  });
}
