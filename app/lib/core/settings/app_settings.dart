import 'package:flutter/services.dart' show HapticFeedback;
import 'package:flutter/widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../features/auth/auth_controller.dart';
import '../network/api_client.dart';

const _largeTextKey = 'setting_large_text';
const _calmKey = 'setting_calm_mode';
const _soundKey = 'setting_sound';
const _hapticsKey = 'setting_haptics';
const _musicKey = 'setting_music';
const _tutorialKey = 'tutorial_seen';

const largeTextScale = 1.25;

/// Comfort settings. Kept on the phone for offline use and copied to the server.
class AppSettings extends ChangeNotifier {
  AppSettings(this._auth, this._prefs);

  final AuthController _auth;
  final SharedPreferences _prefs;

  bool get largeText => _prefs.getBool(_largeTextKey) ?? false;
  bool get calmMode => _prefs.getBool(_calmKey) ?? false;
  /// Sound effects (the server field is still called `sound`).
  bool get sound => _prefs.getBool(_soundKey) ?? true;
  bool get music => _prefs.getBool(_musicKey) ?? true;
  bool get haptics => _prefs.getBool(_hapticsKey) ?? true;
  bool get tutorialSeen => _prefs.getBool(_tutorialKey) ?? false;

  double get textScale => largeText ? largeTextScale : 1;

  Future<void> markTutorialSeen() => _prefs.setBool(_tutorialKey, true);

  Future<void> setLargeText(bool value) => _set(_largeTextKey, 'large_text', value);
  Future<void> setCalmMode(bool value) => _set(_calmKey, 'calm_mode', value);
  Future<void> setSound(bool value) => _set(_soundKey, 'sound', value);
  Future<void> setHaptics(bool value) => _set(_hapticsKey, 'haptics', value);
  Future<void> setMusic(bool value) => _set(_musicKey, 'music', value);

  Future<void> _set(String key, String field, bool value) async {
    await _prefs.setBool(key, value);
    notifyListeners();
    try {
      await _auth.authorizedPut('/v1/settings', {field: value});
    } on ApiException {
      // The phone's copy still applies; the next change sends it again.
    }
  }

  /// Takes the saved settings from the server, for a new phone.
  Future<void> loadFromServer() async {
    try {
      final body = (await _auth.authorizedGet('/v1/settings'))!;
      await _prefs.setBool(_largeTextKey, body['large_text'] as bool);
      await _prefs.setBool(_calmKey, body['calm_mode'] as bool);
      await _prefs.setBool(_soundKey, body['sound'] as bool);
      await _prefs.setBool(_hapticsKey, body['haptics'] as bool);
      await _prefs.setBool(_musicKey, (body['music'] as bool?) ?? true);
      notifyListeners();
    } on ApiException {
      // Keep what is on the phone.
    }
  }

  /// Vibration for an answer; calm mode is softer. Sounds come from GameSounds.
  void answerFeedback({required bool correct}) {
    if (haptics) {
      if (calmMode || correct) {
        HapticFeedback.selectionClick();
      } else {
        HapticFeedback.mediumImpact();
      }
    }
  }
}

/// Lets any widget ask whether calm mode is on. Defaults to off in tests.
class SettingsScope extends InheritedNotifier<AppSettings> {
  const SettingsScope({required AppSettings settings, required super.child, super.key})
    : super(notifier: settings);

  static bool calmOf(BuildContext context) {
    return context.dependOnInheritedWidgetOfExactType<SettingsScope>()?.notifier?.calmMode ?? false;
  }
}
