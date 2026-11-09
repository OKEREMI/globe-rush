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

class AudioplayersGameAudio implements GameAudio {
  final _pools = <SoundEffect, Future<AudioPool>>{};
  final _music = AudioPlayer(playerId: 'music');
  bool _musicReady = false;

  Future<AudioPool> _pool(SoundEffect effect) {
    return _pools[effect] ??= AudioPool.create(
      source: AssetSource(_effectFiles[effect]!),
      maxPlayers: 3,
      playerMode: PlayerMode.lowLatency,
      audioContext: _effectContext,
    );
  }

  @override
  Future<void> playEffect(SoundEffect effect, double volume) async {
    try {
      await (await _pool(effect)).start(volume: volume);
    } on Object {
      // A sound that cannot play must never break the game.
    }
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
