import 'generators.dart';
import 'rng.dart';
import 'scoring.dart';

/// Mirrors server/src/modules/puzzles/daily-scoring.ts.
const _planStream = 1000000;
const _types = ['what_comes_next', 'number_balance', 'rotate_fit'];

class DailySlot {
  const DailySlot(this.type, this.level);
  final String type;
  final int level;
}

class DailyReplay {
  int correct = 0;
  int wrong = 0;
  int timeMs = 0;
  final List<String> grid = [];
}

List<DailySlot> dailyPlan(String seed, Json rules) {
  final daily = rules['daily'] as Json;
  final items = daily['items'] as int;
  final min = daily['level_min'] as int;
  final max = daily['level_max'] as int;
  final types = itemRng(seed, _planStream).shuffled([
    for (final type in _types)
      for (var i = 0; i < (daily['per_type'] as int); i += 1) type,
  ]);
  return [
    for (var index = 0; index < types.length; index += 1)
      DailySlot(types[index], min + (index * (max - min)) ~/ (items - 1)),
  ];
}

Json dailyItem(String seed, int index, Json rules, [List<DailySlot>? plan]) {
  final slot = (plan ?? dailyPlan(seed, rules))[index];
  return generate(slot.type, seed, index, slot.level, rules);
}

DailyReplay replayDaily(String seed, List<Json> moves, Json rules) {
  final plan = dailyPlan(seed, rules);
  final result = DailyReplay();
  for (var index = 0; index < moves.length; index += 1) {
    final move = moves[index];
    final slot = plan[index];
    if (!isCorrect(generate(slot.type, seed, index, slot.level, rules), move)) {
      result.wrong += 1;
      result.grid.add('wrong');
      continue;
    }
    result.correct += 1;
    final time = (move['answered_ms'] as int) - (move['shown_ms'] as int);
    result.grid.add(time < targetMsFor(rules, slot.type, slot.level) ? 'fast' : 'slow');
  }
  if (moves.isNotEmpty) result.timeMs = moves.last['answered_ms'] as int;
  return result;
}

int rankTimeMs(int timeMs, int wrong, Json rules) {
  return timeMs + wrong * ((rules['daily'] as Json)['wrong_penalty_ms'] as int);
}
