import 'package:flutter/material.dart';
import '../../core/audio/game_sounds.dart';
import 'package:intl/intl.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../home/home_screen.dart';
import 'round_flow.dart';
import 'round_repository.dart';

const _statsCardHeight = 82.0;
const _shadowRaised = [
  BoxShadow(color: Color(0x1A14162B), offset: Offset(0, 6), blurRadius: 20),
];

class ResultScreen extends StatelessWidget {
  const ResultScreen({required this.services, required this.outcome, super.key});

  final AppServices services;
  final RoundOutcome outcome;

  void _goHome(BuildContext context) {
    final navigator = Navigator.of(context);
    if (navigator.canPop()) {
      navigator.popUntil((route) => route.isFirst);
    } else {
      navigator.pushReplacement(
        MaterialPageRoute<void>(builder: (_) => HomeScreen(services: services)),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final note = _note(l10n);
    return Scaffold(
      body: CustomScrollView(
        slivers: [
          SliverFillRemaining(
            hasScrollBody: false,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _ScoreHeader(outcome: outcome, note: note),
                // The stats card overlaps the header by 32 points.
                Align(
                  alignment: Alignment.bottomCenter,
                  heightFactor: (_statsCardHeight - 32) / _statsCardHeight,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: AppSpace.s5),
                    child: _StatsCard(outcome: outcome),
                  ),
                ),
                Expanded(child: _lowerSection(context, l10n)),
              ],
            ),
          ),
        ],
      ),
    );
  }

  String? _note(AppLocalizations l10n) {
    return switch (outcome.kind) {
      RoundOutcomeKind.pending => l10n.roundPending,
      RoundOutcomeKind.rejected => l10n.roundRejected,
      RoundOutcomeKind.verified => outcome.newBest ? l10n.newPersonalBest : null,
    };
  }

  Widget _lowerSection(BuildContext context, AppLocalizations l10n) {
    return Padding(
      padding: const EdgeInsets.all(AppSpace.s5),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(child: _XpCard(xp: outcome.xp)),
              if (outcome.weeklyRank != null) ...[
                const SizedBox(width: AppSpace.s3),
                Expanded(child: _RankCard(rank: outcome.weeklyRank!)),
              ],
            ],
          ),
          const Spacer(),
          const SizedBox(height: AppSpace.s5),
          FilledButton(
            onPressed: withTap(() => startQuickRound(context, services, replace: true)),
            child: Text(l10n.playAgain),
          ),
          const SizedBox(height: 10),
          TextButton(onPressed: withTap(() => _goHome(context)), child: Text(l10n.backToHome)),
        ],
      ),
    );
  }
}

class _ScoreHeader extends StatelessWidget {
  const _ScoreHeader({required this.outcome, required this.note});

  final RoundOutcome outcome;
  final String? note;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final top = MediaQuery.viewPaddingOf(context).top;
    return Container(
      padding: EdgeInsets.fromLTRB(24, 40 + top, 24, 56),
      decoration: const BoxDecoration(
        color: AppColors.playNavy,
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(36)),
      ),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              _star(40, outcome.stars >= 1),
              const SizedBox(width: 8),
              _star(52, outcome.stars >= 2),
              const SizedBox(width: 8),
              _star(40, outcome.stars >= 3),
            ],
          ),
          const SizedBox(height: 10),
          Text(l10n.roundComplete, style: AppText.overlineOnNavy),
          const SizedBox(height: 10),
          Text(
            NumberFormat.decimalPattern().format(outcome.score),
            style: AppText.score.copyWith(color: Colors.white),
          ),
          if (note != null) ...[
            const SizedBox(height: 10),
            Text(note!, textAlign: TextAlign.center, style: AppText.noteOnNavy),
          ],
        ],
      ),
    );
  }

  Widget _star(double size, bool earned) {
    return FilledIcon(
      AppIcons.starOutline,
      size: size,
      color: earned ? AppColors.starGold : const Color(0x33FFFFFF),
    );
  }
}

class _StatsCard extends StatelessWidget {
  const _StatsCard({required this.outcome});

  final RoundOutcome outcome;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final percent = (outcome.accuracyBp + 50) ~/ 100;
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: AppColors.surfaceCard,
        borderRadius: BorderRadius.circular(22),
        boxShadow: _shadowRaised,
      ),
      child: IntrinsicHeight(
        child: Row(
          children: [
            _stat('$percent%', l10n.statAccuracy),
            const SizedBox(width: AppSpace.s2),
            const VerticalDivider(width: 1, thickness: 1, color: AppColors.line),
            _stat('${outcome.correct}', l10n.statSolved),
            const VerticalDivider(width: 1, thickness: 1, color: AppColors.line),
            const SizedBox(width: AppSpace.s2),
            _stat('×${outcome.bestCombo}', l10n.statBestCombo),
          ],
        ),
      ),
    );
  }

  Widget _stat(String value, String label) {
    return Expanded(
      child: Column(
        children: [
          Text(value, style: AppText.heading.copyWith(height: 27 / 22)),
          const SizedBox(height: 4),
          Text(label, style: AppText.caption.copyWith(height: 15 / 12)),
        ],
      ),
    );
  }
}

class _RankCard extends StatelessWidget {
  const _RankCard({required this.rank});

  final int rank;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.tintOrange,
        borderRadius: BorderRadius.circular(18),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(l10n.weeklyRank, style: AppText.xpLabel.copyWith(color: AppColors.rewardOrangeDeep)),
          const SizedBox(height: 2),
          Text(
            '#${NumberFormat.decimalPattern().format(rank)}',
            style: AppText.xpValue.copyWith(color: AppColors.rewardOrangeDeep),
          ),
        ],
      ),
    );
  }
}

class _XpCard extends StatelessWidget {
  const _XpCard({required this.xp});

  final int xp;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.tintBlue,
        borderRadius: BorderRadius.circular(18),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(l10n.xpEarned, style: AppText.xpLabel),
          const SizedBox(height: 2),
          Text(l10n.xpValue(xp), style: AppText.xpValue),
        ],
      ),
    );
  }
}
