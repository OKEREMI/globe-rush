import 'package:flutter/material.dart';

import '../../core/audio/game_sounds.dart';
import '../../core/platform/game_audio.dart';
import '../../core/app_services.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../rounds/puzzle_palette.dart';
import '../rounds/views/puzzle_shapes.dart';
import '../rounds/views/puzzle_views.dart';

const _stepCount = 3;

/// Screen 4, from Tutorial.png. Each step demonstrates one puzzle type.
class TutorialScreen extends StatefulWidget {
  const TutorialScreen({required this.services, required this.onDone, this.initialStep = 0, super.key});

  final AppServices services;
  final VoidCallback onDone;
  final int initialStep;

  @override
  State<TutorialScreen> createState() => _TutorialScreenState();
}

class _TutorialScreenState extends State<TutorialScreen> with PlaysMusic {
  @override
  MusicTrack get musicTrack => MusicTrack.home;

  late int _step = widget.initialStep;

  Future<void> _finish() async {
    await widget.services.settings.markTutorialSeen();
    widget.services.analytics.track('tutorial_finish');
    widget.onDone();
  }

  void _next() {
    if (_step == _stepCount - 1) {
      _finish();
    } else {
      setState(() => _step += 1);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final (title, body, note) = switch (_step) {
      0 => (l10n.tutorialTitle1, l10n.tutorialBody1, l10n.tutorialNote1),
      1 => (l10n.tutorialTitle2, l10n.tutorialBody2, l10n.tutorialNote2),
      _ => (l10n.tutorialTitle3, l10n.tutorialBody3, l10n.tutorialNote3),
    };
    return Scaffold(
      backgroundColor: AppColors.playNavy,
      body: SafeArea(
        child: CustomScrollView(
          slivers: [
            SliverFillRemaining(
              hasScrollBody: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _topRow(l10n),
                    const SizedBox(height: 18),
                    Text(
                      l10n.tutorialStep(_step + 1, _stepCount),
                      style: AppText.overlineOnNavy,
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: AppSpace.s2),
                    Text(
                      title,
                      textAlign: TextAlign.center,
                      style: AppText.title.copyWith(color: Colors.white),
                    ),
                    const SizedBox(height: AppSpace.s2),
                    Center(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 290),
                        child: Text(
                          body,
                          textAlign: TextAlign.center,
                          style: AppText.mutedBody.copyWith(color: AppColors.onNavyMuted),
                        ),
                      ),
                    ),
                    const Spacer(),
                    const SizedBox(height: 22),
                    MediaQuery.withNoTextScaling(child: _demo()),
                    const SizedBox(height: 34),
                    _noteRow(note),
                    const Spacer(),
                    const SizedBox(height: 22),
                    FilledButton(
                      key: const Key('tutorial-next'),
                      style: FilledButton.styleFrom(
                        backgroundColor: Colors.white,
                        foregroundColor: AppColors.playNavy,
                      ),
                      onPressed: withTap(_next),
                      child: Text(
                        _step == _stepCount - 1 ? l10n.startPlaying : l10n.next,
                        style: AppText.button.copyWith(color: AppColors.playNavy),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _topRow(AppLocalizations l10n) {
    return Row(
      children: [
        for (var index = 0; index < _stepCount; index += 1)
          Container(
            width: index == _step ? 28 : 10,
            height: 10,
            margin: EdgeInsets.only(left: index == 0 ? 0 : 6),
            decoration: BoxDecoration(
              color: index == _step ? Colors.white : const Color(0x40FFFFFF),
              borderRadius: BorderRadius.circular(5),
            ),
          ),
        const Spacer(),
        TextButton(
          key: const Key('tutorial-skip'),
          onPressed: withTap(_finish),
          style: TextButton.styleFrom(minimumSize: const Size(44, 44)),
          child: Text(
            l10n.skip,
            style: AppText.secondaryButton.copyWith(color: AppColors.onNavyMuted),
          ),
        ),
      ],
    );
  }

  Widget _noteRow(String note) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const StrokeIcon(AppIcons.check, size: 20, color: AppColors.puzzleMint, strokeWidth: 2.4),
        const SizedBox(width: AppSpace.s2),
        Flexible(
          child: Text(
            note,
            textAlign: TextAlign.center,
            style: AppText.rowName.copyWith(color: AppColors.puzzleMint),
          ),
        ),
      ],
    );
  }

  Widget _demo() {
    return switch (_step) {
      0 => const _PatternDemo(),
      1 => const _BalanceDemo(),
      _ => const _RotateDemo(),
    };
  }
}

class _Tile extends StatelessWidget {
  const _Tile({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 84,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: PuzzlePalette.navyTile,
        borderRadius: BorderRadius.circular(18),
      ),
      child: child,
    );
  }
}

class _Gap extends StatelessWidget {
  const _Gap();

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 84,
      child: CustomPaint(
        painter: const DashedBorderPainter(radius: 18),
        child: Center(
          child: Text('?', style: AppText.title.copyWith(fontSize: 36, color: Colors.white)),
        ),
      ),
    );
  }
}

/// A white answer tile; the right one pulses and wears a mint outline.
class _Answer extends StatelessWidget {
  const _Answer({required this.child, this.right = false});

  final Widget child;
  final bool right;

  @override
  Widget build(BuildContext context) {
    return HintPulse(
      active: right,
      child: Container(
        height: 80,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(18),
          boxShadow: right
              ? const [BoxShadow(color: AppColors.puzzleMint, spreadRadius: 4)]
              : null,
        ),
        child: child,
      ),
    );
  }
}

Widget _rowOf(List<Widget> children) {
  return Row(
    children: [
      for (var index = 0; index < children.length; index += 1) ...[
        if (index > 0) const SizedBox(width: 10),
        Expanded(child: children[index]),
      ],
    ],
  );
}

class _PatternDemo extends StatelessWidget {
  const _PatternDemo();

  Widget _dot(double size, Color color) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(color: color, shape: BoxShape.circle),
    );
  }

  @override
  Widget build(BuildContext context) {
    final light = PuzzlePalette.onNavy[0];
    final dark = PuzzlePalette.onWhite[0];
    return Column(
      children: [
        _rowOf([
          _Tile(child: _dot(28, light)),
          _Tile(child: _dot(40, light)),
          _Tile(child: _dot(52, light)),
          const _Gap(),
        ]),
        const SizedBox(height: 34),
        _rowOf([
          _Answer(child: _dot(30, dark)),
          _Answer(right: true, child: _dot(62, dark)),
          _Answer(
            child: Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(color: dark, borderRadius: BorderRadius.circular(8)),
            ),
          ),
        ]),
      ],
    );
  }
}

class _BalanceDemo extends StatelessWidget {
  const _BalanceDemo();

  Widget _number(String text, Color color, double size) {
    return Text(text, style: AppText.title.copyWith(fontSize: size, color: color));
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Row(
          children: [
            Expanded(
              child: _Tile(
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    _number('3', Colors.white, 34),
                    const SizedBox(width: 8),
                    _number('+', AppColors.starGold, 30),
                    const SizedBox(width: 8),
                    const SizedBox(
                      width: 56,
                      height: 56,
                      child: CustomPaint(painter: DashedBorderPainter(radius: 12)),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(width: 12),
            SizedBox(width: 88, child: _Tile(child: _number('7', Colors.white, 34))),
          ],
        ),
        const SizedBox(height: 34),
        _rowOf([
          _Answer(child: _number('3', AppColors.ink, 28)),
          _Answer(right: true, child: _number('4', AppColors.ink, 28)),
          _Answer(child: _number('5', AppColors.ink, 28)),
        ]),
      ],
    );
  }
}

class _RotateDemo extends StatelessWidget {
  const _RotateDemo();

  static const _piece = <List<int>>[
    [0, 0],
    [0, 1],
    [1, 1],
  ];

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        SizedBox.square(
          dimension: 150,
          child: GridView.count(
            crossAxisCount: 3,
            crossAxisSpacing: 4,
            mainAxisSpacing: 4,
            physics: const NeverScrollableScrollPhysics(),
            children: [
              for (var i = 0; i < 9; i += 1)
                Container(
                  decoration: BoxDecoration(
                    color: const {4, 7, 8}.contains(i)
                        ? PuzzlePalette.navyTile
                        : PuzzlePalette.onNavy[1],
                    borderRadius: BorderRadius.circular(8),
                    border: const {4, 7, 8}.contains(i)
                        ? Border.all(color: const Color(0x80FFFFFF), width: 2)
                        : null,
                  ),
                ),
            ],
          ),
        ),
        const SizedBox(height: 34),
        _rowOf([
          const _Answer(
            child: PieceGlyph(
              cells: [
                [0, 0],
                [0, 1],
                [0, 2],
              ],
              color: AppColors.ink,
              cell: 16,
            ),
          ),
          const _Answer(
            right: true,
            child: PieceGlyph(cells: _piece, color: AppColors.ink, cell: 20),
          ),
          const _Answer(
            child: PieceGlyph(
              cells: [
                [0, 0],
                [1, 0],
                [2, 0],
                [1, 1],
              ],
              color: AppColors.ink,
              cell: 16,
            ),
          ),
        ]),
      ],
    );
  }
}
