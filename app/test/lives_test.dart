import 'dart:convert';
import 'dart:io';

import 'package:app/features/rounds/engine/lives.dart';
import 'package:flutter_test/flutter_test.dart';

/// The same frozen cases the server runs (server/src/modules/puzzles/lives.test.ts).
void main() {
  final text = File('../shared/puzzle-vectors/lives-v1/cases.json').readAsStringSync();
  final cases = (jsonDecode(text) as Map<String, dynamic>)['cases'] as List;

  for (final raw in cases.cast<Map<String, dynamic>>()) {
    test(raw['name'] as String, () {
      final verdict = judgeLives(
        (raw['correct'] as List).cast<bool>(),
        lives: raw['lives'] as int?,
        continueLives: raw['continue_lives'] as int,
        continued: raw['continued'] as bool,
      );
      final expected = raw['expect'] as Map<String, dynamic>;
      expect(verdict.problem, expected['problem']);
      if (expected['problem'] == null) {
        expect(verdict.gameOverMove, expected['game_over_move']);
        expect(verdict.resumeAt, expected['resume_at']);
      }
    });
  }
}
