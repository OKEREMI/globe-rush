import 'package:flutter/widgets.dart';

import '../../features/home/home_store.dart';
import '../platform/game_audio.dart';
import '../settings/app_settings.dart';

const effectVolume = 0.64;
const musicVolume = 0.2;

/// Calm mode makes every sound quieter.
const calmFactor = 0.5;

/// Decides what plays: respects the Sound effects and Music switches and calm
/// mode, and stops all sound while the app is in the background.
class GameSounds {
  GameSounds(this._audio, this._settings, [HomeStore? home]) {
    _settings.addListener(_applyMusic);
    home?.onMilestone = levelUp;
    current = this;
  }

  /// The app's instance, so any button can play the tap sound (see [withTap]).
  static GameSounds? current;

  final GameAudio _audio;
  final AppSettings _settings;

  /// Screens that want music, innermost last; the last one wins.
  final _wanted = <MusicTrack>[];
  bool _foreground = true;
  bool _adPlaying = false;
  MusicTrack? _loaded;
  bool _playing = false;
  double? _volume;

  double get _calm => _settings.calmMode ? calmFactor : 1;
  double get currentEffectVolume => effectVolume * _calm;
  double get currentMusicVolume => musicVolume * _calm;

  void effect(SoundEffect effect) {
    if (!_settings.sound || !_foreground || _adPlaying) return;
    _audio.playEffect(effect, currentEffectVolume);
  }

  void tap() => effect(SoundEffect.tap);

  void levelUp() => effect(SoundEffect.levelUp);

  void wantMusic(MusicTrack track) {
    _wanted.add(track);
    _applyMusic();
  }

  void releaseMusic(MusicTrack track) {
    final index = _wanted.lastIndexOf(track);
    if (index >= 0) _wanted.removeAt(index);
    _applyMusic();
  }

  /// Called with the app's lifecycle. A phone call or the home button moves the
  /// app out of the foreground, which pauses everything.
  void setForeground(bool value) {
    if (_foreground == value) return;
    _foreground = value;
    _applyMusic();
  }

  /// A video ad has its own sound: all game sound stops until it closes.
  void pauseForAd() {
    _adPlaying = true;
    _applyMusic();
  }

  void resumeAfterAd() {
    _adPlaying = false;
    _applyMusic();
  }

  void _applyMusic() {
    final audible = _foreground && !_adPlaying && _settings.music;
    final track = audible && _wanted.isNotEmpty ? _wanted.last : null;
    final volume = currentMusicVolume;
    if (track == null) {
      if (_playing) _audio.pauseMusic();
      _playing = false;
      return;
    }
    if (track != _loaded) {
      _audio.playMusic(track, volume);
    } else if (!_playing) {
      _audio.resumeMusic();
      if (volume != _volume) _audio.setMusicVolume(volume);
    } else if (volume != _volume) {
      _audio.setMusicVolume(volume);
    }
    _loaded = track;
    _playing = true;
    _volume = volume;
  }
}

/// Wraps a button action so it plays the tap sound first.
VoidCallback? withTap(VoidCallback? action) {
  if (action == null) return null;
  return () {
    GameSounds.current?.tap();
    action();
  };
}

/// Plays [musicTrack] while this screen is open; the previous music returns after.
mixin PlaysMusic<T extends StatefulWidget> on State<T> {
  MusicTrack get musicTrack;
  GameSounds? _musicOwner;

  @override
  void initState() {
    super.initState();
    _musicOwner = GameSounds.current?..wantMusic(musicTrack);
  }

  @override
  void dispose() {
    _musicOwner?.releaseMusic(musicTrack);
    super.dispose();
  }
}

/// Pauses all sound when the app leaves the foreground. Placed once, above the app.
class SoundLifecycle extends StatefulWidget {
  const SoundLifecycle({required this.sounds, required this.child, super.key});

  final GameSounds sounds;
  final Widget child;

  @override
  State<SoundLifecycle> createState() => _SoundLifecycleState();
}

class _SoundLifecycleState extends State<SoundLifecycle> {
  late final AppLifecycleListener _listener;

  @override
  void initState() {
    super.initState();
    _listener = AppLifecycleListener(
      // "inactive" alone (notification shade pulled down) keeps the music.
      onStateChange: (state) => widget.sounds.setForeground(
        state == AppLifecycleState.resumed || state == AppLifecycleState.inactive,
      ),
    );
  }

  @override
  void dispose() {
    _listener.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
