import 'dart:io';

import 'package:app/core/app_services.dart';
import 'package:app/core/theme/app_theme.dart';
import 'package:app/features/home/home_screen.dart';
import 'package:app/features/profile/profile_screen.dart';
import 'package:app/features/tutorial/tutorial_screen.dart';
import 'package:app/l10n/generated/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../support/test_app.dart';

Future<void> loadFont(String family) async {
  final bytes = File('assets/fonts/$family.ttf').readAsBytesSync();
  final loader = FontLoader(family)..addFont(Future.value(ByteData.sublistView(bytes)));
  await loader.load();
}

const grid = ['fast', 'fast', 'fast', 'slow', 'fast', 'fast', 'slow', 'fast', 'fast', 'fast', 'fast', 'fast', 'fast', 'fast', 'wrong'];

Map<String, dynamic> home() => {
  'display_name': 'Player 4821',
  'phone_last4': '5325',
  'is_adult': true,
  'status': 'active',
  'wallet_frozen': false,
  'local_hour': 8,
  'level': 12,
  'into_level': 840,
  'for_next': 1000,
  'streak': {'current': 7, 'longest': 23},
  'rounds_played': 412,
  'wallet': {'available': 2450, 'pending': 300},
  'rank_today': 1204,
  'per_type': [
    {'type': 'what_comes_next', 'level': 4, 'best': 1840},
    {'type': 'number_balance', 'level': 3, 'best': 1215},
    {'type': 'rotate_fit', 'level': 5, 'best': 2060},
  ],
};

Future<AppServices> servicesFor(WidgetTester tester) async {
  final server = FakeServer((path, body) {
    return switch (path) {
      '/v1/home' => jsonResponse(home()),
      '/v1/settings' => jsonResponse({'large_text': false, 'calm_mode': true, 'sound': true, 'haptics': true}),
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
      '/v1/wallet' => jsonResponse({
        'available': 2150,
        'pending': 300,
        'next_release_at': DateTime.now().toUtc().add(const Duration(hours: 18)).toIso8601String(),
        'frozen': false,
      }),
      _ => errorResponse('not_found', 404),
    };
  });
  final services = (await tester.runAsync(() => buildServices(server)))!.$1;
  await tester.runAsync(services.home.load);
  return services;
}

Future<void> pumpScreen(WidgetTester tester, Widget screen, double scale, {double height = 844}) async {
  debugDisableShadows = false;
  tester.view.physicalSize = Size(780, height * 2);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MaterialApp(
      debugShowCheckedModeBanner: false,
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
  for (var i = 0; i < 8; i += 1) {
    await tester.pump();
  }
}

Future<void> expectGolden(String name) async {
  await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/$name.png'));
  debugDisableShadows = true;
}

void main() {
  setUpAll(() async {
    await loadFont('Fredoka');
    await loadFont('Inter');
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('large text on a narrow phone, with the real fonts', () {
    Future<void> check(WidgetTester tester, Widget Function(AppServices) screen, double height) async {
      final services = await servicesFor(tester);
      tester.view.physicalSize = Size(320, height);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          theme: buildAppTheme(),
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(textScaler: const TextScaler.linear(1.25)),
            child: child!,
          ),
          home: screen(services),
        ),
      );
      for (var i = 0; i < 8; i += 1) {
        await tester.pump();
      }
      expect(tester.takeException(), isNull);
      services.sync.stop();
    }

    testWidgets('Home', (t) => check(t, (s) => HomeScreen(services: s), 900));
    testWidgets('Picker', (t) => check(t, (s) => HomeScreen(services: s, initialTab: AppTab.play), 900));
    testWidgets('Wallet', (t) => check(t, (s) => HomeScreen(services: s, initialTab: AppTab.wallet), 900));
    testWidgets('Profile', (t) => check(t, (s) => ProfileScreen(services: s), 1500));
    testWidgets('Tutorial', (t) async {
      await check(t, (s) => TutorialScreen(services: s, onDone: () {}), 900);
      await t.pumpWidget(const SizedBox());
    });
  });

  for (final (suffix, scale) in const [('', 1.0), ('_large', 1.25)]) {
    testWidgets('Home$suffix', (tester) async {
      final services = await servicesFor(tester);
      await pumpScreen(tester, HomeScreen(services: services), scale);
      await expectGolden('m7_home$suffix');
      services.sync.stop();
    });

    testWidgets('Picker$suffix', (tester) async {
      final services = await servicesFor(tester);
      await pumpScreen(tester, HomeScreen(services: services, initialTab: AppTab.play), scale);
      await expectGolden('m7_picker$suffix');
      services.sync.stop();
    });

    testWidgets('Wallet$suffix', (tester) async {
      final services = await servicesFor(tester);
      await pumpScreen(tester, HomeScreen(services: services, initialTab: AppTab.wallet), scale);
      await expectGolden('m7_wallet$suffix');
      services.sync.stop();
    });

    testWidgets('Profile$suffix', (tester) async {
      final services = await servicesFor(tester);
      await pumpScreen(
        tester,
        ProfileScreen(services: services),
        scale,
        height: scale == 1 ? 1100 : 1300,
      );
      await expectGolden('m7_profile$suffix');
    });

    for (final step in const [0, 1, 2]) {
      testWidgets('Tutorial ${step + 1}$suffix', (tester) async {
        final services = await servicesFor(tester);
        await pumpScreen(
          tester,
          TutorialScreen(services: services, onDone: () {}, initialStep: step),
          scale,
        );
        await expectGolden('m7_tutorial_${step + 1}$suffix');
        await tester.pumpWidget(const SizedBox());
      });
    }
  }
}
