import 'package:app/features/auth/age_screen.dart';
import 'package:app/features/auth/code_screen.dart';
import 'package:app/features/auth/welcome_screen.dart';
import 'package:app/features/home/home_screen.dart';
import 'package:app/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'support/test_app.dart';

const phone = '801 234 5678';

http.Response happyPath(String path, Map<String, dynamic> body) {
  return switch (path) {
    '/v1/config' => jsonResponse(configBody),
    '/v1/auth/otp/request' => jsonResponse({'status': 'sent'}, status: 202),
    '/v1/auth/otp/verify' => jsonResponse(session()),
    '/v1/consents' => http.Response('', 204),
    '/v1/profile/age' => jsonResponse({'age_set': true, 'is_adult': true}),
    _ => errorResponse('not_found', 404),
  };
}

Future<void> startApp(WidgetTester tester, FakeServer server) async {
  tester.view.physicalSize = const Size(390, 844);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final (services, _) = await buildServices(server);
  await tester.pumpWidget(GlobeRushApp(services: services));
  await tester.pumpAndSettle();
}

Future<void> fillWelcome(WidgetTester tester, {String number = phone}) async {
  await tester.enterText(find.byType(TextField), number);
  await tester.tap(find.byKey(consentCheckboxKey));
  await tester.pump();
}

Future<void> tapButton(WidgetTester tester, String label) async {
  final button = find.widgetWithText(FilledButton, label);
  await tester.ensureVisible(button);
  await tester.pumpAndSettle();
  await tester.tap(button);
  await tester.pumpAndSettle();
}

Future<void> reachCodeScreen(WidgetTester tester, FakeServer server) async {
  await startApp(tester, server);
  await fillWelcome(tester);
  await tapButton(tester, 'Send code');
  expect(find.byType(CodeScreen), findsOneWidget);
}

Future<void> enterCode(WidgetTester tester, String code) async {
  await tester.enterText(find.byType(TextField), code);
  await tester.pumpAndSettle();
}

Future<void> choose(WidgetTester tester, Key field, String value) async {
  await tester.tap(find.byKey(field));
  await tester.pumpAndSettle();
  await tester.tap(find.text(value).last);
  await tester.pumpAndSettle();
}

Future<void> reachAgeScreen(WidgetTester tester, FakeServer server) async {
  await reachCodeScreen(tester, server);
  await enterCode(tester, '123456');
  expect(find.byType(AgeScreen), findsOneWidget);
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({'tutorial_seen': true}));

  group('Splash', () {
    testWidgets('shows a retry when config cannot load, then recovers', (
      tester,
    ) async {
      final server = FakeServer((_, _) => throw http.ClientException('down'));
      await startApp(tester, server);
      expect(find.text('Try again'), findsOneWidget);

      server.handler = happyPath;
      await tester.tap(find.text('Try again'));
      await tester.pumpAndSettle();
      expect(find.byType(WelcomeScreen), findsOneWidget);
    });
  });

  group('Welcome', () {
    testWidgets('needs consent before a code can be sent', (tester) async {
      final server = FakeServer(happyPath);
      await startApp(tester, server);
      await tester.enterText(find.byType(TextField), phone);
      await tapButton(tester, 'Send code');
      expect(find.textContaining('Please agree'), findsOneWidget);
      expect(server.requests, isNot(contains('/v1/auth/otp/request')));
    });

    testWidgets('the consent box has a 44 px touch area', (tester) async {
      await startApp(tester, FakeServer(happyPath));
      expect(tester.getSize(find.byKey(consentCheckboxKey)), const Size(44, 44));
    });

    testWidgets('rejects a short number without calling the server', (
      tester,
    ) async {
      final server = FakeServer(happyPath);
      await startApp(tester, server);
      await fillWelcome(tester, number: '123');
      await tapButton(tester, 'Send code');
      expect(find.textContaining('Nigerian mobile'), findsOneWidget);
      expect(server.requests, isNot(contains('/v1/auth/otp/request')));
    });

    testWidgets('sends the number in international form', (tester) async {
      final server = FakeServer(happyPath);
      await reachCodeScreen(tester, server);
      expect(server.bodies['/v1/auth/otp/request'], {'phone': '+2348012345678'});
    });

    testWidgets('shows when the code could not be sent', (tester) async {
      final server = FakeServer((path, body) {
        return path == '/v1/auth/otp/request'
            ? errorResponse('sms_unavailable', 503)
            : happyPath(path, body);
      });
      await startApp(tester, server);
      await fillWelcome(tester);
      await tapButton(tester, 'Send code');
      expect(find.textContaining("couldn't send"), findsOneWidget);
    });

    testWidgets('shows the placeholder terms', (tester) async {
      await startApp(tester, FakeServer(happyPath));
      await tester.tapOnText(find.textRange.ofSubstring('Privacy Policy'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Draft text'), findsOneWidget);
    });
  });

  group('Enter code', () {
    testWidgets('a new player goes on to the age question', (tester) async {
      await reachAgeScreen(tester, FakeServer(happyPath));
    });

    testWidgets('records both consents after sign-in', (tester) async {
      final server = FakeServer(happyPath);
      await reachAgeScreen(tester, server);
      expect(server.bodies['/v1/consents']!['consents'], hasLength(2));
    });

    testWidgets('a returning player goes straight home', (tester) async {
      final server = FakeServer((path, body) {
        return path == '/v1/auth/otp/verify'
            ? jsonResponse(session(ageSet: true, isAdult: true))
            : happyPath(path, body);
      });
      await reachCodeScreen(tester, server);
      await enterCode(tester, '123456');
      expect(find.byType(HomeScreen), findsOneWidget);
    });

    testWidgets('shows a wrong code and stays', (tester) async {
      final server = FakeServer((path, body) {
        return path == '/v1/auth/otp/verify'
            ? errorResponse('otp_wrong', 400)
            : happyPath(path, body);
      });
      await reachCodeScreen(tester, server);
      await enterCode(tester, '000000');
      expect(find.textContaining("didn't match"), findsOneWidget);
      expect(find.byType(CodeScreen), findsOneWidget);
    });

    testWidgets('an expired code sends a new one and says so', (tester) async {
      final server = FakeServer((path, body) {
        return path == '/v1/auth/otp/verify'
            ? errorResponse('otp_expired', 400)
            : happyPath(path, body);
      });
      await reachCodeScreen(tester, server);
      await enterCode(tester, '000000');
      expect(find.textContaining('expired'), findsOneWidget);
      expect(
        server.requests.where((path) => path == '/v1/auth/otp/request'),
        hasLength(2),
      );
    });

    testWidgets('resend waits 60 seconds', (tester) async {
      final server = FakeServer(happyPath);
      await reachCodeScreen(tester, server);
      TextButton resend() => tester.widget<TextButton>(
        find.ancestor(
          of: find.textContaining('Send a new code'),
          matching: find.byType(TextButton),
        ),
      );
      expect(resend().onPressed, isNull);
      await tester.pump(const Duration(seconds: 61));
      await tester.pump();
      expect(resend().onPressed, isNotNull);
    });
  });

  group('Age', () {
    testWidgets('needs both month and year', (tester) async {
      await reachAgeScreen(tester, FakeServer(happyPath));
      final button = find.widgetWithText(FilledButton, 'Continue');
      expect(tester.widget<FilledButton>(button).onPressed, isNull);
      await choose(tester, ageMonthKey, 'May');
      expect(tester.widget<FilledButton>(button).onPressed, isNull);
    });

    testWidgets('submits month and year, then opens Home', (tester) async {
      final server = FakeServer(happyPath);
      await reachAgeScreen(tester, server);
      await choose(tester, ageMonthKey, 'May');
      await choose(tester, ageYearKey, '${DateTime.now().year}');
      await tapButton(tester, 'Continue');

      expect(server.bodies['/v1/profile/age'], {
        'birth_year': DateTime.now().year,
        'birth_month': 5,
      });
      expect(find.byType(HomeScreen), findsOneWidget);
    });

    testWidgets('an under-18 player also continues to Home', (tester) async {
      final server = FakeServer((path, body) {
        return path == '/v1/profile/age'
            ? jsonResponse({'age_set': true, 'is_adult': false})
            : happyPath(path, body);
      });
      await reachAgeScreen(tester, server);
      expect(find.text('Under 18'), findsOneWidget);
      await choose(tester, ageMonthKey, 'May');
      await choose(tester, ageYearKey, '${DateTime.now().year}');
      await tapButton(tester, 'Continue');
      expect(find.byType(HomeScreen), findsOneWidget);
    });

    testWidgets('below the minimum age, the player is stopped', (tester) async {
      final server = FakeServer((path, body) {
        return path == '/v1/profile/age'
            ? errorResponse('below_min_age', 403)
            : happyPath(path, body);
      });
      await reachAgeScreen(tester, server);
      await choose(tester, ageMonthKey, 'May');
      await choose(tester, ageYearKey, '${DateTime.now().year}');
      await tapButton(tester, 'Continue');
      // A calm adults-only screen (M8); the server already closed the account.
      expect(find.byKey(const Key('adults-only')), findsOneWidget);
      expect(find.textContaining("haven't kept your phone number"), findsOneWidget);
      await tapButton(tester, 'OK');
      expect(find.byType(WelcomeScreen), findsOneWidget);
    });

    testWidgets('with min_age 18 in config, the explainer says adults 18+ for now', (tester) async {
      final server = FakeServer((path, body) {
        return path == '/v1/config'
            ? jsonResponse({'version': 2, 'config': {'daily_rp_cap': 300, 'min_age': 18}})
            : happyPath(path, body);
      });
      await reachAgeScreen(tester, server);
      expect(find.text('Globe Rush is for adults 18+ for now.'), findsOneWidget);
      expect(find.textContaining('Cash rewards switch on when you turn 18'), findsNothing);
    });
  });
}
