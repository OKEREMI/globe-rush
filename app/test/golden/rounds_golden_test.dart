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
import 'package:app/features/rounds/views/puzzle_shapes.dart';
import 'package:app/features/rounds/views/puzzle_views.dart';
import 'package:app/l10n/generated/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import '../support/test_app.dart';

final rules = jsonDecode(File('assets/puzzle_rules/v1.json').readAsStringSync()) as Json;

Future<void> loadFont(String family) async {
  final bytes = File('assets/fonts/$family.ttf').readAsBytesSync();
  final loader = FontLoader(family)..addFont(Future.value(ByteData.sublistView(bytes)));
  await loader.load();
}

Future<AppServices> services() async {
  final server = FakeServer((path, body) => jsonResponse(configBody));
  return (await buildServices(server)).$1;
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
}

Future<void> expectGolden(String name) async {
  await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/$name.png'));
  debugDisableShadows = true;
}

/// A seed whose fourth item is an arrow pattern, like Round.png.
String arrowSeed() {
  for (var n = 1; n < 100000; n += 1) {
    final seed = n.toRadixString(16).padLeft(16, '0');
    final item = generate('what_comes_next', seed, 3, 6, rules);
    final first = (item['tiles'] as List).first as Json;
    if (first['shape'] == arrowShape) return seed;
  }
  throw StateError('no arrow seed');
}

RoundOutcome outcome(RoundOutcomeKind kind, {bool newBest = true, int stars = 3, int xp = 45}) {
  return RoundOutcome(
    kind: kind,
    score: kind == RoundOutcomeKind.rejected ? 0 : 2140,
    correct: 17,
    attempted: 18,
    accuracyBp: 9444,
    bestCombo: 6,
    stars: stars,
    xp: xp,
    newBest: newBest,
  );
}

Widget colourSwatches() {
  const shapes = [0, 1, 2, 3, 4, 5];
  Widget row(List<Color> colors, Color background) {
    return Container(
      color: background,
      padding: const EdgeInsets.all(12),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceAround,
        children: [
          for (var i = 0; i < 6; i += 1)
            TileGlyph(
              tile: {'shape': shapes[i], 'rotation': 0, 'size': 1, 'count': 1},
              color: colors[i],
              box: 44,
            ),
        ],
      ),
    );
  }

  const grey = ColorFilter.matrix([
    0.2126, 0.7152, 0.0722, 0, 0,
    0.2126, 0.7152, 0.0722, 0, 0,
    0.2126, 0.7152, 0.0722, 0, 0,
    0, 0, 0, 1, 0,
  ]);
  return Scaffold(
    backgroundColor: AppColors.surface,
    body: SafeArea(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          row(PuzzlePalette.onNavy, AppColors.playNavy),
          const SizedBox(height: 8),
          row(PuzzlePalette.onWhite, Colors.white),
          const SizedBox(height: 32),
          ColorFiltered(colorFilter: grey, child: row(PuzzlePalette.onNavy, AppColors.playNavy)),
          const SizedBox(height: 8),
          ColorFiltered(colorFilter: grey, child: row(PuzzlePalette.onWhite, Colors.white)),
        ],
      ),
    ),
  );
}

RoundPlan plan(String type, String seed, int level) {
  return RoundPlan(seed: seed, type: type, startLevel: level, rules: rules, offline: false);
}

void main() {
  setUpAll(() async {
    await loadFont('Fredoka');
    await loadFont('Inter');
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('Six-colour proposal', (tester) async {
    await pumpScreen(tester, colourSwatches());
    await expectGolden('palette_proposal');
  });

  testWidgets('Round: What Comes Next (Round.png)', (tester) async {
    final app = await tester.runAsync(services);
    var now = 0;
    await pumpScreen(
      tester,
      RoundScreen(
        services: app!,
        plan: plan('what_comes_next', arrowSeed(), 5),
        clockMs: () => now,
        skipCountdown: true,
        allowHint: false,
      ),
    );
    Future<void> answerCorrectly(int thinkMs) async {
      final state = tester.widget<WhatComesNextHolder>(find.byType(WhatComesNextHolder));
      now += thinkMs;
      await tester.tap(find.byType(InkWell).at(state.answer));
      await tester.pump();
    }

    await answerCorrectly(6000);
    await answerCorrectly(1000);
    await answerCorrectly(1000);
    now = 18000;
    await tester.pump(const Duration(milliseconds: 200));
    await expectGolden('round_what_comes_next');
  });

  for (final (name, type, level) in const [
    ('round_number_balance_dots', 'number_balance', 1),
    ('round_number_balance', 'number_balance', 9),
    ('round_rotate_fit', 'rotate_fit', 5),
    ('round_rotate_fit_player', 'rotate_fit', 8),
  ]) {
    testWidgets('Round: $name', (tester) async {
      final app = await tester.runAsync(services);
      await pumpScreen(
        tester,
        RoundScreen(
          services: app!,
          plan: plan(type, 'a1b2c3d4e5f60718', level),
          clockMs: () => 1000,
          skipCountdown: true,
          allowHint: false,
        ),
      );
      await expectGolden(name);
    });
  }

  testWidgets('Home: rounds waiting and synced', (tester) async {
    final server = FakeServer((_, _) => throw http.ClientException('down'));
    final app = (await tester.runAsync(() => buildServices(server)))!.$1;
    await tester.runAsync(
      () => app.rounds.finishRound({'seed': 'one', 'device_ended_ms': 1, 'moves': <Object>[]}),
    );
    await pumpScreen(tester, HomeScreen(services: app));
    await tester.pump();
    await tester.pump();
    debugDisableShadows = false;
    await expectGolden('home_sync_waiting');

    server.handler = (path, body) => path == '/v1/rounds/submit'
        ? jsonResponse({
            'results': [
              {'seed': 'one', 'status': 'verified'},
            ],
          })
        : errorResponse('not_found', 404);
    await app.sync.sync();
    await tester.pump();
    debugDisableShadows = false;
    await expectGolden('home_synced');
    await tester.pump(app.sync.syncedShown);
    app.sync.stop();
  });

  testWidgets('Result (Result.png)', (tester) async {
    final app = await tester.runAsync(services);
    await pumpScreen(
      tester,
      ResultScreen(services: app!, outcome: outcome(RoundOutcomeKind.verified)),
    );
    await expectGolden('result');
  });

  testWidgets('Result: saved offline', (tester) async {
    final app = await tester.runAsync(services);
    await pumpScreen(
      tester,
      ResultScreen(
        services: app!,
        outcome: outcome(RoundOutcomeKind.pending, newBest: false, stars: 2),
      ),
    );
    await expectGolden('result_pending');
  });

  testWidgets('Result: rejected', (tester) async {
    final app = await tester.runAsync(services);
    await pumpScreen(
      tester,
      ResultScreen(
        services: app!,
        outcome: outcome(RoundOutcomeKind.rejected, newBest: false, stars: 0, xp: 0),
      ),
    );
    await expectGolden('result_rejected');
  });
}
