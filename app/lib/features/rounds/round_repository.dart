import 'dart:convert';
import 'dart:math';

import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/config/config_repository.dart';
import '../../core/network/api_client.dart';
import '../auth/auth_controller.dart';
import 'engine/generators.dart' show Json, generatorVersion;
import 'round_store.dart';

const _seedsKey = 'offline_seeds';
const _hintPrefix = 'hint_seen_';
const _maxBatch = 20;
const _latestBundledRules = 2;
const _practiceStartLevel = 2;
const _practiceTypes = ['what_comes_next', 'number_balance', 'rotate_fit'];
const _bundledRules = {
  1: 'assets/puzzle_rules/v1.json',
  2: 'assets/puzzle_rules/v2.json',
};

/// Everything needed to play one round.
class RoundPlan {
  const RoundPlan({
    required this.seed,
    required this.type,
    required this.startLevel,
    required this.rules,
    required this.offline,
    this.practice = false,
    this.lives,
    this.continueLives = 0,
    this.maxContinues = 0,
    this.roundMs,
    this.hints = 0,
    this.boosts = const [],
  });

  final bool practice;

  /// Lives at the start (decision G23); null for Practice and older seeds.
  final int? lives;
  final int continueLives;
  final int maxContinues;

  /// 70 s with a +10 seconds boost; null means the rules' 60 s.
  final int? roundMs;

  /// Hints the server spent on this round.
  final int hints;

  /// Boosts the server spent on this round: XP only, no rank.
  final List<String> boosts;
  final String seed;
  final String type;
  final int startLevel;
  final Json rules;
  final bool offline;
}

enum RoundOutcomeKind { verified, pending, rejected }

class RoundOutcome {
  const RoundOutcome({
    required this.kind,
    required this.score,
    required this.correct,
    required this.attempted,
    required this.accuracyBp,
    required this.bestCombo,
    required this.stars,
    required this.xp,
    required this.newBest,
    this.weeklyRank,
  });

  factory RoundOutcome.fromServer(Json json) {
    return RoundOutcome(
      kind: json['status'] == 'verified' ? RoundOutcomeKind.verified : RoundOutcomeKind.rejected,
      score: json['score'] as int,
      correct: json['correct'] as int,
      attempted: json['attempted'] as int,
      accuracyBp: json['accuracy_bp'] as int,
      bestCombo: json['best_combo'] as int,
      stars: json['stars'] as int,
      xp: json['xp'] as int,
      newBest: json['new_best'] as bool,
      weeklyRank: json['weekly_rank'] as int?,
    );
  }

  final RoundOutcomeKind kind;
  final int score;
  final int correct;
  final int attempted;
  final int accuracyBp;
  final int bestCombo;
  final int stars;
  final int xp;
  final bool newBest;
  final int? weeklyRank;
}

class NoRoundAvailable implements Exception {
  const NoRoundAvailable(this.reason);
  final String reason;
}

class RoundRepository {
  RoundRepository({
    required this._auth,
    required this._config,
    required this._prefs,
    required this._store,
  });

  final AuthController _auth;
  final ConfigRepository _config;
  final SharedPreferences _prefs;
  final RoundStore _store;

  bool shouldShowHint(String type) => _prefs.getBool('$_hintPrefix$type') != true;

  Future<void> markHintSeen(String type) => _prefs.setBool('$_hintPrefix$type', true);

  Future<Json> _rules(int version) async {
    final stored = _config.storedRules(version);
    if (stored != null) return stored;
    final asset = _bundledRules[version];
    if (asset != null) {
      return jsonDecode(await rootBundle.loadString(asset)) as Json;
    }
    throw const NoRoundAvailable('no_rounds_cached');
  }

  /// Asks the server for a round, or falls back to a cached seed when offline.
  Future<RoundPlan> startRound({String? type, List<String> boosts = const []}) async {
    try {
      final body = await _auth.authorizedPost('/v1/rounds/start', {
        'generator': generatorVersion,
        'puzzle_type': ?type,
        if (boosts.isNotEmpty) 'use_boosts': boosts,
      });
      return await _planFrom(body!, offline: false);
    } on ApiException catch (error) {
      // Boosts need the server, so an offline round never has any.
      if (error.status == 0) return _offlinePlan(type);
      throw NoRoundAvailable(error.code);
    }
  }

  Future<RoundPlan> _planFrom(Json seed, {required bool offline}) async {
    return RoundPlan(
      seed: seed['seed'] as String,
      type: seed['puzzle_type'] as String,
      startLevel: seed['start_level'] as int,
      rules: await _rules(seed['rules_version'] as int),
      offline: offline,
      lives: seed['lives'] as int?,
      continueLives: (seed['continue_lives'] as int?) ?? 0,
      maxContinues: offline ? 0 : (seed['max_continues'] as int?) ?? 0,
      roundMs: seed['round_ms'] as int?,
      hints: (seed['hints'] as int?) ?? 0,
      boosts: ((seed['boosts'] as List?) ?? const []).cast<String>(),
    );
  }

  /// Game Over began: the server records the time and picks the video.
  Future<Json> continueOffer(String seed) async {
    return (await _auth.authorizedPost('/v1/rounds/$seed/continue-offer', {}))!;
  }

  /// After the server verified the video: lives are added on the server's record.
  Future<int> confirmContinue(String seed) async {
    final body = await _auth.authorizedPost('/v1/rounds/$seed/continue', {});
    return body!['lives_added'] as int;
  }

  List<Json> _cachedSeeds() {
    final text = _prefs.getString(_seedsKey);
    return text == null ? <Json>[] : (jsonDecode(text) as List).cast<Json>();
  }

  Future<void> _saveSeeds(List<Json> seeds) => _prefs.setString(_seedsKey, jsonEncode(seeds));

  /// Rounds that can still be played offline.
  int cachedCount() {
    final now = DateTime.now().toUtc();
    return _cachedSeeds()
        .where((seed) => DateTime.parse(seed['expires_at'] as String).isAfter(now))
        .length;
  }

  /// Practice stays on the phone: a local seed, and nothing is ever sent.
  Future<RoundPlan> practicePlan() async {
    final random = Random.secure();
    final seed = List.generate(16, (_) => random.nextInt(16).toRadixString(16)).join();
    final types = _practiceTypes.where(_typeEnabled).toList();
    return RoundPlan(
      seed: seed,
      type: types[random.nextInt(types.length)],
      startLevel: _practiceStartLevel,
      rules: await _rules(_latestBundledRules),
      offline: true,
      practice: true,
    );
  }

  /// For signing out: saved rounds cannot be sent from another account.
  Future<void> clearLocal() async {
    await _store.clear();
    await _prefs.remove(_seedsKey);
  }

  bool _typeEnabled(String type) {
    final types = _config.current?.values['puzzle_types'];
    return types is! Map || types[type] != false;
  }

  Future<RoundPlan> _offlinePlan(String? type) async {
    final now = DateTime.now().toUtc();
    final seeds = _cachedSeeds()
        .where((seed) => DateTime.parse(seed['expires_at'] as String).isAfter(now))
        .toList();
    final playable = seeds.where((seed) {
      final seedType = seed['puzzle_type'] as String;
      return _typeEnabled(seedType) && (type == null || seedType == type);
    }).toList();
    if (playable.isEmpty) {
      await _saveSeeds(seeds);
      throw const NoRoundAvailable('no_rounds_cached');
    }
    final seed = playable[Random().nextInt(playable.length)];
    await _saveSeeds(seeds.where((s) => s['seed'] != seed['seed']).toList());
    return _planFrom(seed, offline: true);
  }

  /// Saves the round first, so nothing is lost if the upload or the app fails.
  Future<RoundOutcome?> finishRound(Json round) async {
    await _store.save(round);
    try {
      final results = await _upload([round]);
      return RoundOutcome.fromServer(results.first);
    } on ApiException {
      return null;
    }
  }

  Future<List<Json>> _upload(List<Json> rounds) async {
    final body = await _auth.authorizedPost('/v1/rounds/submit', {'rounds': rounds});
    final results = (body!['results'] as List).cast<Json>();
    for (final result in results) {
      await _store.delete(result['seed'] as String);
    }
    return results;
  }

  Future<int> pendingCount() async => (await _store.pending()).length;

  /// Uploads saved rounds in play order, and refreshes the offline seeds.
  Future<void> syncInBackground() async {
    try {
      final pending = await _store.pending();
      for (var start = 0; start < pending.length; start += _maxBatch) {
        await _upload(pending.sublist(start, min(start + _maxBatch, pending.length)));
      }
      await _refreshSeeds();
    } on ApiException {
      // Offline, or the server said no: everything stays saved for next time.
    }
  }

  Future<void> _refreshSeeds() async {
    final body = await _auth.authorizedGet('/v1/rounds/offline-seeds?generator=$generatorVersion');
    final data = body!;
    (data['rules'] as Map).forEach((version, rules) {
      _config.saveRules(int.parse(version as String), rules as Json);
    });
    await _saveSeeds((data['seeds'] as List).cast<Json>());
  }
}
