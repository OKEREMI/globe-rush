import 'dart:io';

import 'package:app/core/audio/game_sounds.dart';
import 'package:app/core/platform/game_audio.dart';
import 'package:app/core/settings/app_settings.dart';
import 'package:app/features/home/home_store.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/test_app.dart';

Map<String, dynamic> homeJson() => {
  'display_name': 'Ada Test',
  'phone_last4': '4567',
  'is_adult': true,
  'status': 'active',
  'wallet_frozen': false,
  'local_hour': 8,
  'level': 3,
  'into_level': 10,
  'for_next': 100,
  'streak': {'current': 2, 'longest': 9},
  'rounds_played': 4,
  'wallet': {'available': 0, 'pending': 0},
  'rank_today': null,
  'per_type': <Object>[],
};

Future<(GameSounds, SilentAudio, AppSettings, HomeStore, FakeServer)> setUpSounds({
  Map<String, Object> prefs = const {},
  Map<String, dynamic> Function()? home,
}) async {
  SharedPreferences.setMockInitialValues(prefs);
  final makeHome = home ?? homeJson;
  final server = FakeServer((path, body) {
    if (path == '/v1/home') return jsonResponse(makeHome());
    return jsonResponse(<String, dynamic>{});
  });
  final (services, _) = await buildServices(server);
  final audio = SilentAudio();
  final sounds = GameSounds(audio, services.settings, services.home);
  return (sounds, audio, services.settings, services.home, server);
}

void main() {
  test('effects play at 80% and calm mode halves them', () async {
    final (sounds, audio, settings, _, _) = await setUpSounds();
    sounds.tap();
    await settings.setCalmMode(true);
    sounds.effect(SoundEffect.correct);
    expect(audio.calls, ['effect tap 0.8', 'effect correct 0.4']);
  });

  test('the Sound effects switch silences effects but not music', () async {
    final (sounds, audio, settings, _, _) = await setUpSounds();
    await settings.setSound(false);
    sounds.tap();
    sounds.wantMusic(MusicTrack.home);
    expect(audio.calls, ['music home 0.25']);
  });

  test('music follows the innermost screen and returns after it closes', () async {
    final (sounds, audio, _, _, _) = await setUpSounds();
    sounds.wantMusic(MusicTrack.home);
    sounds.wantMusic(MusicTrack.round);
    sounds.releaseMusic(MusicTrack.round);
    expect(audio.calls, ['music home 0.25', 'music round 0.25', 'music home 0.25']);
  });

  test('the Music switch pauses and resumes; calm mode lowers the volume', () async {
    final (sounds, audio, settings, _, _) = await setUpSounds();
    sounds.wantMusic(MusicTrack.home);
    await settings.setMusic(false);
    await settings.setMusic(true);
    await settings.setCalmMode(true);
    expect(audio.calls, ['music home 0.25', 'pause', 'resume', 'volume 0.125']);
  });

  test('music is off from the start when the switch is off', () async {
    final (sounds, audio, _, _, _) = await setUpSounds(prefs: {'setting_music': false});
    sounds.wantMusic(MusicTrack.home);
    expect(audio.calls, isEmpty);
  });

  test('leaving the foreground pauses everything; returning resumes music', () async {
    final (sounds, audio, _, _, _) = await setUpSounds();
    sounds.wantMusic(MusicTrack.round);
    sounds.setForeground(false);
    sounds.tap();
    sounds.setForeground(true);
    expect(audio.calls, ['music round 0.25', 'pause', 'resume']);
  });

  test('no music on screens that do not ask for it (e.g. Welcome)', () async {
    final (sounds, audio, _, _, _) = await setUpSounds();
    sounds.wantMusic(MusicTrack.home);
    sounds.releaseMusic(MusicTrack.home);
    expect(audio.calls, ['music home 0.25', 'pause']);
  });

  test('a higher level or longer streak plays the level-up sound once', () async {
    var level = 3;
    var streak = 2;
    final (_, audio, _, home, _) = await setUpSounds(
      home: () => homeJson()
        ..['level'] = level
        ..['streak'] = {'current': streak, 'longest': 9},
    );
    await home.load();
    await home.load();
    level = 4;
    await home.load();
    streak = 3;
    await home.load();
    await home.load();
    expect(audio.calls, ['effect levelUp 0.8', 'effect levelUp 0.8']);
  });

  test('withTap plays the tap and then runs the action', () async {
    final (_, audio, _, _, _) = await setUpSounds();
    var ran = false;
    withTap(() => ran = true)!();
    expect(ran, isTrue);
    expect(audio.calls, ['effect tap 0.8']);
    expect(withTap(null), isNull);
  });

  testWidgets('SoundLifecycle pauses on hide and resumes on show', (tester) async {
    final (sounds, audio, _, _, _) = (await tester.runAsync(setUpSounds))!;
    sounds.wantMusic(MusicTrack.home);
    await tester.pumpWidget(SoundLifecycle(sounds: sounds, child: const SizedBox()));
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    expect(audio.calls, ['music home 0.25', 'pause', 'resume']);
  });

  test('every sound file exists and the total stays under 1 MB', () {
    const files = [
      'tap.wav',
      'correct.wav',
      'wrong.wav',
      'round_end.wav',
      'level_up.wav',
      'music_home.ogg',
      'music_round.ogg',
    ];
    var total = 0;
    for (final name in files) {
      final file = File('assets/sounds/$name');
      expect(file.existsSync(), isTrue, reason: name);
      total += file.lengthSync();
    }
    expect(total, lessThan(1024 * 1024));
  });
}
