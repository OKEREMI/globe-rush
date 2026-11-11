import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../core/settings/app_settings.dart';
import '../../../core/theme/app_theme.dart';
import '../../../l10n/generated/app_localizations.dart';
import '../engine/generators.dart' show Cell, Json, cellsOf, rotateCells;
import '../puzzle_palette.dart';
import 'puzzle_shapes.dart';

typedef MoveCallback = void Function(Json answer);

const _white = Colors.white;
const _optionRadius = 18.0;
const _gridGap = 10.0;

/// A puzzle can pulse one option as a wordless first-round hint.
class HintPulse extends StatefulWidget {
  const HintPulse({required this.active, required this.child, super.key});

  final bool active;
  final Widget child;

  @override
  State<HintPulse> createState() => _HintPulseState();
}

class _HintPulseState extends State<HintPulse>
    with SingleTickerProviderStateMixin {
  late final AnimationController _pulse = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 800),
    lowerBound: 0.94,
    upperBound: 1.06,
  );

  @override
  void initState() {
    super.initState();
    if (widget.active) _pulse.repeat(reverse: true);
  }

  @override
  void didUpdateWidget(HintPulse old) {
    super.didUpdateWidget(old);
    if (!widget.active) _pulse.stop();
  }

  @override
  void dispose() {
    _pulse.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // Calm mode has no pulsing: the hint simply stays still.
    if (!widget.active || SettingsScope.calmOf(context)) return widget.child;
    return ScaleTransition(scale: _pulse, child: widget.child);
  }
}

class _OptionButton extends StatelessWidget {
  const _OptionButton({
    required this.child,
    required this.onTap,
    required this.height,
    required this.number,
    this.selected = false,
  });

  final Widget child;
  final VoidCallback? onTap;
  final double height;
  final bool selected;

  /// 1-based, for screen readers ("Answer option 2"); the picture has no words.
  final int number;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      selected: selected,
      label: AppLocalizations.of(context).answerOption(number),
      onTap: onTap,
      excludeSemantics: true,
      child: _material(),
    );
  }

  Widget _material() {
    return Material(
      color: _white,
      borderRadius: BorderRadius.circular(_optionRadius),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(_optionRadius),
        child: Container(
          height: height,
          alignment: Alignment.center,
          decoration: selected
              ? BoxDecoration(
                  border: Border.all(color: AppColors.rewardOrange, width: 4),
                  borderRadius: BorderRadius.circular(_optionRadius),
                )
              : null,
          child: child,
        ),
      ),
    );
  }
}

class _GapTile extends StatelessWidget {
  const _GapTile({required this.height});

  final double height;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: height,
      child: CustomPaint(
        painter: const DashedBorderPainter(radius: _optionRadius),
        child: Center(
          child: Text(
            '?',
            style: AppText.title.copyWith(fontSize: 40, color: _white),
          ),
        ),
      ),
    );
  }
}

class DashedBorderPainter extends CustomPainter {
  const DashedBorderPainter({
    required this.radius,
    this.strokeWidth = 3,
    this.dash = 9,
    this.gap = 6,
    this.color = const Color(0x80FFFFFF),
  });

  final double radius;
  final Color color;
  final double strokeWidth;
  final double dash;
  final double gap;

  @override
  void paint(Canvas canvas, Size size) {
    final path = Path()
      ..addRRect(
        RRect.fromRectAndRadius(
          (Offset.zero & size).deflate(1.5),
          Radius.circular(radius),
        ),
      );
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth;
    for (final metric in path.computeMetrics()) {
      var distance = 0.0;
      while (distance < metric.length) {
        canvas.drawPath(metric.extractPath(distance, distance + dash), paint);
        distance += dash + gap;
      }
    }
  }

  @override
  bool shouldRepaint(DashedBorderPainter old) => false;
}

/// Exposes the current answer index to tests; renders its child unchanged.
class WhatComesNextHolder extends StatelessWidget {
  const WhatComesNextHolder({
    required this.answer,
    required this.child,
    super.key,
  });

  final int answer;
  final Widget child;

  @override
  Widget build(BuildContext context) => child;
}

/// Tiles in rows of three, ending in the gap, with answers below.
class WhatComesNextView extends StatelessWidget {
  const WhatComesNextView({
    required this.item,
    required this.onAnswer,
    required this.hint,
    super.key,
  });

  final Json item;
  final MoveCallback? onAnswer;
  final bool hint;

  @override
  Widget build(BuildContext context) {
    final tiles = (item['tiles'] as List).cast<Json>();
    final options = (item['options'] as List).cast<Json>();
    final answer = item['answer'] as int;
    final cells = <Widget>[
      for (final tile in tiles) _shownTile(tile),
      const _GapTile(height: 92),
    ];
    final content = Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        LayoutBuilder(
          builder: (context, constraints) {
            final width = (constraints.maxWidth - _gridGap * 2) / 3;
            return Wrap(
              spacing: _gridGap,
              runSpacing: _gridGap,
              children: [
                for (final cell in cells) SizedBox(width: width, child: cell),
              ],
            );
          },
        ),
        const SizedBox(height: 40),
        Row(
          children: [
            for (var index = 0; index < options.length; index += 1) ...[
              if (index > 0) const SizedBox(width: _gridGap),
              Expanded(
                child: HintPulse(
                  active: hint && index == answer,
                  child: _OptionButton(
                    number: index + 1,
                    height: 76,
                    onTap: onAnswer == null
                        ? null
                        : () => onAnswer!({'choice': index}),
                    child: TileGlyph(
                      tile: options[index],
                      color:
                          PuzzlePalette.onWhite[options[index]['color'] as int],
                      box: 36,
                    ),
                  ),
                ),
              ),
            ],
          ],
        ),
      ],
    );
    return WhatComesNextHolder(answer: answer, child: content);
  }

  Widget _shownTile(Json tile) {
    return Container(
      height: 92,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: PuzzlePalette.navyTile,
        borderRadius: BorderRadius.circular(_optionRadius),
      ),
      child: TileGlyph(
        tile: tile,
        color: PuzzlePalette.onNavy[tile['color'] as int],
        box: 44,
      ),
    );
  }
}

class _Dots extends StatelessWidget {
  const _Dots(this.count, {required this.color});

  final int count;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 40,
      child: Wrap(
        alignment: WrapAlignment.center,
        spacing: 4,
        runSpacing: 4,
        children: [
          for (var i = 0; i < count; i += 1)
            Container(
              width: 10,
              height: 10,
              decoration: BoxDecoration(color: color, shape: BoxShape.circle),
            ),
        ],
      ),
    );
  }
}

/// Two pans on a beam. Filling every slot answers the item.
class NumberBalanceView extends StatefulWidget {
  const NumberBalanceView({
    required this.item,
    required this.onAnswer,
    required this.hint,
    required this.tilted,
    super.key,
  });

  final Json item;
  final MoveCallback? onAnswer;
  final bool hint;
  final bool tilted;

  @override
  State<NumberBalanceView> createState() => _NumberBalanceViewState();
}

class _NumberBalanceViewState extends State<NumberBalanceView> {
  final List<int> _placed = [];

  Json get item => widget.item;
  List<int> get _tray => (item['tray'] as List).cast<int>();
  bool get _dots => item['display'] == 'dots';

  void _tapTile(int index) {
    if (widget.onAnswer == null) return;
    setState(() => _placed.add(index));
    if (_placed.length == item['slots']) {
      widget.onAnswer!({'placed': List<int>.of(_placed)});
    }
  }

  void _tapSlot(int slot) {
    if (widget.onAnswer == null || slot >= _placed.length) return;
    setState(() => _placed.removeAt(slot));
  }

  Widget _value(int value, Color color, double fontSize) {
    if (_dots) return _Dots(value, color: color);
    return Text(
      '$value',
      style: AppText.title.copyWith(fontSize: fontSize, color: color),
    );
  }

  @override
  Widget build(BuildContext context) {
    final answer = (item['answer'] as List).cast<int>();
    final nextHint = _placed.length < answer.length
        ? answer[_placed.length]
        : -1;
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        AnimatedRotation(
          turns: widget.tilted && !SettingsScope.calmOf(context) ? 0.012 : 0,
          duration: const Duration(milliseconds: 200),
          child: _beam(),
        ),
        const SizedBox(height: 40),
        SizedBox(
          width: _tray.length > 4 ? 248 : 344,
          child: Wrap(
            spacing: _gridGap,
            runSpacing: _gridGap,
            alignment: WrapAlignment.center,
            children: [
              for (var index = 0; index < _tray.length; index += 1)
                SizedBox(
                  width: 76,
                  child: HintPulse(
                    active: widget.hint && index == nextHint,
                    child: _OptionButton(
                      number: index + 1,
                      height: 76,
                      onTap: _placed.contains(index) || widget.onAnswer == null
                          ? null
                          : () => _tapTile(index),
                      child: Opacity(
                        opacity: _placed.contains(index) ? 0.2 : 1,
                        child: _value(_tray[index], AppColors.ink, 28),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _beam() {
    return Column(
      children: [
        Row(
          children: [
            Expanded(child: _pan(_leftSide())),
            const SizedBox(width: 12),
            SizedBox(
              width: 88,
              child: _pan([_value(item['right'] as int, _white, 34)]),
            ),
          ],
        ),
        Container(
          height: 6,
          margin: const EdgeInsets.symmetric(vertical: 8),
          color: _white,
        ),
        CustomPaint(size: const Size(40, 34), painter: const _PivotPainter()),
      ],
    );
  }

  Widget _pan(List<Widget> children) {
    return Container(
      constraints: const BoxConstraints(minHeight: 112),
      padding: const EdgeInsets.all(8),
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: PuzzlePalette.navyTile,
        borderRadius: BorderRadius.circular(_optionRadius),
      ),
      child: Wrap(
        alignment: WrapAlignment.center,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 4,
        runSpacing: 4,
        children: children,
      ),
    );
  }

  List<Widget> _leftSide() {
    final left = item['left'] as List;
    final ops = (item['ops'] as List).cast<String>();
    final parts = <Widget>[];
    var slot = 0;
    for (var index = 0; index < left.length; index += 1) {
      if (index > 0) parts.add(_operator(ops[index - 1]));
      final value = left[index];
      parts.add(
        value == null ? _slot(slot++) : _value(value as int, _white, 30),
      );
    }
    return parts;
  }

  Widget _operator(String op) {
    const symbols = {'+': '+', '-': '−', '*': '×'};
    return Text(
      symbols[op]!,
      style: AppText.title.copyWith(color: _white, fontSize: 26),
    );
  }

  Widget _slot(int slot) {
    final filled = slot < _placed.length;
    return GestureDetector(
      onTap: () => _tapSlot(slot),
      child: SizedBox(
        width: 56,
        height: 56,
        child: CustomPaint(
          painter: const DashedBorderPainter(radius: 12),
          child: Center(
            child: filled
                ? _value(_tray[_placed[slot]], _white, 26)
                : const SizedBox.shrink(),
          ),
        ),
      ),
    );
  }
}

class _PivotPainter extends CustomPainter {
  const _PivotPainter();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawPath(
      Path()
        ..moveTo(size.width / 2, 0)
        ..lineTo(size.width, size.height)
        ..lineTo(0, size.height)
        ..close(),
      Paint()..color = _white,
    );
  }

  @override
  bool shouldRepaint(_PivotPainter old) => false;
}

/// The board with its gap, and the pieces to choose from.
class RotateFitView extends StatefulWidget {
  const RotateFitView({
    required this.item,
    required this.onAnswer,
    required this.hint,
    super.key,
  });

  final Json item;
  final MoveCallback? onAnswer;
  final bool hint;

  @override
  State<RotateFitView> createState() => _RotateFitViewState();
}

class _RotateFitViewState extends State<RotateFitView> {
  late final List<int> _rotations = List.filled(
    (widget.item['options'] as List).length,
    0,
  );
  final List<int> _placed = [];
  int? _selected;

  Json get item => widget.item;
  bool get _playerRotates => item['player_rotates'] == true;
  List<Json> get _options => (item['options'] as List).cast<Json>();

  void _tapOption(int index) {
    if (widget.onAnswer == null || _placed.contains(index)) return;
    if (!_playerRotates) {
      widget.onAnswer!({
        'pieces': [
          {'option': index, 'rotations': 0},
        ],
      });
      return;
    }
    setState(() {
      if (_selected == index) _rotations[index] += 1;
      _selected = index;
    });
  }

  void _tapGap() {
    final selected = _selected;
    if (widget.onAnswer == null || selected == null) return;
    setState(() {
      _placed.add(selected);
      _selected = null;
    });
    if (_placed.length == (item['answer'] as List).length) {
      widget.onAnswer!({
        'pieces': [
          for (final option in _placed)
            {'option': option, 'rotations': _rotations[option]},
        ],
      });
    }
  }

  List<Cell> _shownCells(int index) {
    final option = _options[index];
    return rotateCells(
      cellsOf(option),
      (option['rotation'] as int) + _rotations[index],
    );
  }

  @override
  Widget build(BuildContext context) {
    final answer = (item['answer'] as List).cast<int>();
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        GestureDetector(
          key: const Key('rotate-board'),
          onTap: _tapGap,
          child: AspectRatio(
            aspectRatio: 1.35,
            child: Center(
              child: AspectRatio(
                aspectRatio: 1,
                child: CustomPaint(
                  painter: _BoardPainter(item, _placed.length),
                ),
              ),
            ),
          ),
        ),
        const SizedBox(height: 40),
        Row(
          children: [
            for (var index = 0; index < _options.length; index += 1) ...[
              if (index > 0) const SizedBox(width: _gridGap),
              Expanded(
                child: HintPulse(
                  active: widget.hint && index == answer.first,
                  child: _OptionButton(
                    number: index + 1,
                    height: 84,
                    selected: _selected == index,
                    onTap: _placed.contains(index) || widget.onAnswer == null
                        ? null
                        : () => _tapOption(index),
                    child: Opacity(
                      opacity: _placed.contains(index) ? 0.15 : 1,
                      child: PieceGlyph(
                        cells: _shownCells(index),
                        color: AppColors.ink,
                        cell: _optionCell(index),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ],
        ),
      ],
    );
  }

  double _optionCell(int index) {
    final cells = _shownCells(index);
    final extent = cells.expand((c) => [c[0] + 1, c[1] + 1]).reduce(math.max);
    return extent >= 4 ? 13 : 17;
  }
}

class _BoardPainter extends CustomPainter {
  const _BoardPainter(this.item, this.placed);

  final Json item;
  final int placed;

  @override
  void paint(Canvas canvas, Size size) {
    final grid = item['grid'] as int;
    final cell = size.width / grid;
    final gap = [for (final c in item['gap'] as List) (c as List).cast<int>()];
    final solid = Paint()..color = PuzzlePalette.onNavy[1];
    final hole = Paint()..color = PuzzlePalette.navyTile;
    final edge = Paint()
      ..color = const Color(0x80FFFFFF)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2;
    for (var y = 0; y < grid; y += 1) {
      for (var x = 0; x < grid; x += 1) {
        final isGap = gap.any((c) => c[0] == x && c[1] == y);
        final rect = RRect.fromRectAndRadius(
          Rect.fromLTWH(x * cell + 2, y * cell + 2, cell - 4, cell - 4),
          Radius.circular(cell * 0.14),
        );
        canvas.drawRRect(rect, isGap ? hole : solid);
        if (isGap) canvas.drawRRect(rect, edge);
      }
    }
  }

  @override
  bool shouldRepaint(_BoardPainter old) =>
      old.item != item || old.placed != placed;
}
