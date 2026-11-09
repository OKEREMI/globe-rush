import 'dart:convert';
import 'dart:io';

import 'package:app/core/app_services.dart';
import 'package:app/core/theme/app_theme.dart';
import 'package:app/features/daily/daily_repository.dart';
import 'package:app/features/daily/daily_result_screen.dart';
import 'package:app/features/daily/daily_screen.dart';
import 'package:app/features/daily/leaderboards_screen.dart';
import 'package:app/features/home/home_screen.dart';
import 'package:app/features/rounds/engine/generators.dart' show Json;
import 'package:app/l10n/generated/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import '../support/test_app.dart';

final rules = jsonDecode(File('assets/puzzle_rules/v2.json').readAsStringSync()) as Json;

Future<void> loadFont(String family) async {
  final bytes = File('assets/fonts/$family.ttf').readAsBytesSync();
  final loader = FontLoader(family)..addFont(Future.value(ByteData.sublistView(bytes)));
  await loader.load();
}

const grid = [
  'fast', 'fast', 'fast', 'slow', 'fast',
  'fast', 'slow', 'fast', 'fast', 'fast',
  'fast', 'fast', 'fast', 'fast', 'wrong',
];

Json board({bool ranked = true}) => {
  'entries': [
    {'rank': 1, 'name': 'Player 4821', 'value': 41000, 'is_you': false},
    {'rank': 2, 'name': 'Player 1773', 'value': 44000, 'is_you': false},
    {'rank': 3, 'name': 'Player 9052', 'value': 47000, 'is_you': false},
  ],
  'you': ranked ? {'rank': 1204, 'value': 72000} : null,
};

Json challengeList() => {
  'challenges': [
    {'key': 'play_rounds', 'target': 3, 'progress': 2, 'completed': false, 'xp': 15, 'rp': 5},
    {'key': 'reach_combo', 'target': 5, 'progress': 5, 'completed': true, 'xp': 15, 'rp': 5},
    {'key': 'finish_daily', 'target': 1, 'progress': 0, 'completed': false, 'xp': 15, 'rp': 5},
  ],
};

Json today(String status) => {
  'date': '2031-05-14',
  'number': 142,
  'status': status,
  'seconds_to_reset': 22360,
  'streak': {'current': 7, 'longest': 9},
  'result': status == 'finished'
      ? {'status': 'finished', 'rank_time_ms': 72000, 'correct': 14, 'grid': grid, 'xp': 48}
      : null,
  'rank': null,
};

http.Response Function(String, Map<String, dynamic>) serverWith(String status) {
  return (path, body) {
    if (path == '/v1/daily/today') return jsonResponse(today(status));
    if (path == '/v1/challenges/today') return jsonResponse(challengeList());
    if (path.startsWith('/v1/leaderboards')) return jsonResponse(board());
    return errorResponse('not_found', 404);
  };
}

Future<AppServices> servicesFor(WidgetTester tester, String status) async {
  final server = FakeServer(serverWith(status));
  return (await tester.runAsync(() => buildServices(server)))!.$1;
}

Future<void> pumpScreen(WidgetTester tester, Widget screen) async {
  debugDisableShadows = false;
  tester.view.physicalSize = const Size(780, 1688);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: buildAppTheme(),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: screen,
    ),
  );
  await tester.pump();
  await tester.pump();
  await tester.pump();
}

Future<void> expectGolden(String name) async {
  await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/$name.png'));
  debugDisableShadows = true;
}

const result = DailyResult(
  date: '2031-05-14',
  number: 142,
  status: 'finished',
  rankTimeMs: 72000,
  correct: 14,
  grid: grid,
  streak: DailyStreak(current: 8, longest: 9),
  xp: 48,
  rank: 1204,
);

void main() {
  setUpAll(() async {
    await loadFont('Fredoka');
    await loadFont('Inter');
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('Daily result and share grid (Daily.png)', (tester) async {
    await pumpScreen(
      tester,
      DailyResultScreen(services: await servicesFor(tester, 'finished'), result: result),
    );
    await expectGolden('daily_result');
  });

  testWidgets('Leaderboards (no mockup)', (tester) async {
    await pumpScreen(tester, LeaderboardsScreen(services: await servicesFor(tester, 'finished')));
    await expectGolden('leaderboards');
  });

  testWidgets('Daily play (no mockup)', (tester) async {
    await pumpScreen(
      tester,
      DailyScreen(
        services: await servicesFor(tester, 'available'),
        clockMs: () => 1000,
        start: DailyStart(
          date: '2031-05-14',
          number: 142,
          seed: 'a1b2c3d4e5f60718',
          rules: rules,
          elapsedMs: 0,
          savedMoves: const [],
        ),
      ),
    );
    await expectGolden('daily_play');
  });

  for (final status in ['available', 'finished']) {
    testWidgets('Home with Daily card and challenges: $status', (tester) async {
      await pumpScreen(tester, HomeScreen(services: await servicesFor(tester, status)));
      await expectGolden('home_daily_$status');
    });
  }
}
