import 'dart:convert';
import 'dart:io';

import 'package:app/core/app_services.dart';
import 'package:app/core/theme/app_theme.dart';
import 'package:app/features/daily/challenges_card.dart';
import 'package:app/features/daily/daily_repository.dart';
import 'package:app/features/daily/daily_result_screen.dart';
import 'package:app/features/daily/daily_screen.dart';
import 'package:app/features/daily/leaderboards_screen.dart';
import 'package:app/features/daily/share_text.dart';
import 'package:app/features/home/home_screen.dart';
import 'package:app/features/rounds/engine/daily.dart';
import 'package:app/features/rounds/engine/generators.dart' show Json;
import 'package:app/l10n/generated/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'support/test_app.dart';

const seed = 'a1b2c3d4e5f60718';
const date = '2031-05-14';
final rules = jsonDecode(File('assets/puzzle_rules/v2.json').readAsStringSync()) as Json;

Json finished(int correct) => {
  'date': date,
  'number': 142,
  'status': 'finished',
  'rank_time_ms': 72000,
  'correct': correct,
  'grid': List.filled(15, 'fast'),
  'xp': 50,
  'streak': {'current': 3, 'longest': 3},
  'rank': 7,
};

http.Response boardless(String path, Map<String, dynamic> body) {
  if (path == '/v1/daily/submit') return jsonResponse(finished(15));
  if (path.startsWith('/v1/leaderboards')) {
    return jsonResponse({'entries': <Object>[], 'you': null});
  }
  return errorResponse('not_found', 404);
}

Future<AppServices> servicesWith(WidgetTester tester, FakeServer server) async {
  return (await tester.runAsync(() => buildServices(server)))!.$1;
}

Future<void> pump(WidgetTester tester, Widget screen) async {
  tester.view.physicalSize = const Size(390, 844);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MaterialApp(
      theme: buildAppTheme(),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: screen,
    ),
  );
  await tester.pump();
}

DailyStart startWith({List<Json> saved = const [], int elapsed = 0}) {
  return DailyStart(date: date, number: 142, seed: seed, rules: rules, elapsedMs: elapsed, savedMoves: saved);
}

Future<void> answerCorrectly(WidgetTester tester, Json item) async {
  final inkWells = find.byType(InkWell);
  switch (item['type']) {
    case 'number_balance':
      for (final tile in (item['answer'] as List).cast<int>()) {
        await tester.tap(inkWells.at(tile));
        await tester.pump();
      }
    case 'rotate_fit':
      final option = (item['answer'] as List).first as int;
      await tester.tap(inkWells.at(option));
      await tester.pump();
      if (item['player_rotates'] == true) {
        final shown = ((item['options'] as List)[option] as Json)['rotation'] as int;
        for (var i = 0; i < (4 - shown) % 4; i += 1) {
          await tester.tap(inkWells.at(option));
          await tester.pump();
        }
        await tester.tap(find.byKey(const Key('rotate-board')));
        await tester.pump();
      }
    default:
      await tester.tap(inkWells.at(item['answer'] as int));
      await tester.pump();
  }
}

Future<void> playAll(WidgetTester tester, void Function(int) tick, {int from = 0}) async {
  final plan = dailyPlan(seed, rules);
  for (var index = from; index < 15; index += 1) {
    tick(index);
    await answerCorrectly(tester, dailyItem(seed, index, rules, plan));
  }
}

Map<String, dynamic> todayJson(String status) => {
  'date': date,
  'number': 142,
  'status': status,
  'seconds_to_reset': 100,
  'streak': {'current': 1, 'longest': 1},
  'result': status == 'finished' ? finished(15) : null,
  'rank': null,
};

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('share text', () {
    const grid = ['fast', 'slow', 'wrong', 'fast', 'fast', 'fast', 'fast', 'fast', 'fast', 'fast', 'fast', 'fast', 'fast', 'fast', 'wrong'];
    String text() => shareText(
      number: 142,
      grid: grid,
      rankTimeMs: 72000,
      correct: 13,
      streakLine: '8 day streak',
      link: 'https://example.test/app',
    );

    test('has three rows of five, the result and a link', () {
      expect(text().split('\n'), [
        'Globe Rush #142',
        '✅🔶⬜✅✅',
        '✅✅✅✅✅',
        '✅✅✅✅⬜',
        '1:12 · 13/15 · 8 day streak',
        'https://example.test/app',
      ]);
    });

    test('reveals nothing about any answer', () {
      final body = text().split('\n').sublist(1, 4).join();
      expect(body.runes.toSet().difference({0x2705, 0x1F536, 0x2B1C}), isEmpty);
    });

    test('formats time as minutes and seconds', () {
      expect(formatClock(72000), '1:12');
      expect(formatClock(5000), '0:05');
    });
  });

  group('playing', () {
    testWidgets('all 15 answers are submitted with no score shown', (tester) async {
      final server = FakeServer(boardless);
      final services = await servicesWith(tester, server);
      var now = 0;
      await pump(tester, DailyScreen(services: services, start: startWith(), clockMs: () => now));
      await playAll(tester, (_) => now += 1000);
      await tester.pumpAndSettle();

      expect(find.byType(DailyResultScreen), findsOneWidget);
      final body = server.bodies['/v1/daily/submit']!;
      expect(body['date'], date);
      expect(body['moves'], hasLength(15));
      expect(body.containsKey('score'), isFalse);
    });

    testWidgets('each answer is saved, so a crash loses nothing', (tester) async {
      final services = await servicesWith(tester, FakeServer(boardless));
      var now = 500;
      await pump(tester, DailyScreen(services: services, start: startWith(), clockMs: () => now));
      await answerCorrectly(tester, dailyItem(seed, 0, rules));
      final resumed = await tester.runAsync(() async {
        final prefs = await SharedPreferences.getInstance();
        return jsonDecode(prefs.getString('daily_progress_$date')!) as List;
      });
      expect(resumed, hasLength(1));
    });

    testWidgets('resuming continues from the next item, on the running clock', (tester) async {
      final server = FakeServer(boardless);
      final services = await servicesWith(tester, server);
      final firstItem = dailyItem(seed, 0, rules);
      final move = <String, dynamic>{'shown_ms': 0, 'answered_ms': 900};
      switch (firstItem['type']) {
        case 'number_balance':
          move['placed'] = firstItem['answer'];
        case 'rotate_fit':
          move['pieces'] = [
            {'option': (firstItem['answer'] as List).first, 'rotations': 0},
          ];
        default:
          move['choice'] = firstItem['answer'];
      }
      var now = 60000;
      await pump(
        tester,
        DailyScreen(services: services, start: startWith(saved: [move], elapsed: 60000), clockMs: () => now),
      );
      await playAll(tester, (_) => now += 1000, from: 1);
      await tester.pumpAndSettle();
      final moves = (server.bodies['/v1/daily/submit']!['moves'] as List).cast<Json>();
      expect(moves, hasLength(15));
      expect(moves[1]['shown_ms'], greaterThanOrEqualTo(60000));
    });

    testWidgets('a lost connection offers a retry and keeps the answers', (tester) async {
      final server = FakeServer((_, _) => throw http.ClientException('down'));
      final services = await servicesWith(tester, server);
      var now = 0;
      await pump(tester, DailyScreen(services: services, start: startWith(), clockMs: () => now));
      await playAll(tester, (_) => now += 1000);
      await tester.pumpAndSettle();
      expect(find.text('Try again'), findsOneWidget);

      server.handler = boardless;
      await tester.tap(find.text('Try again'));
      await tester.pumpAndSettle();
      expect(find.byType(DailyResultScreen), findsOneWidget);
    });

    testWidgets('a rejected attempt says so', (tester) async {
      final server = FakeServer((path, body) {
        return path == '/v1/daily/submit'
            ? jsonResponse({'date': date, 'number': 142, 'status': 'rejected', 'reason': 'x', 'xp': 0, 'grid': null})
            : boardless(path, body);
      });
      final services = await servicesWith(tester, server);
      var now = 0;
      await pump(tester, DailyScreen(services: services, start: startWith(), clockMs: () => now));
      await playAll(tester, (_) => now += 1000);
      await tester.pumpAndSettle();
      expect(find.textContaining("couldn't be counted"), findsOneWidget);
    });
  });

  group('Home', () {
    http.Response home(String status, String path) {
      if (path == '/v1/daily/today') return jsonResponse(todayJson(status));
      if (path == '/v1/challenges/today') return jsonResponse({'challenges': <Object>[]});
      return errorResponse('not_found', 404);
    }

    testWidgets('offers to play when available', (tester) async {
      final services = await servicesWith(tester, FakeServer((p, _) => home('available', p)));
      await pump(tester, HomeScreen(services: services));
      await tester.pump();
      await tester.pump();
      expect(find.text("Play today's puzzle"), findsOneWidget);
      expect(find.text('Puzzle #142'), findsOneWidget);
      services.sync.stop();
    });

    testWidgets('offers to continue when an attempt is open', (tester) async {
      final services = await servicesWith(tester, FakeServer((p, _) => home('in_progress', p)));
      await pump(tester, HomeScreen(services: services));
      await tester.pump();
      await tester.pump();
      expect(find.text("Continue today's puzzle"), findsOneWidget);
      services.sync.stop();
    });

    testWidgets('shows the result when already played, and starts nothing', (tester) async {
      final server = FakeServer((p, _) => home('finished', p));
      final services = await servicesWith(tester, server);
      await pump(tester, HomeScreen(services: services));
      await tester.pump();
      await tester.pump();
      await tester.tap(find.byKey(const Key('daily-play')));
      await tester.pumpAndSettle();
      expect(find.byType(DailyResultScreen), findsOneWidget);
      expect(server.requests, isNot(contains('/v1/daily/start')));
    });

    testWidgets('is greyed out and offers no start when offline', (tester) async {
      final services = await servicesWith(tester, FakeServer((_, _) => throw http.ClientException('down')));
      await pump(tester, HomeScreen(services: services));
      await tester.pump();
      await tester.pump();
      final button = tester.widget<InkWell>(find.byKey(const Key('daily-play')));
      expect(button.onTap, isNull);
      services.sync.stop();
    });

    testWidgets('opens Leaderboards from the link', (tester) async {
      final services = await servicesWith(tester, FakeServer((p, _) => p.startsWith('/v1/leaderboards')
          ? jsonResponse({'entries': <Object>[], 'you': null})
          : home('available', p)));
      await pump(tester, HomeScreen(services: services));
      await tester.pump();
      await tester.pump();
      await tester.ensureVisible(find.byKey(const Key('leaderboards-link')));
      await tester.tap(find.byKey(const Key('leaderboards-link')));
      await tester.pumpAndSettle();
      expect(find.byType(LeaderboardsScreen), findsOneWidget);
      expect(find.text('Be the first today'), findsOneWidget);
      expect(find.text('Play to get on the board'), findsOneWidget);
    });
  });

  group('leaderboards', () {
    testWidgets('tabs ask the server for the right board and region', (tester) async {
      final server = FakeServer((p, _) => jsonResponse({'entries': <Object>[], 'you': null}));
      final seen = <String>[];
      final inner = server.handler;
      server.handler = (path, body) {
        seen.add(path);
        return inner(path, body);
      };
      final services = await servicesWith(tester, server);
      await pump(tester, LeaderboardsScreen(services: services));
      await tester.pump();
      await tester.tap(find.text('This week'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Global'));
      await tester.pumpAndSettle();
      expect(seen, containsAll(['/v1/leaderboards/daily', '/v1/leaderboards/weekly']));
      expect(server.requests.where((p) => p == '/v1/leaderboards/weekly'), hasLength(2));
    });

    testWidgets('shows a retry when it cannot load', (tester) async {
      final services = await servicesWith(tester, FakeServer((_, _) => throw http.ClientException('down')));
      await pump(tester, LeaderboardsScreen(services: services));
      await tester.pumpAndSettle();
      expect(find.text('Try again'), findsOneWidget);
    });
  });

  group('challenges card', () {
    const base = DailyChallenge(key: 'finish_daily', target: 1, progress: 0, completed: false, xp: 15, rp: 5);

    Future<void> show(WidgetTester tester, DailyChallenge challenge) {
      return pump(tester, Scaffold(body: ChallengesCard(challenges: [challenge])));
    }

    testWidgets('shows XP and RP for an adult', (tester) async {
      await show(tester, base);
      expect(find.text('+15 XP · +5 RP'), findsOneWidget);
    });

    testWidgets('never mentions RP for an under-18', (tester) async {
      await show(tester, const DailyChallenge(key: 'finish_daily', target: 1, progress: 0, completed: false, xp: 15, rp: 0));
      expect(find.text('+15 XP'), findsOneWidget);
      expect(find.textContaining('RP'), findsNothing);
    });
  });
}
