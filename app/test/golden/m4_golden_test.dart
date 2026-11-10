import 'dart:convert';
import 'dart:io';

import 'package:app/core/app_services.dart';
import 'package:app/core/theme/app_theme.dart';
import 'package:app/features/boosts/boost_offer_sheet.dart';
import 'package:app/features/home/home_screen.dart';
import 'package:app/features/rounds/engine/generators.dart';
import 'package:app/features/rounds/result_screen.dart';
import 'package:app/features/rounds/round_repository.dart';
import 'package:app/features/rounds/round_screen.dart';
import 'package:app/features/rounds/views/puzzle_views.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../support/test_app.dart';
import 'm7a_golden_test.dart' show expectGolden, home, loadFont, pumpScreen;

final rules = jsonDecode(File('assets/puzzle_rules/v1.json').readAsStringSync()) as Json;
const seed = 'a1b2c3d4e5f60718';

Future<AppServices> servicesWith(
  WidgetTester tester, {
  int plus = 0,
  int hints = 0,
  bool streakOffer = false,
}) async {
  final server = FakeServer((path, body) {
    return switch (path) {
      // A missed day shows as 0 on Home, as the server sends it.
      '/v1/home' => jsonResponse(streakOffer ? (home()..['streak'] = {'current': 0, 'longest': 23}) : home()),
      '/v1/settings' => jsonResponse({'large_text': false, 'calm_mode': false, 'sound': true, 'haptics': true}),
      '/v1/boosts' => jsonResponse({
        'boosts': {'plus_seconds': plus, 'hint': hints, 'streak_save': 0},
        'videos_left': 9,
        'streak_save_offer': streakOffer,
        'streak_to_save': 7,
      }),
      '/v1/daily/today' => jsonResponse({
        'date': '2031-05-14',
        'number': 142,
        'status': 'available',
        'seconds_to_reset': 22360,
        'streak': {'current': 0, 'longest': 23},
        'result': null,
        'rank': null,
      }),
      '/v1/challenges/today' => jsonResponse({'challenges': <Object>[]}),
      '/v1/rounds/$seed/continue-offer' => jsonResponse({'source': 'admob', 'token': 't', 'user_id': 'u', 'lives': 2}),
      _ => errorResponse('not_found', 404),
    };
  });
  final services = (await tester.runAsync(() => buildServices(server)))!.$1;
  await tester.runAsync(services.home.load);
  await tester.runAsync(services.boosts.load);
  return services;
}

RoundPlan livesPlan({bool offline = false, int hints = 0}) => RoundPlan(
  seed: seed,
  type: 'what_comes_next',
  startLevel: 5,
  rules: rules,
  offline: offline,
  lives: 3,
  continueLives: 2,
  maxContinues: offline ? 0 : 1,
  hints: hints,
);

Future<void> answerWrong(WidgetTester tester) async {
  final item = (find.byType(WhatComesNextView).evaluate().single.widget as WhatComesNextView).item;
  final wrong = ((item['answer'] as int) + 1) % (item['options'] as List).length;
  await tester.tap(find.descendant(of: find.byType(WhatComesNextView), matching: find.byType(InkWell)).at(wrong));
  await tester.pump();
}

void main() {
  setUpAll(() async {
    await loadFont('Fredoka');
    await loadFont('Inter');
  });
  setUp(() => SharedPreferences.setMockInitialValues({'hint_seen_what_comes_next': true}));

  for (final (suffix, scale) in const [('', 1.0), ('_large', 1.25)]) {
    testWidgets('Round with lives and a hint$suffix', (tester) async {
      final services = await servicesWith(tester);
      var now = 0;
      await pumpScreen(
        tester,
        RoundScreen(services: services, plan: livesPlan(hints: 1), clockMs: () => now, skipCountdown: true),
        scale,
      );
      now = 4000;
      await answerWrong(tester);
      now = 6000;
      await tester.pump(const Duration(milliseconds: 1500));
      now = 18000;
      await tester.pump(const Duration(milliseconds: 200));
      await expectGolden('m4_round_lives$suffix');
    });

    for (final (name, offline) in const [('m4_game_over', false), ('m4_game_over_offline', true)]) {
      testWidgets('$name$suffix', (tester) async {
        final services = await servicesWith(tester);
        var now = 0;
        await pumpScreen(
          tester,
          RoundScreen(services: services, plan: livesPlan(offline: offline), clockMs: () => now, skipCountdown: true),
          scale,
        );
        for (var i = 0; i < 3; i += 1) {
          now += 2000;
          await answerWrong(tester);
          if (i < 2) await tester.pump(const Duration(milliseconds: 1500));
        }
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
        await tester.pump();
        await expectGolden('$name$suffix');
      });
    }

    for (final (name, state) in const [('m4_boost_sheet', null), ('m4_boost_sheet_no_video', 'noVideo')]) {
      testWidgets('$name$suffix', (tester) async {
        final services = await servicesWith(tester);
        await pumpScreen(
          tester,
          Scaffold(
            backgroundColor: const Color(0x8014162B),
            body: Align(
              alignment: Alignment.bottomCenter,
              child: Material(
                color: AppColors.surfaceCard,
                shape: const RoundedRectangleBorder(
                  borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.hero)),
                ),
                child: BoostOfferSheet(services: services, reward: 'plus_seconds', initialState: state),
              ),
            ),
          ),
          scale,
        );
        await expectGolden('$name$suffix');
      });
    }

    testWidgets('Result with the boost card$suffix', (tester) async {
      final services = await servicesWith(tester);
      await pumpScreen(
        tester,
        ResultScreen(
          services: services,
          outcome: const RoundOutcome(
            kind: RoundOutcomeKind.verified,
            score: 2140,
            correct: 17,
            attempted: 18,
            accuracyBp: 9444,
            bestCombo: 6,
            stars: 3,
            xp: 45,
            newBest: true,
            weeklyRank: 412,
          ),
        ),
        scale,
        height: scale == 1 ? 844 : 960,
      );
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
      await expectGolden('m4_result_boost$suffix');
    });

    testWidgets('Picker with boosts$suffix', (tester) async {
      final services = await servicesWith(tester, plus: 1);
      services.boosts.toggle('plus_seconds');
      await pumpScreen(tester, HomeScreen(services: services, initialTab: AppTab.play), scale);
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
      await expectGolden('m4_picker_boosts$suffix');
      services.sync.stop();
    });

    testWidgets('Home with a streak to save$suffix', (tester) async {
      final services = await servicesWith(tester, streakOffer: true);
      await pumpScreen(tester, HomeScreen(services: services), scale, height: 1000);
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pump();
      await expectGolden('m4_home_streak_save$suffix');
      services.sync.stop();
    });
  }
}
