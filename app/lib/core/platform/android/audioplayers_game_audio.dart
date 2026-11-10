import 'dart:async';

import 'package:audioplayers/audioplayers.dart';

import '../game_audio.dart';

const _effectFiles = {
  SoundEffect.tap: 'sounds/tap.wav',
  SoundEffect.correct: 'sounds/correct.wav',
  SoundEffect.wrong: 'sounds/wrong.wav',
  SoundEffect.roundEnd: 'sounds/round_end.wav',
  SoundEffect.levelUp: 'sounds/level_up.wav',
};

const _musicFiles = {
  MusicTrack.home: 'sounds/music_home.ogg',
  MusicTrack.round: 'sounds/music_round.ogg',
};

/// Effects use the game media stream and never take audio focus, so they
/// play over music and do not stop other apps.
final _effectContext = AudioContext(
  android: const AudioContextAndroid(
    contentType: AndroidContentType.sonification,
    usageType: AndroidUsageType.game,
    audioFocus: AndroidAudioFocus.none,
  ),
);

/// Music takes audio focus: a phone call or another app pauses it, and it
/// continues when a short interruption (such as a call) ends.
final _musicContext = AudioContext(
  android: const AudioContextAndroid(
    contentType: AndroidContentType.music,
    usageType: AndroidUsageType.game,
    audioFocus: AndroidAudioFocus.gain,
  ),
);

/// Players per effect, so quick repeated taps can overlap.
const _playersPerEffect = 3;

class AudioplayersGameAudio implements GameAudio {
  /// Low-latency (SoundPool) players, each loaded once with its sound.
  final _effects = <SoundEffect, List<AudioPlayer>>{};
  final _next = <SoundEffect, int>{};
  Future<void>? _preloading;
  final _music = AudioPlayer(playerId: 'music');
  bool _musicReady = false;

  @override
  Future<void> preload() => _preloading ??= _loadEffects();

  Future<void> _loadEffects() async {
    for (final effect in SoundEffect.values) {
      final players = <AudioPlayer>[];
      for (var i = 0; i < _playersPerEffect; i += 1) {
        try {
          final player = AudioPlayer();
          await player.setPlayerMode(PlayerMode.lowLatency);
          await player.setAudioContext(_effectContext);
          await player.setReleaseMode(ReleaseMode.stop);
          await player.setSource(AssetSource(_effectFiles[effect]!));
          players.add(player);
        } on Object {
          // A sound that can't load stays silent; the game goes on.
        }
      }
      _effects[effect] = players;
    }
  }

  @override
  Future<void> playEffect(SoundEffect effect, double volume) async {
    final players = _effects[effect];
    if (players == null || players.isEmpty) {
      unawaited(preload());
      return;
    }
    final index = (_next[effect] ?? 0) % players.length;
    _next[effect] = index + 1;
    final player = players[index];
    // Calls reach the platform in order, so nothing here waits: stop clears
    // the last play, then the sound starts again from the beginning.
    unawaited(player.stop().catchError((_) {}));
    unawaited(player.setVolume(volume).catchError((_) {}));
    unawaited(player.resume().catchError((_) {}));
  }

  @override
  Future<void> playMusic(MusicTrack track, double volume) async {
    try {
      if (!_musicReady) {
        await _music.setAudioContext(_musicContext);
        await _music.setReleaseMode(ReleaseMode.loop);
        _musicReady = true;
      }
      await _music.stop();
      await _music.play(AssetSource(_musicFiles[track]!), volume: volume);
    } on Object {
      // Silence is better than a crash.
    }
  }

  @override
  Future<void> setMusicVolume(double volume) async {
    try {
      await _music.setVolume(volume);
    } on Object {
      // Ignore: the next track start sets the volume again.
    }
  }

  @override
  Future<void> pauseMusic() async {
    try {
      await _music.pause();
    } on Object {
      // Nothing playing.
    }
  }

  @override
  Future<void> resumeMusic() async {
    try {
      await _music.resume();
    } on Object {
      // Nothing to resume.
    }
  }
}
