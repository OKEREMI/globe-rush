import 'package:app/core/platform/crash_reporter.dart';
import 'package:app/core/platform/link_opener.dart';
import 'package:app/features/auth/splash_screen.dart';
import 'package:app/features/auth/welcome_screen.dart';
import 'package:app/features/help/help_screen.dart';
import 'package:app/l10n/generated/app_localizations_en.dart';
import 'package:app/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:http/http.dart' as http;

import 'm7a_test.dart' show pumpApp;
import 'm7b_test.dart' show m7bServices, publicConfig;
import 'support/test_app.dart';

/// Remembers the links the app asked to open.
class RecordingLinks implements LinkOpener {
  RecordingLinks({this.result = true});

  final bool result;
  final opened = <String>[];

  @override
  Future<bool> open(String url) async {
    opened.add(url);
    return result;
  }
}

/// Remembers whether crash collection was switched on or off.
class RecordingCrash implements CrashReporter {
  final changes = <bool>[];

  @override
  Future<void> start() async {}

  @override
  Future<void> setEnabled(bool enabled) async => changes.add(enabled);
}

void main() {
  final l10n = AppLocalizationsEn();
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('Forced update (M8 step 2)', () {
    Future<void> start(WidgetTester tester, RecordingLinks links, {String? storeUrl}) async {
      final server = FakeServer((path, body) {
        if (path == '/v1/config') {
          return jsonResponse({
            'version': 9,
            'config': {'min_generator_version': 999, 'store_url': ?storeUrl},
          });
        }
        return errorResponse('not_found', 404);
      });
      final (services, _) = await buildServices(server, links: links);
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(GlobeRushApp(services: services));
      await tester.pumpAndSettle();
    }

    testWidgets('an app that is too old says so and opens the Play Store listing', (tester) async {
      final links = RecordingLinks();
      await start(tester, links);
      expect(find.text(l10n.updateRequired), findsOneWidget);
      await tester.tap(find.byKey(const Key('update-app')));
      await tester.pumpAndSettle();
      expect(links.opened, [fallbackStoreUrl]);
      expect(fallbackStoreUrl, contains('id=com.globerush.app'));
    });

    testWidgets('config can point to another https listing; a failure says what to do', (tester) async {
      final links = RecordingLinks(result: false);
      await start(tester, links, storeUrl: 'https://play.google.com/store/apps/details?id=com.globerush.app&hl=en');
      await tester.tap(find.byKey(const Key('update-app')));
      await tester.pumpAndSettle();
      expect(links.opened.single, endsWith('&hl=en'));
      expect(find.text(l10n.storeNotOpened), findsOneWidget);
    });
  });

  group('Crash reports (M8 step 4)', () {
    Future<RecordingCrash> startWith(WidgetTester tester, Handler handler) async {
      final crash = RecordingCrash();
      final (services, _) = await buildServices(FakeServer(handler), crash: crash);
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(GlobeRushApp(services: services));
      await tester.pumpAndSettle();
      return crash;
    }

    testWidgets('stay off before sign-in (no accepted Privacy Policy yet)', (tester) async {
      final crash = await startWith(tester, (path, body) => path == '/v1/config' ? jsonResponse(configBody) : errorResponse('not_found', 404));
      expect(crash.changes, [false]);
    });

    testWidgets('switch on once the player signs in with a code (Terms and Privacy accepted)', (tester) async {
      final crash = await startWith(tester, (path, body) => switch (path) {
        '/v1/config' => jsonResponse(configBody),
        '/v1/auth/otp/request' => jsonResponse({'status': 'sent'}, status: 202),
        '/v1/auth/otp/verify' => jsonResponse(session()),
        '/v1/consents' => http.Response('', 204),
        _ => errorResponse('not_found', 404),
      });
      await tester.enterText(find.byType(TextField), '801 234 5678');
      await tester.tap(find.byKey(consentCheckboxKey));
      await tester.pump();
      await tester.tap(find.widgetWithText(FilledButton, 'Send code'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), '123456');
      await tester.pumpAndSettle();
      expect(crash.changes.last, isTrue);
    });
  });

  group('Pilot FAQ (M8, prompt 24)', () {
    Future<void> openQuestion(WidgetTester tester, String question) async {
      await tester.ensureVisible(find.text(question));
      await tester.tap(find.text(question));
      await tester.pump();
    }

    testWidgets('minimum payouts come from config, honestly "not set" until then', (tester) async {
      final services = await m7bServices(tester);
      await pumpApp(tester, HelpScreen(services: services), height: 3000);
      await openQuestion(tester, l10n.faqMinimumQ);
      expect(find.text(l10n.faqMinimumANotSet), findsOneWidget);
    });

    testWidgets('with minimums set: the naira amounts for airtime and bank', (tester) async {
      final services = await m7bServices(tester, config: {...publicConfig(), 'min_payout': {'airtime': 50000, 'bank': 200000}});
      await pumpApp(tester, HelpScreen(services: services), height: 3000);
      await openQuestion(tester, l10n.faqMinimumQ);
      expect(find.text(l10n.faqMinimumA('500', '2,000')), findsOneWidget);
    });

    testWidgets('how long withdrawals take, and how to report a problem', (tester) async {
      final services = await m7bServices(tester);
      await pumpApp(tester, HelpScreen(services: services), height: 3000);
      await openQuestion(tester, l10n.faqWithdrawTimeQ);
      expect(find.text(l10n.faqWithdrawTimeA), findsOneWidget);
      await openQuestion(tester, l10n.faqReportQ);
      expect(find.text(l10n.faqReportA), findsOneWidget);
    });
  });
}
