import 'generators.dart';

/// Whole-number maths only, matching server/src/modules/puzzles/scoring.ts.
/// The app's score is display-only: the server recomputes every round.
const _bpScale = 10000;

int itemPoints(Json rules, int level, int timeMs, int targetMs, int combo) {
  final scoring = rules['scoring'] as Json;
  final base = (scoring['base'] as int) + (scoring['base_per_level'] as int) * level;
  final remaining = targetMs - timeMs > 0 ? targetMs - timeMs : 0;
  final speed = _bpScale + ((scoring['speed_bonus_bp'] as int) * remaining) ~/ targetMs;
  final comboMax = scoring['combo_max'] as int;
  final comboFactor =
      _bpScale + (scoring['combo_step_bp'] as int) * (combo < comboMax ? combo : comboMax);
  return (base * speed * comboFactor) ~/ (_bpScale * _bpScale);
}

int targetMsFor(Json rules, String type, int level) {
  return bandFor(rules[type] as List, level)['target_ms'] as int;
}

/// Follows a round one answer at a time, and can replay a finished one.
class RoundReplay {
  RoundReplay({
    required this.seed,
    required this.type,
    required int startLevel,
    required this.rules,
  }) : level = startLevel,
       _floor = _max((rules['levels'] as Json)['min'] as int, startLevel - _shift(rules)),
       _ceiling = _min((rules['levels'] as Json)['max'] as int, startLevel + _shift(rules));

  final String seed;
  final String type;
  final Json rules;
  final int _floor;
  final int _ceiling;

  int level;
  int score = 0;
  int correct = 0;
  int attempted = 0;
  int bestCombo = 0;
  int combo = 0;
  int _correctRun = 0;
  int _wrongRun = 0;
  final List<Json> items = [];

  static int _shift(Json rules) => (rules['levels'] as Json)['max_shift'] as int;
  static int _max(int a, int b) => a > b ? a : b;
  static int _min(int a, int b) => a < b ? a : b;

  int get index => attempted;
  int get accuracyBp => attempted == 0 ? 0 : (correct * _bpScale) ~/ attempted;

  Json currentItem() => generate(type, seed, index, level, rules);

  /// After a continue the combo starts again from zero (decision G24).
  void resetCombo() => combo = 0;

  /// Applies an answer to the current item. Returns whether it was right.
  bool apply(Json move) {
    final levels = rules['levels'] as Json;
    final right = isCorrect(currentItem(), move);
    var points = 0;
    attempted += 1;
    if (right) {
      final time = (move['answered_ms'] as int) - (move['shown_ms'] as int);
      points = itemPoints(rules, level, time, targetMsFor(rules, type, level), combo);
      score += points;
      correct += 1;
      combo += 1;
      bestCombo = _max(bestCombo, combo);
      _correctRun += 1;
      _wrongRun = 0;
    } else {
      combo = 0;
      _correctRun = 0;
      _wrongRun += 1;
    }
    items.add({'level': level, 'correct': right, 'points': points});
    if (_correctRun >= (levels['up_after_correct'] as int)) {
      level = _min(_ceiling, level + 1);
      _correctRun = 0;
    }
    if (_wrongRun >= (levels['down_after_wrong'] as int)) {
      level = _max(_floor, level - 1);
      _wrongRun = 0;
    }
    return right;
  }
}

int levelForRating(Json rules, int ratingX100) {
  final rating = rules['rating'] as Json;
  final levels = rules['levels'] as Json;
  final step = rating['level_step_x100'] as int;
  final offset = ratingX100 - (rating['level_origin_x100'] as int) + step ~/ 2;
  final steps = (offset / step).floor();
  return (steps + 1).clamp(levels['min'] as int, levels['max'] as int);
}

int updatedRating(Json rules, int ratingX100, int roundsPlayed, int accuracyBp) {
  final rating = rules['rating'] as Json;
  final k = roundsPlayed < (rating['new_rounds'] as int) ? rating['k_new'] : rating['k_settled'];
  final change = ((k as int) * (accuracyBp - (rating['target_bp'] as int))) ~/ 100;
  return (ratingX100 + change).clamp(rating['min_x100'] as int, rating['max_x100'] as int);
}

int starsFor(Json rules, int accuracyBp, {required bool isBest}) {
  final stars = rules['stars'] as Json;
  if (accuracyBp >= (stars['three_accuracy_bp'] as int) && isBest) return 3;
  return accuracyBp >= (stars['two_accuracy_bp'] as int) ? 2 : 1;
}
