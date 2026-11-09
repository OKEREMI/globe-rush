import 'dart:convert';
import 'dart:io';

import 'package:app/features/rounds/engine/daily.dart';
import 'package:app/features/rounds/engine/generators.dart';
import 'package:app/features/rounds/engine/rng.dart';
import 'package:app/features/rounds/engine/scoring.dart';
import 'package:flutter_test/flutter_test.dart';

const _sharedRules = '../shared/puzzle-rules/v1.json';
const _bundledRules = 'assets/puzzle_rules/v1.json';

List<Json> _vectors(String name) {
  final text = File('../shared/puzzle-vectors/v1/$name.json').readAsStringSync();
  return (jsonDecode(text) as List).cast<Json>();
}

void main() {
  final rules = jsonDecode(File(_sharedRules).readAsStringSync()) as Json;

  test('the bundled rules are byte-for-byte the shared rules', () {
    expect(File(_bundledRules).readAsStringSync(), File(_sharedRules).readAsStringSync());
  });

  test('the bundled v2 rules are byte-for-byte the shared rules', () {
    expect(
      File('assets/puzzle_rules/v2.json').readAsStringSync(),
      File('../shared/puzzle-rules/v2.json').readAsStringSync(),
    );
  });

  group('Daily Puzzle vectors', () {
    final v2 = jsonDecode(File('../shared/puzzle-rules/v2.json').readAsStringSync()) as Json;

    List<Json> daily(String name) {
      final text = File('../shared/puzzle-vectors/daily-v1/$name.json').readAsStringSync();
      return (jsonDecode(text) as List).cast<Json>();
    }

    test('plans and items match the server', () {
      for (final c in daily('plans')) {
        final seed = c['seed'] as String;
        final plan = dailyPlan(seed, v2);
        expect([
          for (final slot in plan) {'type': slot.type, 'level': slot.level},
        ], c['plan']);
        final items = c['items'] as List;
        for (var i = 0; i < items.length; i += 1) {
          expect(jsonDecode(jsonEncode(dailyItem(seed, i, v2, plan))), items[i]);
        }
      }
    });

    test('replays and rank time match the server', () {
      for (final c in daily('replays')) {
        final moves = (c['moves'] as List).cast<Json>();
        final replay = replayDaily(c['seed'] as String, moves, v2);
        final expected = c['replay'] as Json;
        expect(replay.correct, expected['correct']);
        expect(replay.wrong, expected['wrong']);
        expect(replay.timeMs, expected['time_ms']);
        expect(replay.grid, expected['grid']);
        expect(rankTimeMs(replay.timeMs, replay.wrong, v2), c['rank_time_ms']);
      }
    });
  });

  test('random numbers match the shared vectors', () {
    for (final c in _vectors('rng')) {
      final rng = itemRng(c['seed'] as String, c['index'] as int);
      expect(List.generate(8, (_) => rng.nextUint32()), c['outputs']);
      for (final below in (c['below'] as List).cast<Json>()) {
        expect(rng.below(below['n'] as int), below['value']);
      }
      expect(rng.shuffled(const [0, 1, 2, 3, 4, 5, 6, 7]), c['shuffled']);
    }
  });

  test('generators match the shared vectors', () {
    for (final c in _vectors('items')) {
      final item = generate(
        c['type'] as String,
        c['seed'] as String,
        c['index'] as int,
        c['level'] as int,
        rules,
      );
      // Compare as JSON, the form both languages share.
      expect(jsonDecode(jsonEncode(item)), c['item'], reason: '${c['type']} L${c['level']}');
    }
  });

  test('item scoring matches the shared vectors', () {
    for (final c in _vectors('scoring')) {
      expect(
        itemPoints(
          rules,
          c['level'] as int,
          c['time_ms'] as int,
          c['target_ms'] as int,
          c['combo'] as int,
        ),
        c['points'],
      );
    }
  });

  test('ratings, levels and stars match the shared vectors', () {
    for (final c in _vectors('ratings')) {
      final rating = c['rating_x100'] as int;
      final accuracy = c['accuracy_bp'] as int;
      expect(updatedRating(rules, rating, c['rounds_played'] as int, accuracy), c['updated']);
      expect(levelForRating(rules, rating), c['level']);
      expect(starsFor(rules, accuracy, isBest: true), c['stars_best']);
      expect(starsFor(rules, accuracy, isBest: false), c['stars_not_best']);
    }
  });

  test('full-round replays match the server exactly', () {
    for (final c in _vectors('replay')) {
      final replay = RoundReplay(
        seed: c['seed'] as String,
        type: c['type'] as String,
        startLevel: c['start_level'] as int,
        rules: rules,
      );
      for (final move in (c['moves'] as List).cast<Json>()) {
        replay.apply(move);
      }
      final expected = c['result'] as Json;
      expect(replay.score, expected['score']);
      expect(replay.correct, expected['correct']);
      expect(replay.attempted, expected['attempted']);
      expect(replay.bestCombo, expected['best_combo']);
      expect(replay.accuracyBp, expected['accuracy_bp']);
      expect(replay.level, expected['next_level']);
      expect(replay.items, expected['items']);
    }
  });
}
