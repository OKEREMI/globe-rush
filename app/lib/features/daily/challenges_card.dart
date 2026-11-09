import 'package:flutter/material.dart';

import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import 'daily_repository.dart';

/// No mockup exists for this card; it follows the cards in Main.png.
class ChallengesCard extends StatelessWidget {
  const ChallengesCard({required this.challenges, super.key});

  final List<DailyChallenge> challenges;

  String _label(AppLocalizations l10n, DailyChallenge challenge) {
    return switch (challenge.key) {
      'play_rounds' => l10n.challengePlayRounds(challenge.target),
      'correct_answers' => l10n.challengeCorrect(challenge.target),
      'reach_combo' => l10n.challengeCombo(challenge.target),
      'star_round' => l10n.challengeStars(challenge.target),
      _ => l10n.challengeFinishDaily,
    };
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.surfaceCard,
        borderRadius: BorderRadius.circular(18),
        boxShadow: cardShadow,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(l10n.challengesTitle, style: AppText.rowNameStrong),
          for (final challenge in challenges) ...[
            const SizedBox(height: AppSpace.s3),
            _row(l10n, challenge),
          ],
        ],
      ),
    );
  }

  Widget _row(AppLocalizations l10n, DailyChallenge challenge) {
    final reward = challenge.rp > 0
        ? l10n.challengeRewardWithRp(challenge.xp, challenge.rp)
        : l10n.challengeReward(challenge.xp);
    return Row(
      children: [
        Container(
          width: 36,
          height: 36,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: challenge.completed ? AppColors.successTint : AppColors.tintBlue,
            borderRadius: BorderRadius.circular(12),
          ),
          child: challenge.completed
              ? const StrokeIcon(
                  AppIcons.check,
                  size: 18,
                  color: AppColors.success,
                  strokeWidth: 2.4,
                )
              : const StrokeIcon(AppIcons.star, size: 18, color: AppColors.brandBlue),
        ),
        const SizedBox(width: AppSpace.s3),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(_label(l10n, challenge), style: AppText.rowName),
              const SizedBox(height: 2),
              Text(reward, style: AppText.caption),
              const SizedBox(height: 6),
              ClipRRect(
                borderRadius: BorderRadius.circular(3),
                child: LinearProgressIndicator(
                  value: challenge.progress / challenge.target,
                  minHeight: 6,
                  color: challenge.completed ? AppColors.success : AppColors.brandBlue,
                  backgroundColor: AppColors.line,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(width: AppSpace.s3),
        Text('${challenge.progress}/${challenge.target}', style: AppText.rowName),
      ],
    );
  }
}
