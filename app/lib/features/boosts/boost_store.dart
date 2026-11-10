import 'package:flutter/foundation.dart';

import '../../core/network/api_client.dart';
import '../auth/auth_controller.dart';

/// The player's unused boosts, as the server counts them.
class BoostStore extends ChangeNotifier {
  BoostStore(this._auth);

  final AuthController _auth;

  int plusSeconds = 0;
  int hints = 0;
  int streakSaves = 0;
  int videosLeft = 0;
  bool streakSaveOffer = false;
  int streakToSave = 0;
  bool loaded = false;
  bool streakOfferDismissed = false;

  /// Boosts chosen for the next Quick Round on the Puzzle picker.
  final Set<String> selected = {};

  Future<void> load() async {
    try {
      final body = await _auth.authorizedGet('/v1/boosts');
      final boosts = body?['boosts'];
      if (body == null || boosts is! Map<String, dynamic>) {
        // An unexpected reply: treat boosts as unavailable rather than guess.
        loaded = false;
        selected.clear();
        notifyListeners();
        return;
      }
      plusSeconds = boosts['plus_seconds'] as int;
      hints = boosts['hint'] as int;
      streakSaves = boosts['streak_save'] as int;
      videosLeft = body['videos_left'] as int;
      streakSaveOffer = body['streak_save_offer'] as bool;
      streakToSave = body['streak_to_save'] as int;
      loaded = true;
      selected.removeWhere((type) => countOf(type) == 0);
    } on ApiException {
      // Offline: boosts can't be used without the server anyway.
      loaded = false;
      selected.clear();
    }
    notifyListeners();
  }

  int countOf(String type) => switch (type) {
    'plus_seconds' => plusSeconds,
    'hint' => hints,
    'streak_save' => streakSaves,
    _ => 0,
  };

  void toggle(String type) {
    if (!selected.remove(type) && countOf(type) > 0) selected.add(type);
    notifyListeners();
  }

  /// The boosts to spend on the next round, then forgotten.
  List<String> takeSelected() {
    final chosen = selected.toList()..sort();
    selected.clear();
    notifyListeners();
    return chosen;
  }

  /// Spends a streak save on yesterday. Returns the kept streak.
  Future<int> saveStreak() async {
    final body = (await _auth.authorizedPost('/v1/streak/save', {}))!;
    await load();
    return body['current'] as int;
  }

  void dismissStreakOffer() {
    streakOfferDismissed = true;
    notifyListeners();
  }

  void clear() {
    plusSeconds = hints = streakSaves = videosLeft = streakToSave = 0;
    streakSaveOffer = loaded = false;
    selected.clear();
    notifyListeners();
  }
}
