import 'package:flutter/material.dart';

import '../../../core/audio/game_sounds.dart';
import '../../../core/theme/app_icons.dart';
import '../../../core/theme/app_theme.dart';
import '../../../l10n/generated/app_localizations.dart';

/// What the Game Over screen can offer.
enum GameOverState {
  /// "Watch a video for +2 lives" or No thanks.
  offer,

  /// Asking the server, or loading the video.
  loading,

  /// Watched; the server hasn't confirmed yet.
  onItsWay,

  /// No continue possible: offline, used, no video, limit or not granted.
  noVideo,
  limit,
  notGranted,
  offline,
  used,
}

/// Shown at 0 lives with time left. The puzzle is hidden behind it, so the
/// pause can't be used to study an answer (decision G24). No mockup: follows
/// the Round (navy) and Result (cards and buttons) style.
class GameOverPanel extends StatelessWidget {
  const GameOverPanel({
    required this.state,
    required this.lives,
    required this.onWatch,
    required this.onCheckAgain,
    required this.onEnd,
    super.key,
  });

  final GameOverState state;
  final int lives;
  final VoidCallback onWatch;
  final VoidCallback onCheckAgain;
  final VoidCallback onEnd;

  String? _message(AppLocalizations l10n) => switch (state) {
    GameOverState.offer || GameOverState.loading => null,
    GameOverState.onItsWay => l10n.videoOnItsWay,
    GameOverState.noVideo => l10n.videoNone,
    GameOverState.limit => l10n.videoLimit,
    GameOverState.notGranted => l10n.videoNotGranted,
    GameOverState.offline => l10n.gameOverOffline,
    GameOverState.used => l10n.gameOverUsed,
  };

  bool get _canWatch => state == GameOverState.offer || state == GameOverState.loading;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final message = _message(l10n);
    return Center(
      child: SingleChildScrollView(
        child: Column(
          key: const Key('game-over'),
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                for (var index = 0; index < 3; index += 1) ...[
                  if (index > 0) const SizedBox(width: 10),
                  const StrokeIcon(AppIcons.heart, size: 34, color: Color(0x66FFFFFF), strokeWidth: 2.2),
                ],
              ],
            ),
            const SizedBox(height: AppSpace.s5),
            Text(
              l10n.gameOverTitle,
              textAlign: TextAlign.center,
              style: AppText.title.copyWith(color: Colors.white),
            ),
            const SizedBox(height: AppSpace.s3),
            if (_canWatch)
              Text(
                l10n.gameOverBody(lives),
                textAlign: TextAlign.center,
                style: AppText.mutedBody.copyWith(color: AppColors.onNavyMuted),
              ),
            if (message != null)
              Container(
                key: const Key('game-over-message'),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: const Color(0x1FFFFFFF),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Text(
                  message,
                  textAlign: TextAlign.center,
                  style: AppText.body.copyWith(color: Colors.white),
                ),
              ),
            const SizedBox(height: AppSpace.s6),
            if (_canWatch)
              FilledButton(
                key: const Key('watch-for-lives'),
                style: FilledButton.styleFrom(
                  backgroundColor: Colors.white,
                  foregroundColor: AppColors.playNavy,
                ),
                onPressed: state == GameOverState.loading ? null : withTap(onWatch),
                child: state == GameOverState.loading
                    ? const SizedBox.square(
                        dimension: 22,
                        child: CircularProgressIndicator(strokeWidth: 2.5, color: AppColors.playNavy),
                      )
                    : Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const FilledIcon(AppIcons.play, size: 18, color: AppColors.playNavy),
                          const SizedBox(width: AppSpace.s2),
                          Flexible(
                            child: Text(
                              l10n.watchForLives(lives),
                              style: AppText.button.copyWith(color: AppColors.playNavy),
                            ),
                          ),
                        ],
                      ),
              ),
            if (state == GameOverState.onItsWay)
              FilledButton(
                key: const Key('check-again'),
                style: FilledButton.styleFrom(
                  backgroundColor: Colors.white,
                  foregroundColor: AppColors.playNavy,
                ),
                onPressed: withTap(onCheckAgain),
                child: Text(l10n.checkAgain, style: AppText.button.copyWith(color: AppColors.playNavy)),
              ),
            const SizedBox(height: 10),
            TextButton(
              key: const Key('game-over-end'),
              style: TextButton.styleFrom(minimumSize: const Size(44, 48)),
              onPressed: withTap(onEnd),
              child: Text(
                _canWatch || state == GameOverState.onItsWay ? l10n.noThanks : l10n.seeResult,
                style: AppText.secondaryButton.copyWith(color: AppColors.onNavyMuted),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
