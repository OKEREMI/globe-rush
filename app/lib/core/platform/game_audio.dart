/// The game's own short sounds, bundled in `assets/sounds/`.
enum SoundEffect { tap, correct, wrong, roundEnd, levelUp }

/// Looped background music, bundled in `assets/sounds/`.
enum MusicTrack { home, round }

/// Plays bundled sounds through the media volume. See
/// `android/audioplayers_game_audio.dart`; `core/audio/game_sounds.dart`
/// decides what plays and how loud.
abstract interface class GameAudio {
  /// Loads every sound effect once, so a tap never waits for a file.
  Future<void> preload();

  Future<void> playEffect(SoundEffect effect, double volume);

  /// Starts [track] on a loop, replacing any other track.
  Future<void> playMusic(MusicTrack track, double volume);
  Future<void> setMusicVolume(double volume);
  Future<void> pauseMusic();
  Future<void> resumeMusic();
}

/// Linux preview and tests: plays nothing, remembers what it was asked to do.
class SilentAudio implements GameAudio {
  final calls = <String>[];

  @override
  Future<void> preload() async {}

  @override
  Future<void> playEffect(SoundEffect effect, double volume) async =>
      calls.add('effect ${effect.name} $volume');

  @override
  Future<void> playMusic(MusicTrack track, double volume) async =>
      calls.add('music ${track.name} $volume');

  @override
  Future<void> setMusicVolume(double volume) async => calls.add('volume $volume');

  @override
  Future<void> pauseMusic() async => calls.add('pause');

  @override
  Future<void> resumeMusic() async => calls.add('resume');
}
