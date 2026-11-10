import 'package:flutter/material.dart';
import '../../core/audio/game_sounds.dart';
import 'package:intl/intl.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../home/home_screen.dart';
import '../home/home_store.dart';
import '../home/home_tab.dart';
import '../boosts/boost_offer_sheet.dart';
import '../rounds/puzzle_palette.dart';
import '../rounds/round_flow.dart';
import '../rounds/views/puzzle_shapes.dart';
import '../rounds/views/puzzle_views.dart';

const _types = ['what_comes_next', 'number_balance', 'rotate_fit'];

/// Screen 6, from PuzzlePicker.png.
class PuzzlePickerTab extends StatelessWidget {
  const PuzzlePickerTab({required this.services, super.key});

  final AppServices services;

  bool _enabled(String type) {
    final types = services.config.current?.values['puzzle_types'];
    return types is! Map || types[type] != false;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return SafeArea(
      bottom: false,
      child: ListenableBuilder(
        listenable: Listenable.merge([services.home, services.settings, services.boosts]),
        builder: (context, _) {
          final data = services.home.data;
          return ListView(
            padding: const EdgeInsets.fromLTRB(
              AppSpace.s5,
              AppSpace.s6,
              AppSpace.s5,
              AppSpace.s6,
            ),
            children: [
              _title(l10n, data),
              const SizedBox(height: AppSpace.s2),
              Text(l10n.pickerIntro, style: AppText.mutedBody),
              const SizedBox(height: AppSpace.s4),
              if (services.boosts.loaded) ...[
                _boostChips(context, l10n),
                const SizedBox(height: AppSpace.s4),
              ],
              QuickRoundButton(
                buttonKey: const Key('random-mix'),
                label: l10n.randomMix,
                onPressed: () => startQuickRound(context, services),
              ),
              const SizedBox(height: AppSpace.s5),
              Text(l10n.choosePuzzle, style: AppText.mutedLabel),
              const SizedBox(height: AppSpace.s4),
              for (final type in _types)
                if (_enabled(type)) ...[
                  _PuzzleCard(
                    type: type,
                    stats: _stats(data, type),
                    onTap: () => startQuickRound(context, services, type: type),
                  ),
                  const SizedBox(height: AppSpace.s4),
                ],
              _info(l10n),
              if (services.settings.calmMode) ...[
                const SizedBox(height: AppSpace.s4),
                _practiceCard(context, l10n),
              ],
            ],
          );
        },
      ),
    );
  }

  /// Boosts for the next round: tap to use one you hold, or watch a video for one.
  Widget _boostChips(BuildContext context, AppLocalizations l10n) {
    final boosts = services.boosts;
    Widget chip(String type, IconDraw icon, String label) {
      final selected = boosts.selected.contains(type);
      final held = boosts.countOf(type) > 0;
      return Semantics(
        button: true,
        selected: selected,
        child: Material(
          color: selected ? AppColors.brandBlue : AppColors.surfaceCard,
          shape: StadiumBorder(
            side: BorderSide(color: selected ? AppColors.brandBlue : AppColors.line, width: 1.5),
          ),
          child: InkWell(
            key: Key('chip-$type'),
            customBorder: const StadiumBorder(),
            onTap: withTap(() {
              if (held) {
                boosts.toggle(type);
              } else {
                showBoostOffer(context, services, reward: type);
              }
            }),
            child: Container(
              constraints: const BoxConstraints(minHeight: 44),
              padding: const EdgeInsets.symmetric(horizontal: 14),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  StrokeIcon(icon, size: 18, color: selected ? Colors.white : AppColors.brandBlue),
                  const SizedBox(width: 6),
                  Text(
                    held ? label : l10n.getBoost,
                    style: AppText.label.copyWith(color: selected ? Colors.white : AppColors.brandBlueDeep),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(l10n.boostsTitle, style: AppText.mutedLabel),
        const SizedBox(height: AppSpace.s2),
        Wrap(
          spacing: AppSpace.s2,
          runSpacing: AppSpace.s2,
          children: [
            chip('plus_seconds', AppIcons.timer, l10n.chipPlusSeconds(boosts.plusSeconds)),
            chip('hint', AppIcons.bulb, l10n.chipHint(boosts.hints)),
          ],
        ),
      ],
    );
  }

  TypeStats? _stats(HomeData? data, String type) {
    for (final stats in data?.perType ?? const <TypeStats>[]) {
      if (stats.type == type) return stats;
    }
    return null;
  }

  Widget _title(AppLocalizations l10n, HomeData? data) {
    return Row(
      children: [
        Expanded(child: Text(l10n.tabPlay, style: AppText.title)),
        if (data != null) StreakPill(text: l10n.dayStreak(data.streak.current)),
      ],
    );
  }

  Widget _info(AppLocalizations l10n) {
    if (!services.home.offline) {
      return NoticeBanner(text: l10n.difficultyAdapts);
    }
    final left = services.rounds.cachedCount();
    return NoticeBanner(
      text: left == 0 ? l10n.noRoundsCached : l10n.roundsCached(left),
    );
  }

  Widget _practiceCard(BuildContext context, AppLocalizations l10n) {
    return Material(
      color: AppColors.surfaceCard,
      borderRadius: BorderRadius.circular(AppRadius.lg),
      child: InkWell(
        key: const Key('practice'),
        onTap: withTap(() => startPractice(context, services)),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              const StrokeIcon(
                AppIcons.moon,
                size: 22,
                color: AppColors.brandBlue,
              ),
              const SizedBox(width: AppSpace.s3),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(l10n.practiceTitle, style: AppText.rowNameStrong),
                    const SizedBox(height: 2),
                    Text(l10n.practiceBody, style: AppText.bodyNote),
                  ],
                ),
              ),
              const StrokeIcon(
                AppIcons.chevronRight,
                size: 20,
                color: AppColors.inkMuted,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PuzzleCard extends StatelessWidget {
  const _PuzzleCard({
    required this.type,
    required this.stats,
    required this.onTap,
  });

  final String type;
  final TypeStats? stats;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final (title, body) = switch (type) {
      'what_comes_next' => (l10n.typeWhatComesNext, l10n.typeWhatComesNextBody),
      'number_balance' => (l10n.typeNumberBalance, l10n.typeNumberBalanceBody),
      _ => (l10n.typeRotateFit, l10n.typeRotateFitBody),
    };
    final stats = this.stats;
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        boxShadow: cardShadow,
      ),
      child: Material(
        color: AppColors.surfaceCard,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        child: InkWell(
          key: Key('pick-$type'),
          onTap: withTap(onTap),
          borderRadius: BorderRadius.circular(AppRadius.lg),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                _thumbnail(),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: AppText.shareTitle),
                      const SizedBox(height: 4),
                      Text(body, style: AppText.bodyNote),
                      if (stats != null) ...[
                        const SizedBox(height: 6),
                        Wrap(
                          spacing: 6,
                          runSpacing: 4,
                          children: [
                            _chip(
                              l10n.levelNumber(stats.level),
                              AppColors.tintBlue,
                              AppColors.brandBlueDeep,
                            ),
                            if (stats.best > 0)
                              _chip(
                                l10n.bestScore(
                                  NumberFormat.decimalPattern().format(
                                    stats.best,
                                  ),
                                ),
                                AppColors.tintOrange,
                                AppColors.rewardOrangeDeep,
                              ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
                const StrokeIcon(
                  AppIcons.chevronRight,
                  size: 20,
                  color: AppColors.inkMuted,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _chip(String text, Color background, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        text,
        style: AppText.label.copyWith(fontSize: 12, color: color),
      ),
    );
  }

  Widget _thumbnail() {
    return Container(
      width: 76,
      height: 76,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: AppColors.playNavy,
        borderRadius: BorderRadius.circular(16),
      ),
      child: switch (type) {
        'what_comes_next' => const _ArrowsThumb(),
        'number_balance' => const _BalanceThumb(),
        _ => const _GridThumb(),
      },
    );
  }
}

class _ArrowsThumb extends StatelessWidget {
  const _ArrowsThumb();

  Widget _arrow(int rotation, Color color) {
    return TileGlyph(
      tile: {
        'shape': arrowShapeIndex,
        'rotation': rotation,
        'size': 1,
        'count': 1,
      },
      color: color,
      box: 18,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        _arrow(0, PuzzlePalette.onNavy[0]),
        const SizedBox(width: 4),
        _arrow(1, PuzzlePalette.onNavy[1]),
        const SizedBox(width: 4),
        _arrow(2, PuzzlePalette.onNavy[2]),
      ],
    );
  }
}

class _BalanceThumb extends StatelessWidget {
  const _BalanceThumb();

  @override
  Widget build(BuildContext context) {
    final style = AppText.playChip.copyWith(fontSize: 17, color: Colors.white);
    return MediaQuery.withNoTextScaling(
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('3', style: style),
            const SizedBox(width: 3),
            Text('+', style: style.copyWith(color: AppColors.starGold)),
            const SizedBox(width: 3),
            SizedBox(
              width: 16,
              height: 20,
              child: CustomPaint(
                painter: DashedBorderPainter(
                  radius: 5,
                  strokeWidth: 2,
                  dash: 4,
                  gap: 3,
                ),
              ),
            ),
            const SizedBox(width: 3),
            Text('=', style: style.copyWith(color: AppColors.puzzleMint)),
            const SizedBox(width: 3),
            Text('7', style: style),
          ],
        ),
      ),
    );
  }
}

class _GridThumb extends StatelessWidget {
  const _GridThumb();

  static const _filled = [
    true,
    true,
    false,
    true,
    false,
    false,
    true,
    true,
    true,
  ];

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 48,
      child: Wrap(
        spacing: 3,
        runSpacing: 3,
        children: [
          for (final filled in _filled)
            Container(
              width: 14,
              height: 14,
              decoration: BoxDecoration(
                color: filled
                    ? PuzzlePalette.onNavy[4]
                    : const Color(0x26FFFFFF),
                borderRadius: BorderRadius.circular(3),
              ),
            ),
        ],
      ),
    );
  }
}

const arrowShapeIndex = 8;
