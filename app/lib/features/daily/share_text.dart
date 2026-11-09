/// Older emoji, so the grid also displays on Android 7 phones.
const _marks = {'fast': '✅', 'slow': '🔶', 'wrong': '⬜'};
const _perRow = 5;

String formatClock(int milliseconds) {
  final seconds = (milliseconds / 1000).round();
  return '${seconds ~/ 60}:${(seconds % 60).toString().padLeft(2, '0')}';
}

/// The shared result. It carries only speed and right-or-wrong per item, so it
/// can never reveal an answer.
String shareText({
  required int number,
  required List<String> grid,
  required int rankTimeMs,
  required int correct,
  required String streakLine,
  required String link,
}) {
  final rows = <String>[];
  for (var start = 0; start < grid.length; start += _perRow) {
    final end = start + _perRow < grid.length ? start + _perRow : grid.length;
    rows.add(grid.sublist(start, end).map((mark) => _marks[mark]!).join());
  }
  return [
    'Globe Rush #$number',
    ...rows,
    '${formatClock(rankTimeMs)} · $correct/${grid.length} · $streakLine',
    link,
  ].join('\n');
}
