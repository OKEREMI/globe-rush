import 'dart:convert';
import 'dart:io';

import 'package:app/core/ads/ads_controller.dart';
import 'package:app/core/analytics/analytics.dart';
import 'package:app/core/app_services.dart';
import 'package:app/core/audio/game_sounds.dart';
import 'package:app/core/config/config_repository.dart';
import 'package:app/core/network/api_client.dart';
import 'package:app/core/platform/ad_provider.dart';
import 'package:app/core/platform/game_audio.dart';
import 'package:app/core/platform/network_type.dart';
import 'package:app/core/settings/app_settings.dart';
import 'package:app/core/theme/app_theme.dart';
import 'package:app/features/auth/auth_controller.dart';
import 'package:app/features/boosts/boost_offer_sheet.dart';
import 'package:app/features/rounds/engine/generators.dart';
import 'package:app/core/theme/app_icons.dart';
import 'package:app/features/rounds/result_screen.dart';
import 'package:app/features/rounds/round_repository.dart';
import 'package:app/features/rounds/round_screen.dart';
import 'package:app/features/rounds/views/puzzle_views.dart';
import 'package:app/core/platform/token_store.dart';
import 'package:app/l10n/generated/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'support/test_app.dart';

const seed = 'a1b2c3d4e5f60718';
final rules = jsonDecode(File('assets/puzzle_rules/v1.json').readAsStringSync()) as Json;

/// Records what the app asked the ad network to do.
class FakeAds implements AdProvider {
  FakeAds({this.result = AdResult.completed});

  AdResult result;
  final calls = <String>[];
  AdAudience? audience;

  @override
  Future<void> configure(AdAudience audience) async => this.audience = audience;

  @override
  bool get rewardedReady => true;

  @override
  Future<void> loadRewarded() async => calls.add('load rewarded');

  @override
  Future<AdResult> showRewarded({
    required String userId,
    required String customData,
    required void Function() onOpened,
    required void Function() onClosed,
  }) async {
    calls.add('show rewarded $customData');
    if (result != AdResult.noFill) {
      onOpened();
      calls.add('playing');
      onClosed();
    }
    return result;
  }

  @override
  Future<void> loadInterstitial() async => calls.add('load interstitial');

  @override
  Future<bool> showInterstitial({required void Function() onOpened, required void Function() onClosed}) async {
    calls.add('show interstitial');
    onOpened();
    onClosed();
    return true;
  }
}

class Wifi implements NetworkType {
  Wifi(this.on);
  final bool on;
  @override
  Future<bool> onWifi() async => on;
}

Json startedRound({int? lives = 3, int hints = 0, bool offline = false}) => {
  'seed': seed,
  'puzzle_type': 'what_comes_next',
  'start_level': 2,
  'generator': 1,
  'rules_version': 1,
  'expires_at': '2099-01-01T00:00:00Z',
  'lives': lives,
  'continue_lives': 2,
  'max_continues': 1,
  'round_ms': 60000,
  'hints': hints,
  'boosts': hints > 0 ? ['hint'] : <String>[],
};

RoundPlan plan({int? lives = 3, int hints = 0, bool offline = false, bool practice = false}) => RoundPlan(
  seed: seed,
  type: 'what_comes_next',
  startLevel: 2,
  rules: rules,
  offline: offline,
  practice: practice,
  lives: lives,
  continueLives: 2,
  maxContinues: offline ? 0 : 1,
  hints: hints,
);

Json submitResult() => {
  'results': [
    {
      'seed': seed,
      'status': 'verified',
      'score': 100,
      'correct': 1,
      'attempted': 4,
      'accuracy_bp': 2500,
      'best_combo': 1,
      'stars': 1,
      'xp': 12,
      'new_best': false,
    },
  ],
};

/// A server that verifies every video and records every request.
http.Response serverFor(String path, Map<String, dynamic> body) {
  return switch (path) {
    '/v1/rounds/$seed/continue-offer' => jsonResponse({'source': 'admob', 'token': 'tok-1', 'user_id': 'u1', 'lives': 2}),
    '/v1/rounds/$seed/continue' => jsonResponse({'lives_added': 2}),
    '/v1/ads/reward-token' => jsonResponse({'token': 'tok-2', 'user_id': 'u1', 'expires_at': '2099-01-01T00:00:00Z'}),
    '/v1/ads/reward-token/tok-1' || '/v1/ads/reward-token/tok-2' => jsonResponse({'status': 'verified', 'reward': 'x'}),
    '/v1/rounds/submit' => jsonResponse(submitResult()),
    _ => errorResponse('not_found', 404),
  };
}

Future<void> pumpScreen(WidgetTester tester, Widget screen) async {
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

Json visibleItem(WidgetTester tester) =>
    (find.byType(WhatComesNextView).evaluate().single.widget as WhatComesNextView).item;

Future<void> answer(WidgetTester tester, {required bool right}) async {
  final item = visibleItem(tester);
  final correct = item['answer'] as int;
  final choice = right ? correct : (correct + 1) % (item['options'] as List).length;
  await tester.tap(find.descendant(of: find.byType(WhatComesNextView), matching: find.byType(InkWell)).at(choice));
  await tester.pump();
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({'hint_seen_what_comes_next': true});
  });

  group('ads controller', () {
    Future<(AdsController, FakeAds, SilentAudio, GameSounds)> controller({
      bool wifi = false,
      Map<String, Object?> config = const {},
    }) async {
      final prefs = await SharedPreferences.getInstance();
      final server = FakeServer(serverFor);
      final api = ApiClient(server.client, baseUrl: 'http://test');
      final auth = AuthController(api, InMemoryTokenStore());
      final configRepo = ConfigRepository(api, prefs);
      final values = {
        'preload_ads_on_wifi_only': true,
        'interstitial_cap': 6,
        'calm_mode_interstitial_cap': 2,
        'interstitial_every_n_rounds': 3,
        'interstitial_first_rounds_free': 3,
        ...config,
      };
      configRepo.current = RemoteConfig(9, values);
      final audio = SilentAudio();
      final sounds = GameSounds(audio, AppSettings(auth, prefs));
      final ads = FakeAds();
      return (
        AdsController(
          auth: auth,
          provider: ads,
          network: Wifi(wifi),
          sounds: sounds,
          config: configRepo,
          prefs: prefs,
          analytics: Analytics(auth, prefs),
          pollEvery: Duration.zero,
          pollFor: Duration.zero,
        ),
        ads,
        audio,
        sounds,
      );
    }

    test('preloads only on Wi-Fi', () async {
      final (offWifi, offAds, _, _) = await controller();
      await offWifi.preloadIfWifi();
      expect(offAds.calls, isEmpty);
      final (onWifi, onAds, _, _) = await controller(wifi: true);
      await onWifi.preloadIfWifi();
      expect(onAds.calls, ['load rewarded', 'load interstitial']);
    });

    test('non-adults get non-personalised ads', () async {
      final (ads, fake, _, _) = await controller();
      await ads.setAudience(adult: false);
      expect(fake.audience?.adult, isFalse);
      await ads.setAudience(adult: true);
      expect(fake.audience?.adult, isTrue);
    });

    test('all game sound stops while a video plays, then comes back', () async {
      final (ads, _, audio, sounds) = await controller();
      sounds.wantMusic(MusicTrack.home);
      await ads.watch(const VideoOffer(token: 'tok-2', userId: 'u1'), reward: 'hint');
      expect(audio.calls, ['music home 0.2', 'pause', 'resume']);
    });

    test('only the server decides: verified is ready, closed early grants nothing', () async {
      final (ads, fake, _, _) = await controller();
      expect(await ads.watch(const VideoOffer(token: 'tok-2', userId: 'u1'), reward: 'hint'), VideoOutcome.ready);
      fake.result = AdResult.closedEarly;
      expect(await ads.watch(const VideoOffer(token: 'tok-2', userId: 'u1'), reward: 'hint'), VideoOutcome.notGranted);
      fake.result = AdResult.noFill;
      expect(await ads.watch(const VideoOffer(token: 'tok-2', userId: 'u1'), reward: 'hint'), VideoOutcome.noVideo);
    });

    test('interstitials: never in the first 3 rounds, at most 1 every 3 rounds and 6 a day', () async {
      final (ads, fake, _, _) = await controller();
      Future<void> round(int played) async {
        await ads.countRound();
        await ads.maybeShowInterstitial(roundsPlayed: played, calm: false);
      }

      await round(0);
      await round(1);
      await round(2);
      expect(fake.calls.where((c) => c == 'show interstitial'), isEmpty);
      await round(3);
      expect(fake.calls.where((c) => c == 'show interstitial').length, 1);
      await round(4);
      await round(5);
      expect(fake.calls.where((c) => c == 'show interstitial').length, 1);
      for (var played = 6; played < 40; played += 1) {
        await round(played);
      }
      expect(fake.calls.where((c) => c == 'show interstitial').length, 6);
    });

    test('calm mode has its own lower cap', () async {
      final (ads, fake, _, _) = await controller();
      for (var played = 3; played < 30; played += 1) {
        await ads.countRound();
        await ads.maybeShowInterstitial(roundsPlayed: played, calm: true);
      }
      expect(fake.calls.where((c) => c == 'show interstitial').length, 2);
    });

    test('never right after a rewarded video', () async {
      final (ads, fake, _, _) = await controller();
      for (var i = 0; i < 3; i += 1) {
        await ads.countRound();
      }
      await ads.watch(const VideoOffer(token: 'tok-2', userId: 'u1'), reward: 'hint');
      await ads.maybeShowInterstitial(roundsPlayed: 10, calm: false);
      expect(fake.calls.where((c) => c == 'show interstitial'), isEmpty);
      await ads.maybeShowInterstitial(roundsPlayed: 10, calm: false);
      expect(fake.calls.where((c) => c == 'show interstitial').length, 1);
    });
  });

  group('boost offer sheet', () {
    Future<(AppServices, FakeServer, FakeAds)> services() async {
      final server = FakeServer(serverFor);
      final ads = FakeAds();
      final (built, _) = (await buildServices(server, ads: ads));
      return (built, server, ads);
    }

    Future<bool?> openSheet(WidgetTester tester, AppServices services) async {
      bool? result;
      await pumpScreen(
        tester,
        Builder(
          builder: (context) => TextButton(
            onPressed: () async => result = await showBoostOffer(context, services, reward: 'plus_seconds'),
            child: const Text('open'),
          ),
        ),
      );
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      return result;
    }

    testWidgets('says what you get, and No thanks does nothing', (tester) async {
      final (app, server, ads) = (await tester.runAsync(services))!;
      await openSheet(tester, app);
      expect(find.text('+10 seconds'), findsOneWidget);
      expect(find.textContaining('XP only'), findsOneWidget);
      await tester.tap(find.byKey(const Key('no-thanks')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('boost-sheet')), findsNothing);
      expect(server.requests, isNot(contains('/v1/ads/reward-token')));
      // Opening the sheet only loads a video so it's ready; nothing is shown.
      expect(ads.calls, ['load rewarded']);
    });

    testWidgets('watching asks the server for a token and waits for its verdict', (tester) async {
      final (app, server, ads) = (await tester.runAsync(services))!;
      await openSheet(tester, app);
      await tester.tap(find.byKey(const Key('watch-video')));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pumpAndSettle();
      expect(server.requests, containsAllInOrder(['/v1/ads/reward-token', '/v1/ads/reward-token/tok-2']));
      expect(ads.calls, contains('show rewarded tok-2'));
      expect(find.byKey(const Key('boost-sheet')), findsNothing);
    });
  });

  group('lives and Game Over', () {
    Future<(AppServices, FakeServer, FakeAds)> services() async {
      final server = FakeServer(serverFor);
      final ads = FakeAds();
      final (built, _) = await buildServices(server, ads: ads);
      return (built, server, ads);
    }

    /// Answers three items wrong. Returns the item lost on.
    Future<Json> loseThree(WidgetTester tester, void Function(int) advance) async {
      late Json last;
      for (var i = 0; i < 3; i += 1) {
        advance(1000);
        last = visibleItem(tester);
        await answer(tester, right: false);
        if (i < 2) {
          advance(1500);
          await tester.pump(const Duration(milliseconds: 1500));
        }
      }
      return last;
    }

    testWidgets('the third wrong answer stops the clock and hides the puzzle; a continue resumes on a fresh item', (
      tester,
    ) async {
      final (app, server, _) = (await tester.runAsync(services))!;
      var now = 0;
      await pumpScreen(tester, RoundScreen(services: app, plan: plan(), clockMs: () => now, skipCountdown: true));
      expect(find.byKey(const Key('lives')), findsOneWidget);
      final lostOn = await loseThree(tester, (ms) => now += ms);

      // Game Over: nothing of the puzzle is on screen, and the clock is stopped.
      expect(find.byKey(const Key('game-over')), findsOneWidget);
      expect(find.byType(WhatComesNextView), findsNothing);
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      expect(server.requests, contains('/v1/rounds/$seed/continue-offer'));
      now += 30000; // 30 s deciding and watching: not counted
      await tester.pump(const Duration(milliseconds: 200));
      expect(find.byType(ResultScreen), findsNothing);

      await tester.tap(find.byKey(const Key('watch-for-lives')));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pump();
      expect(server.requests, contains('/v1/rounds/$seed/continue'));

      // Still no item during the wrong-answer pause after resuming.
      expect(find.byKey(const Key('resuming')), findsOneWidget);
      expect(find.byType(WhatComesNextView), findsNothing);
      now += 1500;
      await tester.pump(const Duration(milliseconds: 1500));
      expect(find.byType(WhatComesNextView), findsOneWidget);

      // A fresh item (the 4th), never the one answered wrong.
      expect(jsonEncode(visibleItem(tester)), isNot(jsonEncode(lostOn)));

      // 2 lives now: two filled hearts.
      final hearts = find.descendant(of: find.byKey(const Key('lives')), matching: find.byType(FilledIcon));
      expect(hearts, findsNWidgets(2));

      // The round clock skipped the pause: 45 s of real time later it is still running.
      now = 75000;
      await tester.pump(const Duration(milliseconds: 200));
      expect(find.byType(ResultScreen), findsNothing);
      now = 100000;
      await tester.pump(const Duration(milliseconds: 200));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pumpAndSettle();
      final round = (server.bodies['/v1/rounds/submit']!['rounds'] as List).single as Map<String, dynamic>;
      // Real time 100 s minus the 30 s Game Over pause: the pause never counts.
      expect(round['monotonic_ms'], 100000 - 30000);
    });

    testWidgets('offline, Game Over offers no video: the round just ends', (tester) async {
      final (app, server, ads) = (await tester.runAsync(services))!;
      var now = 0;
      await pumpScreen(
        tester,
        RoundScreen(services: app, plan: plan(offline: true), clockMs: () => now, skipCountdown: true),
      );
      await loseThree(tester, (ms) => now += ms);
      expect(find.byKey(const Key('game-over')), findsOneWidget);
      expect(find.byKey(const Key('watch-for-lives')), findsNothing);
      expect(find.text('See result'), findsOneWidget);
      expect(server.requests, isNot(contains('/v1/rounds/$seed/continue-offer')));
      expect(ads.calls, isEmpty);
    });

    testWidgets('No thanks ends the round', (tester) async {
      final (app, server, _) = (await tester.runAsync(services))!;
      var now = 0;
      await pumpScreen(tester, RoundScreen(services: app, plan: plan(), clockMs: () => now, skipCountdown: true));
      await loseThree(tester, (ms) => now += ms);
      await tester.tap(find.byKey(const Key('game-over-end')));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pumpAndSettle();
      expect(find.byType(ResultScreen), findsOneWidget);
      expect(server.requests, isNot(contains('/v1/rounds/$seed/continue')));
    });

    testWidgets('Practice has no lives', (tester) async {
      final (app, _, _) = (await tester.runAsync(services))!;
      var now = 0;
      await pumpScreen(
        tester,
        RoundScreen(services: app, plan: plan(practice: true), clockMs: () => now, skipCountdown: true),
      );
      expect(find.byKey(const Key('lives')), findsNothing);
      await loseThree(tester, (ms) => now += ms);
      expect(find.byKey(const Key('game-over')), findsNothing);
    });

    testWidgets('a hint lights the answer once and is marked on the move', (tester) async {
      final (app, server, _) = (await tester.runAsync(services))!;
      var now = 0;
      await pumpScreen(
        tester,
        RoundScreen(services: app, plan: plan(hints: 1), clockMs: () => now, skipCountdown: true),
      );
      await tester.tap(find.byKey(const Key('use-hint')));
      await tester.pump();
      now += 1000;
      await answer(tester, right: true);
      expect(find.byKey(const Key('use-hint')), findsNothing);
      now = 61000;
      await tester.pump(const Duration(milliseconds: 200));
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pumpAndSettle();
      final round = (server.bodies['/v1/rounds/submit']!['rounds'] as List).single as Map<String, dynamic>;
      expect((round['moves'] as List).first['hinted'], isTrue);
    });
  });

  test('round plans carry lives, boosts and length from the server', () async {
    final repoServer = FakeServer((path, body) => jsonResponse(startedRound(hints: 1)));
    final (app, _) = await buildServices(repoServer);
    await app.config.saveRules(1, rules);
    final started = await app.rounds.startRound(boosts: ['hint']);
    expect(started.lives, 3);
    expect(started.maxContinues, 1);
    expect(started.hints, 1);
    expect(started.boosts, ['hint']);
    expect(repoServer.bodies['/v1/rounds/start']!['use_boosts'], ['hint']);
  });

}
