import 'dart:convert';
import 'dart:io';

import 'package:app/core/app_services.dart';
import 'package:app/core/theme/app_theme.dart';
import 'package:app/features/home/home_screen.dart';
import 'package:app/features/rounds/engine/generators.dart';
import 'package:app/features/rounds/puzzle_palette.dart';
import 'package:app/features/rounds/result_screen.dart';
import 'package:app/features/rounds/round_repository.dart';
import 'package:app/features/rounds/round_screen.dart';
import 'package:app/features/rounds/round_store.dart';
import 'package:app/features/rounds/views/puzzle_views.dart';
import 'package:app/l10n/generated/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'support/test_app.dart';

const seed = 'a1b2c3d4e5f60718';
final rules = jsonDecode(File('assets/puzzle_rules/v1.json').readAsStringSync()) as Json;

Json serverResult({String status = 'verified', int score = 500}) {
  return {
    'seed': seed,
    'status': status,
    'score': score,
    'correct': 3,
    'attempted': 3,
    'accuracy_bp': 10000,
    'best_combo': 3,
    'stars': 3,
    'xp': 16,
    'new_best': true,
  };
}

http.Response happy(String path, Map<String, dynamic> body) {
  return switch (path) {
    '/v1/rounds/submit' => jsonResponse({
      'results': [serverResult()],
    }),
    _ => errorResponse('not_found', 404),
  };
}

Future<void> pumpApp(WidgetTester tester, Widget screen) async {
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
}

RoundPlan planOf(String type, {int level = 2}) {
  return RoundPlan(seed: seed, type: type, startLevel: level, rules: rules, offline: false);
}

Future<(AppServices, FakeServer)> setUpServices(Handler handler) async {
  final server = FakeServer(handler);
  final (services, _) = await buildServices(server);
  return (services, server);
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({
      'hint_seen_what_comes_next': true,
      'hint_seen_number_balance': true,
      'hint_seen_rotate_fit': true,
    });
  });

  Future<void> playToEnd(WidgetTester tester, AppServices services, void Function(int) setClock) async {
    setClock(61000);
    await tester.pump(const Duration(milliseconds: 200));
    await tester.pumpAndSettle();
  }

  testWidgets('Home starts a round and shows the countdown', (tester) async {
    final (services, server) = await setUpServices((path, body) {
      if (path == '/v1/rounds/start') {
        return jsonResponse({
          'seed': seed,
          'puzzle_type': 'what_comes_next',
          'start_level': 2,
          'generator': 1,
          'rules_version': 1,
          'expires_at': '2099-01-01T00:00:00Z',
        });
      }
      return errorResponse('not_found', 404);
    });
    await tester.runAsync(() => services.config.saveRules(1, rules));
    await pumpApp(tester, HomeScreen(services: services));
    await tester.pump();
    await tester.tap(find.byKey(const Key('quick-round')));
    await tester.pumpAndSettle();
    expect(find.byType(RoundScreen), findsOneWidget);
    expect(find.text('3'), findsOneWidget);
    expect(server.bodies['/v1/rounds/start'], {'generator': 1});
  });

  testWidgets('a switched-off game shows a message, not a crash', (tester) async {
    final (services, _) = await setUpServices((path, body) {
      return path == '/v1/rounds/start'
          ? errorResponse('no_puzzle_types', 409)
          : errorResponse('not_found', 404);
    });
    await pumpApp(tester, HomeScreen(services: services));
    await tester.pump();
    await tester.tap(find.byKey(const Key('quick-round')));
    await tester.pumpAndSettle();
    expect(find.textContaining('resting'), findsOneWidget);
    expect(find.byType(RoundScreen), findsNothing);
  });

  testWidgets('a finished round shows the server result', (tester) async {
    final (services, server) = await setUpServices(happy);
    var now = 0;
    await pumpApp(
      tester,
      RoundScreen(
        services: services,
        plan: planOf('what_comes_next'),
        clockMs: () => now,
        skipCountdown: true,
      ),
    );
    await playToEnd(tester, services, (v) => now = v);
    expect(find.byType(ResultScreen), findsOneWidget);
    expect(find.text('500'), findsOneWidget);
    expect(find.text('+16 XP'), findsOneWidget);
    expect((server.bodies['/v1/rounds/submit']!['rounds'] as List).single['seed'], seed);
  });

  testWidgets('with no connection the round is kept and marked pending', (tester) async {
    final (services, _) = await setUpServices((_, _) => throw http.ClientException('down'));
    var now = 0;
    await pumpApp(
      tester,
      RoundScreen(
        services: services,
        plan: planOf('what_comes_next'),
        clockMs: () => now,
        skipCountdown: true,
      ),
    );
    await playToEnd(tester, services, (v) => now = v);
    expect(find.textContaining('update when'), findsOneWidget);
    expect(services.sync.waiting, 1);
    services.sync.stop();
  });

  testWidgets('input is locked for the wrong-answer time', (tester) async {
    final (services, _) = await setUpServices(happy);
    var now = 0;
    final plan = planOf('what_comes_next');
    final item = generate(plan.type, seed, 0, 2, rules);
    final wrong = ((item['answer'] as int) + 1) % (item['options'] as List).length;
    await pumpApp(
      tester,
      RoundScreen(
        services: services,
        plan: plan,
        clockMs: () => now,
        skipCountdown: true,
      ),
    );
    now = 500;
    await tester.tap(find.byType(InkWell).at(wrong));
    await tester.pump();
    final progressBefore = find.byType(WhatComesNextHolder).evaluate().first.widget;
    await tester.tap(find.byType(InkWell).first, warnIfMissed: false);
    await tester.pump();
    expect(find.byType(WhatComesNextHolder).evaluate().first.widget, same(progressBefore));
    await tester.pump(const Duration(milliseconds: 1600));
  });

  testWidgets('the first round shows a wordless hint and then remembers it', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final (services, _) = await setUpServices(happy);
    var now = 0;
    final plan = planOf('what_comes_next');
    final item = generate(plan.type, seed, 0, 2, rules);
    await pumpApp(
      tester,
      RoundScreen(
        services: services,
        plan: plan,
        clockMs: () => now,
        skipCountdown: true,
      ),
    );
    await tester.pump();
    expect(services.rounds.shouldShowHint('what_comes_next'), isTrue);
    now = 500;
    await tester.tap(find.byType(InkWell).at(item['answer'] as int));
    await tester.pump();
    expect(services.rounds.shouldShowHint('what_comes_next'), isFalse);
  });

  group('offline', () {
    Json cachedSeed() => {
      'seed': seed,
      'puzzle_type': 'number_balance',
      'start_level': 3,
      'generator': 1,
      'rules_version': 1,
      'expires_at': '2099-01-01T00:00:00Z',
    };

    test('plays a cached seed when the server cannot be reached', () async {
      final (services, _) = await setUpServices((path, body) {
        if (path == '/v1/rounds/offline-seeds') {
          return jsonResponse({
            'seeds': [cachedSeed()],
            'rules': {'1': rules},
          });
        }
        return errorResponse('not_found', 404);
      });
      await services.rounds.syncInBackground();

      final (offline, _) = await setUpServices((_, _) => throw http.ClientException('down'));
      final plan = await offline.rounds.startRound();
      expect(plan.offline, isTrue);
      expect(plan.type, 'number_balance');
      // A used seed is gone, so it cannot be played twice.
      expect(offline.rounds.startRound(), throwsA(isA<NoRoundAvailable>()));
    });

    test('says so when there is nothing cached', () async {
      final (offline, _) = await setUpServices((_, _) => throw http.ClientException('down'));
      expect(
        offline.rounds.startRound(),
        throwsA(isA<NoRoundAvailable>().having((e) => e.reason, 'reason', 'no_rounds_cached')),
      );
    });

    test('does not offer a type that was switched off', () async {
      final (services, _) = await setUpServices((path, body) {
        if (path == '/v1/config') {
          return jsonResponse({
            'version': 1,
            'config': {
              'puzzle_types': {'number_balance': false},
            },
          });
        }
        if (path == '/v1/rounds/offline-seeds') {
          return jsonResponse({
            'seeds': [cachedSeed()],
            'rules': {'1': rules},
          });
        }
        return errorResponse('not_found', 404);
      });
      await services.config.load();
      await services.rounds.syncInBackground();
      expect(services.rounds.startRound(), throwsA(isA<NoRoundAvailable>()));
    });

    test('saved rounds upload in play order and are then removed', () async {
      final server = FakeServer((path, body) {
        if (path == '/v1/rounds/submit') {
          final rounds = (body['rounds'] as List).cast<Json>();
          return jsonResponse({
            'results': [
              for (final round in rounds) {...serverResult(), 'seed': round['seed']},
            ],
          });
        }
        return errorResponse('not_found', 404);
      });
      final store = InMemoryRoundStore();
      await store.save({'seed': 'b', 'device_ended_ms': 200, 'moves': <Object>[]});
      await store.save({'seed': 'a', 'device_ended_ms': 100, 'moves': <Object>[]});
      final prefs = await SharedPreferences.getInstance();
      final (base, _) = await buildServices(server);
      final repository = RoundRepository(
        auth: base.auth,
        config: base.config,
        prefs: prefs,
        store: store,
      );
      await repository.syncInBackground();
      final sent = (server.bodies['/v1/rounds/submit']!['rounds'] as List).cast<Json>();
      expect(sent.map((r) => r['seed']), ['a', 'b']);
      expect(await store.pending(), isEmpty);
    });
  });

  group('FileRoundStore', () {
    late Directory directory;

    setUp(() => directory = Directory.systemTemp.createTempSync('rounds'));
    tearDown(() => directory.deleteSync(recursive: true));

    Json round(String id, int ended) => {'seed': id, 'device_ended_ms': ended, 'moves': <Object>[]};

    test('keeps rounds across a restart, in play order', () async {
      await FileRoundStore(() async => directory).save(round('b', 200));
      await FileRoundStore(() async => directory).save(round('a', 100));
      final fresh = FileRoundStore(() async => directory);
      expect((await fresh.pending()).map((r) => r['seed']), ['a', 'b']);
    });

    test('ignores a half-written file from a killed app', () async {
      final store = FileRoundStore(() async => directory);
      await store.save(round('a', 100));
      File('${directory.path}/b.tmp').writeAsStringSync('{"seed": "b", "dev');
      expect((await store.pending()).map((r) => r['seed']), ['a']);
    });

    test('delete removes a round', () async {
      final store = FileRoundStore(() async => directory);
      await store.save(round('a', 100));
      await store.delete('a');
      expect(await store.pending(), isEmpty);
    });
  });

  group('colours', () {
    test('every colour is readable on its background', () {
      for (final color in PuzzlePalette.onNavy) {
        expect(contrastRatio(color, AppColors.playNavy), greaterThanOrEqualTo(4.5));
      }
      for (final color in PuzzlePalette.onWhite) {
        expect(contrastRatio(color, Colors.white), greaterThanOrEqualTo(4.5));
      }
    });
  });
}
