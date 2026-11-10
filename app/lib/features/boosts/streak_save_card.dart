import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/audio/game_sounds.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import 'boost_offer_sheet.dart';

/// On Home, only when a streak can be saved (one missed day, decision G29).
/// Always optional: No thanks hides it for this session. No mockup: follows
/// the Home cards.
class StreakSaveCard extends StatelessWidget {
  const StreakSaveCard({required this.services, required this.onSaved, super.key});

  final AppServices services;
  final VoidCallback onSaved;

  Future<void> _save(BuildContext context) async {
    final boosts = services.boosts;
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final ready = boosts.streakSaves > 0 ||
        await showBoostOffer(context, services, reward: 'streak_save', streakDays: boosts.streakToSave);
    if (!ready) return;
    try {
      await boosts.saveStreak();
      services.analytics.track('boost_used', type: 'streak_save');
      messenger.showSnackBar(SnackBar(content: Text(l10n.streakKept)));
      onSaved();
    } on ApiException {
      // The boost stays unused; the card offers it again.
      await boosts.load(force: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final boosts = services.boosts;
    return ListenableBuilder(
      listenable: boosts,
      builder: (context, _) {
        if (!boosts.streakSaveOffer || boosts.streakOfferDismissed) return const SizedBox.shrink();
        return Container(
          key: const Key('streak-save-card'),
          margin: const EdgeInsets.only(bottom: AppSpace.s4),
          padding: const EdgeInsets.all(AppSpace.s4),
          decoration: BoxDecoration(
            color: AppColors.tintOrange,
            borderRadius: BorderRadius.circular(AppRadius.lg),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const StrokeIcon(AppIcons.flame, size: 26, color: AppColors.rewardOrangeDeep),
                  const SizedBox(width: AppSpace.s3),
                  Expanded(
                    child: Text(
                      l10n.boostStreakTitle(boosts.streakToSave),
                      style: AppText.shareTitle.copyWith(color: AppColors.rewardOrangeDeep),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: AppSpace.s2),
              Text(l10n.streakSaveCardBody, style: AppText.bodyNote),
              const SizedBox(height: AppSpace.s3),
              Row(
                children: [
                  Expanded(
                    child: FilledButton(
                      key: const Key('streak-save-watch'),
                      onPressed: withTap(() => _save(context)),
                      child: Text(l10n.watchVideo),
                    ),
                  ),
                  const SizedBox(width: AppSpace.s3),
                  TextButton(
                    key: const Key('streak-save-no'),
                    style: TextButton.styleFrom(minimumSize: const Size(44, 48)),
                    onPressed: withTap(boosts.dismissStreakOffer),
                    child: Text(l10n.noThanks),
                  ),
                ],
              ),
            ],
          ),
        );
      },
    );
  }
}
