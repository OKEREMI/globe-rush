import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../auth/auth_controller.dart';
import '../rounds/engine/generators.dart' show Json, generatorVersion;

const _progressPrefix = 'daily_progress_';

class DailyStreak {
  const DailyStreak({required this.current, required this.longest});

  factory DailyStreak.fromJson(Json? json) {
    return DailyStreak(
      current: (json?['current'] as int?) ?? 0,
      longest: (json?['longest'] as int?) ?? 0,
    );
  }

  final int current;
  final int longest;
}

class DailyResult {
  const DailyResult({
    required this.date,
    required this.number,
    required this.status,
    required this.rankTimeMs,
    required this.correct,
    required this.grid,
    required this.streak,
    required this.xp,
    required this.rank,
  });

  factory DailyResult.fromJson(Json json, {Json? envelope}) {
    final source = envelope ?? json;
    return DailyResult(
      date: source['date'] as String,
      number: source['number'] as int,
      status: json['status'] as String,
      rankTimeMs: (json['rank_time_ms'] as int?) ?? 0,
      correct: (json['correct'] as int?) ?? 0,
      grid: ((json['grid'] as List?) ?? const []).cast<String>(),
      streak: DailyStreak.fromJson((source['streak'] ?? json['streak']) as Json?),
      xp: (json['xp'] as int?) ?? 0,
      rank: source['rank'] as int?,
    );
  }

  final String date;
  final int number;
  final String status;
  final int rankTimeMs;
  final int correct;
  final List<String> grid;
  final DailyStreak streak;
  final int xp;
  final int? rank;

  bool get isFinished => status == 'finished';
}

class DailyToday {
  const DailyToday({
    required this.date,
    required this.number,
    required this.status,
    required this.secondsToReset,
    required this.streak,
    required this.result,
  });

  factory DailyToday.fromJson(Json json) {
    final result = json['result'] as Json?;
    return DailyToday(
      date: json['date'] as String,
      number: json['number'] as int,
      status: json['status'] as String,
      secondsToReset: json['seconds_to_reset'] as int,
      streak: DailyStreak.fromJson(json['streak'] as Json?),
      result: result == null ? null : DailyResult.fromJson(result, envelope: json),
    );
  }

  final String date;
  final int number;

  /// available, in_progress, finished, rejected or expired.
  final String status;
  final int secondsToReset;
  final DailyStreak streak;
  final DailyResult? result;
}

class DailyStart {
  const DailyStart({
    required this.date,
    required this.number,
    required this.seed,
    required this.rules,
    required this.elapsedMs,
    required this.savedMoves,
  });

  final String date;
  final int number;
  final String seed;
  final Json rules;
  final int elapsedMs;
  final List<Json> savedMoves;
}

class BoardEntry {
  const BoardEntry({
    required this.rank,
    required this.name,
    required this.value,
    required this.isYou,
  });

  factory BoardEntry.fromJson(Json json) {
    return BoardEntry(
      rank: json['rank'] as int,
      name: json['name'] as String,
      value: json['value'] as int,
      isYou: json['is_you'] as bool,
    );
  }

  final int rank;
  final String name;
  final int value;
  final bool isYou;
}

class Leaderboard {
  const Leaderboard({required this.entries, required this.youRank, required this.youValue});

  factory Leaderboard.fromJson(Json json) {
    final you = json['you'] as Json?;
    return Leaderboard(
      entries: (json['entries'] as List).cast<Json>().map(BoardEntry.fromJson).toList(),
      youRank: you?['rank'] as int?,
      youValue: you?['value'] as int?,
    );
  }

  final List<BoardEntry> entries;
  final int? youRank;
  final int? youValue;
}

class DailyChallenge {
  const DailyChallenge({
    required this.key,
    required this.target,
    required this.progress,
    required this.completed,
    required this.xp,
    required this.rp,
  });

  factory DailyChallenge.fromJson(Json json) {
    return DailyChallenge(
      key: json['key'] as String,
      target: json['target'] as int,
      progress: json['progress'] as int,
      completed: json['completed'] as bool,
      xp: json['xp'] as int,
      rp: json['rp'] as int,
    );
  }

  final String key;
  final int target;
  final int progress;
  final bool completed;
  final int xp;
  final int rp;
}

class DailyRepository {
  DailyRepository(this._auth, this._prefs);

  final AuthController _auth;
  final SharedPreferences _prefs;

  Future<DailyToday> today() async {
    return DailyToday.fromJson((await _auth.authorizedGet('/v1/daily/today'))!);
  }

  /// Starts the one attempt, or resumes it with anything saved on this phone.
  Future<DailyStart> start() async {
    final body = (await _auth.authorizedPost('/v1/daily/start', {'generator': generatorVersion}))!;
    final date = body['date'] as String;
    return DailyStart(
      date: date,
      number: body['number'] as int,
      seed: body['seed'] as String,
      rules: body['rules'] as Json,
      elapsedMs: body['elapsed_ms'] as int,
      savedMoves: _savedMoves(date),
    );
  }

  List<Json> _savedMoves(String date) {
    final text = _prefs.getString('$_progressPrefix$date');
    return text == null ? <Json>[] : (jsonDecode(text) as List).cast<Json>();
  }

  /// Written after every answer, so a crash loses nothing.
  Future<void> saveProgress(String date, List<Json> moves) {
    return _prefs.setString('$_progressPrefix$date', jsonEncode(moves));
  }

  Future<void> clearLocal() async {
    for (final key in _prefs.getKeys().toList()) {
      if (key.startsWith(_progressPrefix)) await _prefs.remove(key);
    }
  }

  Future<DailyResult> submit(String date, List<Json> moves) async {
    final body = (await _auth.authorizedPost('/v1/daily/submit', {'date': date, 'moves': moves}))!;
    await _prefs.remove('$_progressPrefix$date');
    return DailyResult.fromJson(body);
  }

  Future<Leaderboard> leaderboard(String board, String region) async {
    return Leaderboard.fromJson(
      (await _auth.authorizedGet('/v1/leaderboards/$board?region=$region'))!,
    );
  }

  Future<List<DailyChallenge>> challenges() async {
    final body = (await _auth.authorizedGet('/v1/challenges/today'))!;
    return (body['challenges'] as List).cast<Json>().map(DailyChallenge.fromJson).toList();
  }
}
