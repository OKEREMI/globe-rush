import 'dart:async';

import '../../core/audio/game_sounds.dart';
import 'package:flutter/material.dart';

import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../rounds/views/puzzle_shapes.dart';
import '../rounds/views/puzzle_views.dart';
import 'daily_repository.dart';

/// The hero card from Main.png. A null [today] means it couldn't be loaded.
class DailyCard extends StatelessWidget {
  const DailyCard({
    required this.today,
    required this.onPlay,
    required this.onCountdownEnd,
    super.key,
  });

  final DailyToday? today;
  final VoidCallback onPlay;
  final VoidCallback onCountdownEnd;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final today = this.today;
    return Container(
      padding: const EdgeInsets.all(AppSpace.s5),
      decoration: BoxDecoration(
        color: today == null ? AppColors.inkMuted : AppColors.brandBlue,
        borderRadius: BorderRadius.circular(24),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _header(l10n, today),
          const SizedBox(height: 14),
          const _SampleTiles(),
          const SizedBox(height: 14),
          _button(l10n, today),
          const SizedBox(height: 14),
          Text(
            _caption(l10n, today),
            textAlign: TextAlign.center,
            style: AppText.cardNote,
          ),
        ],
      ),
    );
  }

  String _caption(AppLocalizations l10n, DailyToday? today) {
    if (today == null) return l10n.networkError;
    return today.status == 'available' || today.status == 'in_progress'
        ? l10n.dailySamePuzzle
        : l10n.dailyDone;
  }

  Widget _header(AppLocalizations l10n, DailyToday? today) {
    return Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(l10n.dailyOverline, style: AppText.overlineOnBlue),
              const SizedBox(height: 2),
              Text(
                today == null ? l10n.dailyTitle : l10n.puzzleNumber(today.number),
                style: AppText.cardTitleOnBlue,
              ),
            ],
          ),
        ),
        if (today != null)
          _Countdown(
            key: ValueKey(today.date),
            seconds: today.secondsToReset,
            onEnd: onCountdownEnd,
          ),
      ],
    );
  }

  Widget _button(AppLocalizations l10n, DailyToday? today) {
    final label = switch (today?.status) {
      'in_progress' => l10n.dailyContinue,
      'finished' => l10n.dailySeeResult,
      _ => l10n.dailyPlay,
    };
    final blocked = today == null || today.status == 'rejected' || today.status == 'expired';
    return Material(
      color: Colors.white.withValues(alpha: blocked ? 0.5 : 1),
      borderRadius: BorderRadius.circular(AppRadius.md),
      child: InkWell(
        key: const Key('daily-play'),
        onTap: withTap(blocked ? null : onPlay),
        borderRadius: BorderRadius.circular(AppRadius.md),
        child: Container(
          height: 48,
          alignment: Alignment.center,
          child: Text(label, style: AppText.cardButton),
        ),
      ),
    );
  }
}

class _SampleTiles extends StatelessWidget {
  const _SampleTiles();

  static const _tileColor = Color(0x24FFFFFF);

  Widget _tile(int shape, Color color) {
    return Expanded(
      child: Container(
        height: 52,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: _tileColor, borderRadius: BorderRadius.circular(12)),
        child: TileGlyph(
          tile: {'shape': shape, 'rotation': 0, 'size': 1, 'count': 1},
          color: color,
          box: 24,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        _tile(0, AppColors.puzzleYellow),
        const SizedBox(width: AppSpace.s2),
        _tile(3, Colors.white),
        const SizedBox(width: AppSpace.s2),
        _tile(2, AppColors.puzzleMint),
        const SizedBox(width: AppSpace.s2),
        Expanded(
          child: SizedBox(
            height: 52,
            child: CustomPaint(
              painter: const DashedBorderPainter(radius: 12, strokeWidth: 2),
              child: Center(
                child: Text('?', style: AppText.cardTitleOnBlue.copyWith(fontSize: 22)),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _Countdown extends StatefulWidget {
  const _Countdown({required this.seconds, required this.onEnd, super.key});

  final int seconds;
  final VoidCallback onEnd;

  @override
  State<_Countdown> createState() => _CountdownState();
}

class _CountdownState extends State<_Countdown> {
  late int _left = widget.seconds;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      setState(() => _left -= 1);
      if (_left <= 0) {
        timer.cancel();
        widget.onEnd();
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  String get _text {
    String two(int value) => value.toString().padLeft(2, '0');
    final left = _left < 0 ? 0 : _left;
    return '${two(left ~/ 3600)}:${two((left % 3600) ~/ 60)}:${two(left % 60)}';
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: const Color(0x29FFFFFF),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const StrokeIcon(AppIcons.clock, size: 14, color: Colors.white),
          const SizedBox(width: 6),
          Text(_text, style: AppText.countdown),
        ],
      ),
    );
  }
}
