import '../referrals/invite_sheet.dart';
import '../referrals/referral_store.dart' show InviteMoment;

import 'dart:ui' as ui;

import '../../core/audio/game_sounds.dart';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import 'daily_repository.dart';
import 'leaderboard_panel.dart';
import 'leaderboards_screen.dart';
import 'share_text.dart';

const _gridWidth = 230.0;
const _gridGap = 6.0;
const _perRow = 5;
const _imagePixelRatio = 3.0;
const _fallbackLink =
    'https://play.google.com/store/apps/details?id=com.globerush.app';

class DailyResultScreen extends StatefulWidget {
  const DailyResultScreen({
    required this.services,
    required this.result,
    this.justFinished = false,
    super.key,
  });

  final AppServices services;
  final DailyResult result;

  /// True right after playing: a good moment for the invite pop-up (E10).
  final bool justFinished;

  @override
  State<DailyResultScreen> createState() => _DailyResultScreenState();
}

class _DailyResultScreenState extends State<DailyResultScreen> {
  final _cardKey = GlobalKey();

  String _text(AppLocalizations l10n) {
    final link = widget.services.config.current?.values['share_url'];
    final result = widget.result;
    return shareText(
      title: l10n.shareTitle(result.number),
      grid: result.grid,
      rankTimeMs: result.rankTimeMs,
      correct: result.correct,
      streakLine: l10n.dayStreak(result.streak.current),
      link: link is String ? link : _fallbackLink,
    );
  }

  Future<void> _copy(AppLocalizations l10n) async {
    final messenger = ScaffoldMessenger.of(context);
    await Clipboard.setData(ClipboardData(text: _text(l10n)));
    messenger.showSnackBar(SnackBar(content: Text(l10n.copied)));
  }

  Future<void> _shareImage(AppLocalizations l10n) async {
    final boundary =
        _cardKey.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await boundary.toImage(pixelRatio: _imagePixelRatio);
    final data = await image.toByteData(format: ui.ImageByteFormat.png);
    await widget.services.share.shareImage(
      data!.buffer.asUint8List(),
      _text(l10n),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final result = widget.result;
    return InviteTrigger(
      services: widget.services,
      moment: InviteMoment.dailyFinished,
      when: widget.justFinished,
      child: Scaffold(
        backgroundColor: AppColors.brandBlue,
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpace.s5,
              vertical: AppSpace.s6,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                BlueTopBar(title: l10n.dailyPuzzleNumber(result.number)),
                const SizedBox(height: AppSpace.s4),
                RepaintBoundary(
                  key: _cardKey,
                  child: ShareCard(result: result),
                ),
                const SizedBox(height: AppSpace.s4),
                _actions(l10n),
                const SizedBox(height: AppSpace.s4),
                Expanded(child: _board()),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _actions(AppLocalizations l10n) {
    return Row(
      children: [
        Expanded(
          flex: 2,
          child: Material(
            color: AppColors.rewardOrange,
            borderRadius: BorderRadius.circular(AppRadius.button),
            child: InkWell(
              key: const Key('share'),
              onTap: () {
                widget.services.analytics.track('share');
                widget.services.share.shareText(_text(l10n));
              },
              borderRadius: BorderRadius.circular(AppRadius.button),
              child: SizedBox(
                height: 52,
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    const StrokeIcon(
                      AppIcons.share,
                      size: 20,
                      color: AppColors.ink,
                    ),
                    const SizedBox(width: AppSpace.s2),
                    Text(l10n.share, style: AppText.shareLabel),
                  ],
                ),
              ),
            ),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: _iconAction(AppIcons.copy, l10n.copyResult, () => _copy(l10n)),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: _iconAction(
            AppIcons.image,
            l10n.shareImage,
            () => _shareImage(l10n),
          ),
        ),
      ],
    );
  }

  Widget _iconAction(IconDraw icon, String label, VoidCallback onTap) {
    return Semantics(
      button: true,
      label: label,
      onTap: withTap(onTap),
      excludeSemantics: true,
      child: Material(
        color: const Color(0x29FFFFFF),
        borderRadius: BorderRadius.circular(AppRadius.button),
        child: InkWell(
          onTap: withTap(onTap),
          borderRadius: BorderRadius.circular(AppRadius.button),
          child: SizedBox(
            height: 52,
            child: Center(
              child: StrokeIcon(icon, size: 20, color: Colors.white),
            ),
          ),
        ),
      ),
    );
  }

  Widget _board() {
    return Container(
      padding: const EdgeInsets.all(AppSpace.s4),
      decoration: BoxDecoration(
        color: AppColors.surfaceCard,
        borderRadius: BorderRadius.circular(24),
      ),
      child: LeaderboardPanel(services: widget.services, board: 'daily'),
    );
  }
}

/// The grid card. It is also what the share image shows.
class ShareCard extends StatelessWidget {
  const ShareCard({required this.result, super.key});

  final DailyResult result;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Container(
      padding: const EdgeInsets.all(22),
      decoration: BoxDecoration(
        color: AppColors.surfaceCard,
        borderRadius: BorderRadius.circular(28),
      ),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const StrokeIcon(
                AppIcons.globe,
                size: 22,
                color: AppColors.brandBlue,
              ),
              const SizedBox(width: AppSpace.s2),
              Text(AppLocalizations.of(context).shareTitle(result.number), style: AppText.shareTitle),
            ],
          ),
          const SizedBox(height: 14),
          SizedBox(
            width: _gridWidth,
            child: ShareGrid(grid: result.grid),
          ),
          const SizedBox(height: 14),
          _stats(l10n),
          const SizedBox(height: 14),
          Text(l10n.safeToShare, style: AppText.caption),
        ],
      ),
    );
  }

  Widget _stats(AppLocalizations l10n) {
    final dot = Padding(
      padding: const EdgeInsets.symmetric(horizontal: AppSpace.s4),
      child: Text(
        '·',
        style: AppText.shareStat.copyWith(color: AppColors.gridWrong),
      ),
    );
    return FittedBox(
      fit: BoxFit.scaleDown,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(formatClock(result.rankTimeMs), style: AppText.shareStat),
          dot,
          Text(
            '${result.correct} / ${result.grid.length}',
            style: AppText.shareStat,
          ),
          dot,
          Text(
            l10n.dayStreak(result.streak.current),
            style: AppText.shareStat.copyWith(color: AppColors.cashOutOrange),
          ),
        ],
      ),
    );
  }
}

/// Green with a check, yellow with a dot, plain grey: readable without colour.
class ShareGrid extends StatelessWidget {
  const ShareGrid({required this.grid, super.key});

  final List<String> grid;

  @override
  Widget build(BuildContext context) {
    final rows = <List<String>>[];
    for (var start = 0; start < grid.length; start += _perRow) {
      final end = start + _perRow < grid.length ? start + _perRow : grid.length;
      rows.add(grid.sublist(start, end));
    }
    return Column(
      children: [
        for (var row = 0; row < rows.length; row += 1) ...[
          if (row > 0) const SizedBox(height: _gridGap),
          Row(
            children: [
              for (var index = 0; index < rows[row].length; index += 1) ...[
                if (index > 0) const SizedBox(width: _gridGap),
                Expanded(child: _square(rows[row][index])),
              ],
            ],
          ),
        ],
      ],
    );
  }

  Widget _square(String mark) {
    final color = switch (mark) {
      'fast' => AppColors.gridFast,
      'slow' => AppColors.gridSlow,
      _ => AppColors.gridWrong,
    };
    return Container(
      height: 40,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(8),
      ),
      child: switch (mark) {
        'fast' => const StrokeIcon(
          AppIcons.check,
          size: 20,
          color: Colors.white,
          strokeWidth: 3,
        ),
        'slow' => Container(
          width: 10,
          height: 10,
          decoration: const BoxDecoration(
            color: AppColors.ink,
            shape: BoxShape.circle,
          ),
        ),
        _ => null,
      },
    );
  }
}
