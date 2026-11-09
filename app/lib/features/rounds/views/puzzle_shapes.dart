import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../engine/generators.dart' show Cell, Json, arrowShape;

const _sizeFactors = [0.7, 1.0, 1.3];

/// One puzzle tile: a shape, or several, at a given rotation and size.
class TileGlyph extends StatelessWidget {
  const TileGlyph({required this.tile, required this.color, required this.box, super.key});

  final Json tile;
  final Color color;
  final double box;

  @override
  Widget build(BuildContext context) {
    final count = tile['count'] as int;
    final size = box * _sizeFactors[tile['size'] as int];
    if (count == 1) {
      return _single(size);
    }
    final each = (count <= 4 ? box * 0.46 : box * 0.32) * _sizeFactors[tile['size'] as int];
    return SizedBox(
      width: box * 1.7,
      child: Wrap(
        alignment: WrapAlignment.center,
        runAlignment: WrapAlignment.center,
        spacing: box * 0.06,
        runSpacing: box * 0.06,
        children: [for (var i = 0; i < count; i += 1) _single(each)],
      ),
    );
  }

  Widget _single(double size) {
    return SizedBox.square(
      dimension: size,
      child: CustomPaint(
        painter: _ShapePainter(tile['shape'] as int, tile['rotation'] as int, color),
      ),
    );
  }
}

class _ShapePainter extends CustomPainter {
  const _ShapePainter(this.shape, this.rotation, this.color);

  final int shape;
  final int rotation;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width;
    final fill = Paint()
      ..color = color
      ..isAntiAlias = true;
    canvas.translate(s / 2, s / 2);
    canvas.rotate(rotation * math.pi / 2);
    canvas.translate(-s / 2, -s / 2);
    if (shape == arrowShape) {
      _arrow(canvas, s, fill);
    } else {
      _basic(canvas, s, fill);
    }
  }

  void _arrow(Canvas canvas, double s, Paint fill) {
    final stroke = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = s * 0.1
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    final unit = s / 24;
    canvas.drawPath(
      Path()
        ..moveTo(12 * unit, 20 * unit)
        ..lineTo(12 * unit, 5 * unit)
        ..moveTo(5 * unit, 11 * unit)
        ..lineTo(12 * unit, 4 * unit)
        ..lineTo(19 * unit, 11 * unit),
      stroke,
    );
  }

  void _basic(Canvas canvas, double s, Paint fill) {
    final r = s / 2;
    final center = Offset(r, r);
    switch (shape) {
      case 0:
        canvas.drawCircle(center, r * 0.92, fill);
      case 1:
        canvas.drawRRect(
          RRect.fromRectAndRadius(
            Rect.fromCenter(center: center, width: s * 0.84, height: s * 0.84),
            Radius.circular(s * 0.14),
          ),
          fill,
        );
      case 2:
        canvas.drawPath(_polygon(center, r, 3, -math.pi / 2), fill);
      case 3:
        canvas.drawPath(_polygon(center, r, 4, -math.pi / 2), fill);
      case 4:
        canvas.drawPath(_star(center, r), fill);
      case 5:
        canvas.drawPath(_polygon(center, r * 0.96, 6, 0), fill);
      case 6:
        final arm = s * 0.3;
        canvas.drawRRect(
          RRect.fromRectAndRadius(
            Rect.fromCenter(center: center, width: s * 0.92, height: arm),
            Radius.circular(arm * 0.3),
          ),
          fill,
        );
        canvas.drawRRect(
          RRect.fromRectAndRadius(
            Rect.fromCenter(center: center, width: arm, height: s * 0.92),
            Radius.circular(arm * 0.3),
          ),
          fill,
        );
      default:
        canvas.drawCircle(
          center,
          r * 0.72,
          Paint()
            ..color = color
            ..style = PaintingStyle.stroke
            ..strokeWidth = s * 0.2,
        );
    }
  }

  Path _polygon(Offset center, double radius, int sides, double start) {
    final path = Path();
    for (var i = 0; i < sides; i += 1) {
      final angle = start + i * 2 * math.pi / sides;
      final point = center + Offset(math.cos(angle), math.sin(angle)) * radius;
      i == 0 ? path.moveTo(point.dx, point.dy) : path.lineTo(point.dx, point.dy);
    }
    return path..close();
  }

  Path _star(Offset center, double radius) {
    final path = Path();
    for (var i = 0; i < 10; i += 1) {
      final angle = -math.pi / 2 + i * math.pi / 5;
      final length = i.isEven ? radius : radius * 0.46;
      final point = center + Offset(math.cos(angle), math.sin(angle)) * length;
      i == 0 ? path.moveTo(point.dx, point.dy) : path.lineTo(point.dx, point.dy);
    }
    return path..close();
  }

  @override
  bool shouldRepaint(_ShapePainter old) {
    return old.shape != shape || old.rotation != rotation || old.color != color;
  }
}

/// A piece made of grid squares, for Rotate & Fit.
class PieceGlyph extends StatelessWidget {
  const PieceGlyph({required this.cells, required this.color, required this.cell, super.key});

  final List<Cell> cells;
  final Color color;
  final double cell;

  @override
  Widget build(BuildContext context) {
    final width = cells.map((c) => c[0]).reduce(math.max) + 1;
    final height = cells.map((c) => c[1]).reduce(math.max) + 1;
    return SizedBox(
      width: width * cell,
      height: height * cell,
      child: CustomPaint(painter: _PiecePainter(cells, color, cell)),
    );
  }
}

class _PiecePainter extends CustomPainter {
  const _PiecePainter(this.cells, this.color, this.cell);

  final List<Cell> cells;
  final Color color;
  final double cell;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..color = color;
    for (final c in cells) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTWH(c[0] * cell + 1, c[1] * cell + 1, cell - 2, cell - 2),
          Radius.circular(cell * 0.18),
        ),
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(_PiecePainter old) => old.cells != cells || old.color != color;
}
