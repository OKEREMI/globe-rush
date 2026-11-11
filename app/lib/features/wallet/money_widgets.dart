import 'package:flutter/material.dart';

import '../../core/audio/game_sounds.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';

/// The round back button and Fredoka title (Wallet.png, Withdraw.png).
class BackTitleBar extends StatelessWidget {
  const BackTitleBar({required this.title, this.onBack, super.key});

  final String title;
  final VoidCallback? onBack;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Row(
      children: [
        Semantics(
          button: true,
          label: l10n.back,
          onTap: withTap(onBack ?? () => Navigator.of(context).maybePop()),
          excludeSemantics: true,
          child: GestureDetector(
            key: const Key('back'),
            onTap: withTap(onBack ?? () => Navigator.of(context).maybePop()),
            child: Container(
              width: 44,
              height: 44,
              alignment: Alignment.center,
              decoration: const BoxDecoration(
                color: AppColors.surfaceCard,
                shape: BoxShape.circle,
                boxShadow: cardShadow,
              ),
              child: const StrokeIcon(AppIcons.back, size: 22, color: AppColors.ink, strokeWidth: 2.2),
            ),
          ),
        ),
        const SizedBox(width: AppSpace.s3),
        Expanded(child: Text(title, style: AppText.title)),
      ],
    );
  }
}

/// A white rounded card with the light shadow used across the app.
class WhiteCard extends StatelessWidget {
  const WhiteCard({required this.child, this.padding = const EdgeInsets.all(AppSpace.s4), super.key});

  final Widget child;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        color: AppColors.surfaceCard,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        boxShadow: cardShadow,
      ),
      child: child,
    );
  }
}

/// The 40-point tinted square holding a row's icon.
class IconTile extends StatelessWidget {
  const IconTile(this.icon, {required this.tint, required this.color, this.size = 40, this.filled = false, super.key});

  final IconDraw icon;
  final Color tint;
  final Color color;
  final double size;
  final bool filled;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: tint, borderRadius: BorderRadius.circular(12)),
      child: filled
          ? FilledIcon(icon, size: size * 0.5, color: color)
          : StrokeIcon(icon, size: size * 0.5, color: color),
    );
  }
}

/// A short line with an icon, used for safety and info notes.
class IconNote extends StatelessWidget {
  const IconNote({required this.icon, required this.text, this.color = AppColors.brandBlue, super.key});

  final IconDraw icon;
  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(padding: const EdgeInsets.only(top: 1), child: StrokeIcon(icon, size: 20, color: color)),
        const SizedBox(width: AppSpace.s3),
        Expanded(child: Text(text, style: AppText.consent.copyWith(fontSize: 14, height: 20 / 14))),
      ],
    );
  }
}

/// The words for a server error code on the money screens.
String moneyError(AppLocalizations l10n, Object error) {
  if (error is! ApiException) return l10n.genericError;
  return switch (error.code) {
    'network' => l10n.offlineBanner,
    'rate_limited' => l10n.waitAMoment,
    'below_minimum' => l10n.errBelowMinimum,
    'insufficient_balance' => l10n.errInsufficient,
    'wallet_frozen' => l10n.errWalletFrozen,
    'payouts_not_available' => l10n.errPayoutsNotAvailable,
    'id_check_required' => l10n.errIdCheck,
    'account_not_found' => l10n.errAccountNotFound,
    'name_mismatch' => l10n.errNameMismatch,
    'destination_in_use' => l10n.errDestinationInUse,
    'already_added' => l10n.errAlreadyAdded,
    _ => l10n.genericError,
  };
}
