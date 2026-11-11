import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/network/api_client.dart';
import '../auth/auth_controller.dart';
import '../daily/daily_repository.dart';
import '../rounds/engine/generators.dart' show Json;

const _cacheKey = 'home_cache';

class TypeStats {
  const TypeStats({required this.type, required this.level, required this.best});

  final String type;
  final int level;
  final int best;
}

class HomeData {
  HomeData.fromJson(Json json)
    : displayName = json['display_name'] as String,
      phoneLast4 = json['phone_last4'] as String,
      isAdult = json['is_adult'] as bool,
      status = json['status'] as String,
      walletFrozen = json['wallet_frozen'] as bool,
      localHour = json['local_hour'] as int,
      level = json['level'] as int,
      intoLevel = json['into_level'] as int,
      forNext = json['for_next'] as int?,
      streak = DailyStreak.fromJson(json['streak'] as Json?),
      roundsPlayed = json['rounds_played'] as int,
      available = (json['wallet'] as Json?)?['available'] as int?,
      pending = (json['wallet'] as Json?)?['pending'] as int?,
      rankToday = json['rank_today'] as int?,
      joinedAt = json['joined_at'] == null ? null : DateTime.parse(json['joined_at'] as String),
      perType = (json['per_type'] as List)
          .cast<Json>()
          .map(
            (t) => TypeStats(
              type: t['type'] as String,
              level: t['level'] as int,
              best: t['best'] as int,
            ),
          )
          .toList();

  final String displayName;
  final String phoneLast4;
  final bool isAdult;
  final String status;
  final bool walletFrozen;
  final int localHour;
  final int level;
  final int intoLevel;
  final int? forNext;
  final DailyStreak streak;
  final int roundsPlayed;
  final int? available;
  final int? pending;
  final int? rankToday;

  /// When the account was made: the invite pop-up waits a few days (E10).
  final DateTime? joinedAt;
  final List<TypeStats> perType;

  bool get isFrozen => status == 'frozen' || walletFrozen;

  /// "P4" for Player 4821, "MT" for Mama Tolu, "Ad" for Ada.
  String get initials {
    final words = displayName.split(' ').where((w) => w.isNotEmpty).toList();
    if (words.length >= 2) {
      return '${words[0][0]}${words[1][0]}'.toUpperCase();
    }
    return displayName.substring(0, displayName.length < 2 ? displayName.length : 2);
  }
}

/// The player's summary, shown from the last copy while a fresh one loads.
class HomeStore extends ChangeNotifier {
  HomeStore(this._auth, this._prefs) {
    final text = _prefs.getString(_cacheKey);
    if (text != null) data = HomeData.fromJson(jsonDecode(text) as Json);
  }

  final AuthController _auth;
  final SharedPreferences _prefs;

  HomeData? data;

  /// Called when a fresh load shows a higher level or a longer streak.
  VoidCallback? onMilestone;
  bool loading = false;
  bool failed = false;
  bool offline = false;

  Future<void>? _inFlight;

  /// Tabs and screens often ask together; one request serves them all.
  Future<void> load() => _inFlight ??= _load().whenComplete(() => _inFlight = null);

  Future<void> _load() async {
    loading = true;
    notifyListeners();
    try {
      final body = (await _auth.authorizedGet('/v1/home'))!;
      final before = data;
      data = HomeData.fromJson(body);
      if (before != null && _isMilestone(before, data!)) onMilestone?.call();
      failed = false;
      offline = false;
      await _prefs.setString(_cacheKey, jsonEncode(body));
    } on ApiException catch (error) {
      failed = true;
      offline = error.status == 0;
    }
    loading = false;
    notifyListeners();
  }

  bool _isMilestone(HomeData before, HomeData after) {
    return after.level > before.level || after.streak.current > before.streak.current;
  }

  /// The player changed their name; show it without waiting for a reload.
  Future<void> setName(String name) async {
    final body = (await _auth.authorizedPut('/v1/profile/name', {'name': name}))!;
    final text = _prefs.getString(_cacheKey);
    if (text != null) {
      final cached = jsonDecode(text) as Json;
      cached['display_name'] = body['name'];
      await _prefs.setString(_cacheKey, jsonEncode(cached));
      data = HomeData.fromJson(cached);
      notifyListeners();
    }
  }

  Future<void> clear() async {
    data = null;
    await _prefs.remove(_cacheKey);
    notifyListeners();
  }
}
