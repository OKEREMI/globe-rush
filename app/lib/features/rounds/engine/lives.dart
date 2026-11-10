/// Lives in Quick Rounds (decisions G23, G24), matching
/// server/src/modules/puzzles/lives.ts. The server counts lives itself; the
/// app's copy only drives the screen. Both pass /shared/puzzle-vectors/lives-v1.
class LivesVerdict {
  const LivesVerdict({this.problem, this.gameOverMove, this.resumeAt});

  final String? problem;
  final int? gameOverMove;
  final int? resumeAt;
}

LivesVerdict judgeLives(
  List<bool> correct, {
  required int? lives,
  required int continueLives,
  required bool continued,
}) {
  if (lives == null) {
    return continued ? const LivesVerdict(problem: 'continue_without_game_over') : const LivesVerdict();
  }
  var left = lives;
  int? gameOverMove;
  int? resumeAt;
  for (var index = 0; index < correct.length; index += 1) {
    if (correct[index]) continue;
    left -= 1;
    if (left > 0) continue;
    final isLast = index == correct.length - 1;
    if (gameOverMove == null) {
      gameOverMove = index;
      if (isLast) break;
      if (!continued) return const LivesVerdict(problem: 'moves_after_game_over');
      left += continueLives;
      resumeAt = index + 1;
    } else if (!isLast) {
      return const LivesVerdict(problem: 'moves_after_game_over');
    } else {
      break;
    }
  }
  if (continued && gameOverMove == null) return const LivesVerdict(problem: 'continue_without_game_over');
  return LivesVerdict(gameOverMove: gameOverMove, resumeAt: resumeAt);
}
