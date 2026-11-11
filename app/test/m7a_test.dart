import 'dart:convert';

import 'package:app/core/app_services.dart';
import 'package:app/core/settings/app_settings.dart';
import 'package:app/core/theme/app_theme.dart';
import 'package:app/features/auth/welcome_screen.dart';
import 'package:app/features/home/home_screen.dart';
import 'package:app/features/home/home_store.dart';
import 'package:app/features/profile/profile_screen.dart';
import 'package:app/features/rounds/round_screen.dart';
import 'package:app/features/tutorial/tutorial_screen.dart';
import 'package:app/features/wallet/wallet_tab.dart';
import 'package:app/l10n/generated/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'support/test_app.dart';

Map<String, dynamic> homeJson({bool adult = true, int rounds = 412, String status = 'active', int hour = 8, bool frozen = false}) => {
  'display_name': 'Player 4821',
  'phone_last4': '5325',
  'is_adult': adult,
  'status': status,
  'wallet_frozen': frozen,
  'local_hour': hour,
  'level': 12,
  'into_level': 840,
  'for_next': 1000,
  'streak': {'current': 7, 'longest': 23},
  'rounds_played': rounds,
  'wallet': adult ? {'available': 2450, 'pending': 300} : null,
  'rank_today': 1204,
  'per_type': [
    {'type': 'what_comes_next', 'level': 4, 'best': 1840},
    {'type': 'number_balance', 'level': 3, 'best': 1215},
    {'type': 'rotate_fit', 'level': 5, 'best': 2060},
  ],
};

Handler serverFor(Map<String, dynamic> home) {
  return (path, body) {
    if (path == '/v1/home') return jsonResponse(home);
    if (path == '/v1/settings') {
      return jsonResponse({'large_text': false, 'calm_mode': false, 'sound': true, 'haptics': true});
    }
    if (path == '/v1/wallet') {
      return jsonResponse({'available': 2450, 'pending': 300, 'next_release_at': null, 'frozen': false});
    }
    return errorResponse('not_found', 404);
  };
}

Future<AppServices> servicesFor(WidgetTester tester, FakeServer server) async {
  return (await tester.runAsync(() => buildServices(server)))!.$1;
}

Future<void> pumpApp(WidgetTester tester, Widget screen, {double height = 844, double scale = 1}) async {
  tester.view.physicalSize = Size(390, height);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MaterialApp(
      theme: buildAppTheme(),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
        child: child!,
      ),
      home: screen,
    ),
  );
  for (var i = 0; i < 6; i += 1) {
    await tester.pump();
  }
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('navigation', () {
    testWidgets('the tabs reach Play, Ranks and Wallet, and back to Home', (tester) async {
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson())));
      await pumpApp(tester, HomeScreen(services: services));
      await tester.tap(find.byKey(const Key('tab-play')));
      await tester.pump();
      expect(find.text('Random mix · 60s'), findsOneWidget);
      await tester.tap(find.byKey(const Key('tab-wallet')));
      await tester.pumpAndSettle();
      expect(find.text('Withdrawals open once the Nigeria rate is set.'), findsOneWidget);
      await tester.tap(find.byKey(const Key('tab-home')));
      await tester.pump();
      expect(find.byKey(const Key('profile-button')), findsOneWidget);
      services.sync.stop();
    });

    testWidgets("Android back returns to Home before leaving the app", (tester) async {
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson())));
      await pumpApp(tester, HomeScreen(services: services));
      await tester.tap(find.byKey(const Key('tab-play')));
      await tester.pump();
      await tester.binding.handlePopRoute();
      await tester.pump();
      expect(find.byKey(const Key('profile-button')), findsOneWidget);
      services.sync.stop();
    });

    testWidgets('the avatar opens Profile, and back returns', (tester) async {
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson())));
      await pumpApp(tester, HomeScreen(services: services));
      await tester.tap(find.byKey(const Key('profile-button')));
      await tester.pumpAndSettle();
      expect(find.byType(ProfileScreen), findsOneWidget);
      await tester.tap(find.byKey(const Key('profile-back')));
      await tester.pumpAndSettle();
      expect(find.byType(ProfileScreen), findsNothing);
      services.sync.stop();
    });

    testWidgets('the temporary Leaderboards link is gone', (tester) async {
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson())));
      await pumpApp(tester, HomeScreen(services: services));
      expect(find.byKey(const Key('leaderboards-link')), findsNothing);
      services.sync.stop();
    });
  });

  group('Home states', () {
    testWidgets('shows the summary', (tester) async {
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson())));
      await pumpApp(tester, HomeScreen(services: services));
      expect(find.text('Level 12'), findsOneWidget);
      expect(find.text('2,450 RP'), findsOneWidget);
      expect(find.text('7 day streak'), findsOneWidget);
      services.sync.stop();
    });

    for (final (hour, greeting) in const [
      (8, 'Good morning'),
      (13, 'Good afternoon'),
      (20, 'Good evening'),
    ]) {
      testWidgets('greets with $greeting at Lagos hour $hour', (tester) async {
        final services = await servicesFor(tester, FakeServer(serverFor(homeJson(hour: hour))));
        await pumpApp(tester, HomeScreen(services: services));
        expect(find.text(greeting), findsOneWidget);
        services.sync.stop();
      });
    }

    testWidgets('a new player is invited to play first', (tester) async {
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson(rounds: 0))));
      await pumpApp(tester, HomeScreen(services: services));
      expect(find.text('Play your first round'), findsOneWidget);
      services.sync.stop();
    });

    testWidgets('an under-18 sees no RP and no Wallet tab', (tester) async {
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson(adult: false))));
      await pumpApp(tester, HomeScreen(services: services));
      expect(find.textContaining('RP'), findsNothing);
      expect(find.byKey(const Key('tab-wallet')), findsNothing);
      services.sync.stop();
    });

    testWidgets('a frozen account sees why', (tester) async {
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson(status: 'frozen'))));
      await pumpApp(tester, HomeScreen(services: services));
      expect(find.textContaining('under review'), findsOneWidget);
      services.sync.stop();
    });

    testWidgets('offline keeps the last-known data and says so', (tester) async {
      SharedPreferences.setMockInitialValues({'home_cache': jsonEncode(homeJson())});
      final services = await servicesFor(tester, FakeServer((_, _) => throw http.ClientException('down')));
      await pumpApp(tester, HomeScreen(services: services));
      expect(find.text('Level 12'), findsOneWidget);
      expect(find.textContaining('Quick Rounds still work'), findsOneWidget);
      services.sync.stop();
    });

    testWidgets('a server error offers a retry', (tester) async {
      final services = await servicesFor(tester, FakeServer((_, _) => errorResponse('x', 500)));
      await pumpApp(tester, HomeScreen(services: services));
      expect(find.text('Try again'), findsWidgets);
      services.sync.stop();
    });
  });

  group('initials', () {
    HomeData named(String name) => HomeData.fromJson({...homeJson(), 'display_name': name});

    test('come from the name', () {
      expect(named('Player 4821').initials, 'P4');
      expect(named('Mama Tolu').initials, 'MT');
      expect(named('Ada').initials, 'Ad');
    });
  });

  group('Puzzle picker', () {
    testWidgets('choosing a type asks the server for that type', (tester) async {
      final server = FakeServer(serverFor(homeJson()));
      final services = await servicesFor(tester, server);
      await pumpApp(tester, HomeScreen(services: services, initialTab: AppTab.play));
      await tester.tap(find.byKey(const Key('pick-rotate_fit')));
      await tester.pump();
      expect(server.bodies['/v1/rounds/start']!['puzzle_type'], 'rotate_fit');
      await tester.pumpAndSettle();
      services.sync.stop();
    });

    testWidgets('shows level and best from the server', (tester) async {
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson())));
      await pumpApp(tester, HomeScreen(services: services, initialTab: AppTab.play));
      expect(find.text('Level 4'), findsOneWidget);
      expect(find.text('Best 2,060'), findsOneWidget);
      services.sync.stop();
    });

    testWidgets('hides a switched-off type', (tester) async {
      final server = FakeServer((path, body) {
        if (path == '/v1/config') {
          return jsonResponse({
            'version': 1,
            'config': {
              'puzzle_types': {'rotate_fit': false},
            },
          });
        }
        return serverFor(homeJson())(path, body);
      });
      final services = await servicesFor(tester, server);
      await tester.runAsync(services.config.load);
      await pumpApp(tester, HomeScreen(services: services, initialTab: AppTab.play));
      expect(find.byKey(const Key('pick-rotate_fit')), findsNothing);
      expect(find.byKey(const Key('pick-number_balance')), findsOneWidget);
      services.sync.stop();
    });

    testWidgets('offline with nothing saved says to connect', (tester) async {
      final services = await servicesFor(tester, FakeServer((_, _) => throw http.ClientException('down')));
      SharedPreferences.setMockInitialValues({});
      await pumpApp(tester, HomeScreen(services: services, initialTab: AppTab.play));
      expect(find.textContaining('Connect to get more'), findsOneWidget);
      services.sync.stop();
    });

    testWidgets('Practice appears only in calm mode', (tester) async {
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson())));
      await pumpApp(tester, HomeScreen(services: services, initialTab: AppTab.play), height: 1100);
      expect(find.byKey(const Key('practice')), findsNothing);
      await tester.runAsync(() => services.settings.setCalmMode(true));
      await tester.pump();
      expect(find.byKey(const Key('practice')), findsOneWidget);
      services.sync.stop();
    });
  });

  group('Practice', () {
    testWidgets('sends nothing to the server', (tester) async {
      final server = FakeServer(serverFor(homeJson()));
      final services = await servicesFor(tester, server);
      final plan = (await tester.runAsync(services.rounds.practicePlan))!;
      expect(plan.practice, isTrue);
      server.requests.clear();
      await pumpApp(tester, RoundScreen(services: services, plan: plan));
      await tester.tap(find.bySemanticsLabel('Quit round'));
      await tester.pumpAndSettle();
      expect(server.requests.where((p) => p.startsWith('/v1/rounds')), isEmpty);
    });
  });

  group('Wallet', () {
    testWidgets('while the rate is TBD: balance and pending, no Withdraw and no naira', (tester) async {
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson())));
      await pumpApp(tester, Scaffold(body: WalletTab(services: services)));
      expect(find.text('2,450 RP'), findsOneWidget);
      expect(find.textContaining('300 RP pending'), findsOneWidget);
      expect(find.text('Withdrawals open once the Nigeria rate is set.'), findsOneWidget);
      expect(find.text('Withdraw'), findsNothing);
      expect(find.textContaining('₦'), findsNothing);
    });

    testWidgets('offers a retry when it cannot load', (tester) async {
      final services = await servicesFor(tester, FakeServer((_, _) => throw http.ClientException('down')));
      await pumpApp(tester, Scaffold(body: WalletTab(services: services)));
      expect(find.text('Try again'), findsOneWidget);
    });
  });

  group('Profile', () {
    Future<(AppServices, FakeServer)> open(WidgetTester tester, [Handler? handler]) async {
      final server = FakeServer(handler ?? serverFor(homeJson()));
      final services = await servicesFor(tester, server);
      await tester.runAsync(services.home.load);
      await pumpApp(tester, ProfileScreen(services: services), height: 1400);
      return (services, server);
    }

    testWidgets('shows the name, age status and phone ending', (tester) async {
      await open(tester);
      expect(find.text('Player 4821'), findsOneWidget);
      expect(find.text('18+ · cash rewards on'), findsOneWidget);
      expect(find.textContaining('Phone ends 5325'), findsOneWidget);
    });

    testWidgets('shows the Delete account link (M5)', (tester) async {
      await open(tester);
      expect(find.byKey(const Key('delete-account')), findsOneWidget);
    });

    testWidgets('toggles save and survive a restart', (tester) async {
      final (services, server) = await open(tester);
      await tester.tap(find.byKey(const Key('toggle-large-text')));
      await tester.pump();
      expect(services.settings.largeText, isTrue);
      expect(server.bodies['/v1/settings'], {'large_text': true});
      final prefs = (await tester.runAsync(SharedPreferences.getInstance))!;
      expect(prefs.getBool('setting_large_text'), isTrue);
    });

    for (final (key, read) in <(String, bool Function(AppSettings))>[
      ('calm-mode', (s) => s.calmMode),
      ('sound', (s) => !s.sound),
      ('music', (s) => !s.music),
      ('haptics', (s) => !s.haptics),
    ]) {
      testWidgets('toggle $key works', (tester) async {
        final (services, _) = await open(tester);
        await tester.tap(find.byKey(Key('toggle-$key')));
        await tester.pump();
        expect(read(services.settings), isTrue);
      });
    }

    testWidgets('a refused name shows why and keeps the sheet open', (tester) async {
      await open(tester, (path, body) {
        return path == '/v1/profile/name'
            ? errorResponse('name_not_allowed', 400)
            : serverFor(homeJson())(path, body);
      });
      await tester.tap(find.byKey(const Key('edit-name')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const Key('name-field')), '08031234567');
      await tester.tap(find.byKey(const Key('save-name')));
      await tester.pumpAndSettle();
      expect(find.textContaining("can't be used"), findsOneWidget);
    });

    testWidgets('a good name updates Profile', (tester) async {
      await open(tester, (path, body) {
        return path == '/v1/profile/name'
            ? jsonResponse({'name': 'Mama Tolu'})
            : serverFor(homeJson())(path, body);
      });
      await tester.tap(find.byKey(const Key('edit-name')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const Key('name-field')), 'Mama Tolu');
      await tester.tap(find.byKey(const Key('save-name')));
      await tester.pumpAndSettle();
      expect(find.text('Mama Tolu'), findsOneWidget);
    });

    testWidgets('Language and Avatars are honest lines, not buttons that lead nowhere (M7b step 7)', (tester) async {
      await open(tester);
      expect(find.text('English (more languages later)'), findsOneWidget);
      expect(find.text('Coming soon'), findsOneWidget);
      for (final key in ['profile-language', 'profile-avatars']) {
        expect(find.descendant(of: find.byKey(Key(key)), matching: find.byType(InkWell)), findsNothing);
      }
      await tester.tap(find.text('Avatars and badges'));
      await tester.pump();
      expect(find.byType(SnackBar), findsNothing);
    });

    testWidgets('Replay tutorial opens the tutorial and returns', (tester) async {
      await open(tester);
      await tester.tap(find.byKey(const Key('replay-tutorial')));
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(find.byType(TutorialScreen), findsOneWidget);
      await tester.tap(find.byKey(const Key('tutorial-skip')));
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(find.byType(ProfileScreen), findsOneWidget);
    });

    testWidgets('sign out ends the session and returns to Welcome', (tester) async {
      final server = FakeServer(serverFor(homeJson()));
      final (services, store) = (await tester.runAsync(() => buildServices(server)))!;
      await tester.runAsync(() async {
        await store.write('refresh_token', 'saved');
        await services.home.load();
      });
      await pumpApp(tester, ProfileScreen(services: services), height: 1400);
      await tester.tap(find.byKey(const Key('sign-out')));
      await tester.pumpAndSettle();
      expect(find.byType(WelcomeScreen), findsOneWidget);
      expect(server.requests, contains('/v1/auth/logout'));
    });

    testWidgets('sign out warns when rounds would be lost, and can be cancelled', (tester) async {
      final server = FakeServer((_, _) => throw http.ClientException('down'));
      final services = await servicesFor(tester, server);
      await tester.runAsync(
        () => services.rounds.finishRound({'seed': 'one', 'device_ended_ms': 1, 'moves': <Object>[]}),
      );
      await pumpApp(tester, ProfileScreen(services: services), height: 1400);
      await tester.tap(find.byKey(const Key('sign-out')));
      await tester.pumpAndSettle();
      expect(find.textContaining('will be lost'), findsOneWidget);
      await tester.tap(find.text('Stay signed in'));
      await tester.pumpAndSettle();
      expect(find.byType(ProfileScreen), findsOneWidget);
      services.sync.stop();
    });
  });

  group('Tutorial', () {
    testWidgets('walks through three steps and finishes', (tester) async {
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson())));
      var done = 0;
      await pumpApp(tester, TutorialScreen(services: services, onDone: () => done += 1));
      expect(find.text('Find what comes next'), findsOneWidget);
      await tester.tap(find.byKey(const Key('tutorial-next')));
      await tester.pump();
      expect(find.text('Make both sides equal'), findsOneWidget);
      await tester.tap(find.byKey(const Key('tutorial-next')));
      await tester.pump();
      expect(find.text('Turn the shape to fit'), findsOneWidget);
      await tester.tap(find.byKey(const Key('tutorial-next')));
      await tester.pump();
      await tester.pump();
      expect(done, 1);
      expect(services.settings.tutorialSeen, isTrue);
    });
  });

  group('tap targets (C11)', () {
    const guideline = MinimumTapTargetGuideline(size: Size(44, 44), link: 'CLAUDE.md');

    testWidgets('Home', (tester) async {
      final handle = tester.ensureSemantics();
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson())));
      await pumpApp(tester, HomeScreen(services: services));
      await expectLater(tester, meetsGuideline(guideline));
      services.sync.stop();
      handle.dispose();
    });

    testWidgets('Picker', (tester) async {
      final handle = tester.ensureSemantics();
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson())));
      await pumpApp(tester, HomeScreen(services: services, initialTab: AppTab.play));
      await expectLater(tester, meetsGuideline(guideline));
      services.sync.stop();
      handle.dispose();
    });

    testWidgets('Profile', (tester) async {
      final handle = tester.ensureSemantics();
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson())));
      await tester.runAsync(services.home.load);
      await pumpApp(tester, ProfileScreen(services: services), height: 1400);
      await expectLater(tester, meetsGuideline(guideline));
      handle.dispose();
    });
  });

  group('large text never overflows', () {
    testWidgets('Profile', (tester) async {
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson())));
      await tester.runAsync(services.home.load);
      await pumpApp(tester, ProfileScreen(services: services), height: 1600, scale: 1.25);
      expect(tester.takeException(), isNull);
    });

    testWidgets('Tutorial', (tester) async {
      final services = await servicesFor(tester, FakeServer(serverFor(homeJson())));
      await pumpApp(tester, TutorialScreen(services: services, onDone: () {}), scale: 1.25);
      expect(tester.takeException(), isNull);
    });
  });
}
