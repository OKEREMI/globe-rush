import 'package:flutter/material.dart';

import '../../core/audio/game_sounds.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';

const _totalSteps = 3;

/// Back button and step bars shared by the sign-up screens.
class SignUpTopBar extends StatelessWidget {
  const SignUpTopBar({required this.step, required this.onBack, super.key});

  final int step;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Semantics(
          button: true,
          label: AppLocalizations.of(context).back,
          onTap: withTap(onBack),
          excludeSemantics: true,
          child: GestureDetector(
            onTap: withTap(onBack),
            child: Container(
              width: 44,
              height: 44,
              alignment: Alignment.center,
              decoration: const BoxDecoration(
                color: AppColors.surfaceCard,
                shape: BoxShape.circle,
                boxShadow: cardShadow,
              ),
              child: const StrokeIcon(
                AppIcons.back,
                size: 22,
                color: AppColors.ink,
                strokeWidth: 2.2,
              ),
            ),
          ),
        ),
        Row(
          children: [
            for (var index = 0; index < _totalSteps; index += 1)
              Container(
                width: 28,
                height: 6,
                margin: EdgeInsets.only(left: index == 0 ? 0 : 6),
                decoration: BoxDecoration(
                  color: index < step ? AppColors.brandBlue : AppColors.line,
                  borderRadius: BorderRadius.circular(3),
                ),
              ),
          ],
        ),
      ],
    );
  }
}

/// The large icon tile at the top of a sign-up step.
class StepIconTile extends StatelessWidget {
  const StepIconTile(this.icon, {super.key});

  final IconDraw icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 72,
      height: 72,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: AppColors.tintBlue,
        borderRadius: BorderRadius.circular(22),
      ),
      child: StrokeIcon(icon, size: 34, color: AppColors.brandBlue),
    );
  }
}

/// Fills the screen, pins the last children to the bottom, and scrolls if needed.
class SignUpPage extends StatelessWidget {
  const SignUpPage({required this.children, super.key});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: CustomScrollView(
          slivers: [
            SliverFillRemaining(
              hasScrollBody: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpace.s5,
                  AppSpace.s6,
                  AppSpace.s5,
                  AppSpace.s6,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: children,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
