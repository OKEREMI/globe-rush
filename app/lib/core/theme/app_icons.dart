import 'package:flutter/widgets.dart';

typedef IconDraw = void Function(Canvas canvas, Paint paint);

/// Stroke icons drawn from the mockups' 24x24 artwork (design README).
class StrokeIcon extends StatelessWidget {
  const StrokeIcon(
    this.draw, {
    required this.size,
    required this.color,
    this.strokeWidth = 2,
    super.key,
  });

  final IconDraw draw;
  final double size;
  final Color color;
  final double strokeWidth;

  @override
  Widget build(BuildContext context) {
    return SizedBox.square(
      dimension: size,
      child: CustomPaint(painter: _StrokePainter(draw, color, strokeWidth)),
    );
  }
}

class _StrokePainter extends CustomPainter {
  const _StrokePainter(this.draw, this.color, this.strokeWidth);

  final IconDraw draw;
  final Color color;
  final double strokeWidth;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 24);
    draw(
      canvas,
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = strokeWidth
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round
        ..isAntiAlias = true,
    );
  }

  @override
  bool shouldRepaint(_StrokePainter old) {
    return old.draw != draw ||
        old.color != color ||
        old.strokeWidth != strokeWidth;
  }
}

void _roundRect(Canvas c, Paint p, double x, double y, double w, double h, double r) {
  c.drawRRect(
    RRect.fromRectAndRadius(Rect.fromLTWH(x, y, w, h), Radius.circular(r)),
    p,
  );
}

void _line(Canvas c, Paint p, double x1, double y1, double x2, double y2) {
  c.drawLine(Offset(x1, y1), Offset(x2, y2), p);
}

void _polyline(Canvas c, Paint p, List<Offset> points, {bool close = false}) {
  c.drawPath(Path()..addPolygon(points, close), p);
}

/// Same artwork as [StrokeIcon], filled solid.
class FilledIcon extends StatelessWidget {
  const FilledIcon(this.draw, {required this.size, required this.color, super.key});

  final IconDraw draw;
  final double size;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return SizedBox.square(
      dimension: size,
      child: CustomPaint(painter: _FilledPainter(draw, color)),
    );
  }
}

class _FilledPainter extends CustomPainter {
  const _FilledPainter(this.draw, this.color);

  final IconDraw draw;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 24);
    draw(
      canvas,
      Paint()
        ..color = color
        ..style = PaintingStyle.fill
        ..isAntiAlias = true,
    );
  }

  @override
  bool shouldRepaint(_FilledPainter old) => old.draw != draw || old.color != color;
}

abstract final class AppIcons {
  static void close(Canvas c, Paint p) {
    _line(c, p, 6, 6, 18, 18);
    _line(c, p, 18, 6, 6, 18);
  }

  static void timer(Canvas c, Paint p) {
    c.drawCircle(const Offset(12, 13), 8, p);
    _polyline(c, p, const [Offset(12, 9), Offset(12, 13), Offset(14, 15)]);
    _line(c, p, 10, 2, 14, 2);
  }

  static void clock(Canvas c, Paint p) {
    c.drawCircle(const Offset(12, 12), 9, p);
    _polyline(c, p, const [Offset(12, 7), Offset(12, 12), Offset(15, 14)]);
  }

  static void share(Canvas c, Paint p) {
    c.drawPath(
      Path()
        ..moveTo(4, 12)
        ..lineTo(4, 19)
        ..arcToPoint(const Offset(5, 20), radius: const Radius.circular(1), clockwise: false)
        ..lineTo(19, 20)
        ..arcToPoint(const Offset(20, 19), radius: const Radius.circular(1), clockwise: false)
        ..lineTo(20, 12),
      p,
    );
    _line(c, p, 12, 3, 12, 15);
    _polyline(c, p, const [Offset(7, 8), Offset(12, 3), Offset(17, 8)]);
  }

  static void copy(Canvas c, Paint p) {
    _roundRect(c, p, 8, 8, 12, 12, 2);
    c.drawPath(
      Path()
        ..moveTo(16, 8)
        ..lineTo(16, 5)
        ..arcToPoint(const Offset(15, 4), radius: const Radius.circular(1), clockwise: false)
        ..lineTo(5, 4)
        ..arcToPoint(const Offset(4, 5), radius: const Radius.circular(1), clockwise: false)
        ..lineTo(4, 15)
        ..arcToPoint(const Offset(5, 16), radius: const Radius.circular(1), clockwise: false)
        ..lineTo(8, 16),
      p,
    );
  }

  static void image(Canvas c, Paint p) {
    _roundRect(c, p, 3, 4, 18, 16, 2);
    c.drawCircle(const Offset(9, 10), 2, p);
    _polyline(c, p, const [Offset(21, 16), Offset(16, 11), Offset(7, 20)]);
  }

  static void home(Canvas c, Paint p) {
    _polyline(c, p, const [
      Offset(3, 11),
      Offset(12, 4),
      Offset(21, 11),
      Offset(21, 21),
      Offset(15, 21),
      Offset(15, 15),
      Offset(9, 15),
      Offset(9, 21),
      Offset(3, 21),
    ], close: true);
  }

  static void playCircle(Canvas c, Paint p) {
    c.drawCircle(const Offset(12, 12), 9, p);
    _polyline(c, p, const [Offset(10, 8), Offset(16, 12), Offset(10, 16)], close: true);
  }

  static void bars(Canvas c, Paint p) {
    _line(c, p, 6, 20, 6, 10);
    _line(c, p, 12, 20, 12, 4);
    _line(c, p, 18, 20, 18, 13);
  }

  static void walletTab(Canvas c, Paint p) {
    _roundRect(c, p, 3, 6, 18, 13, 3);
    _line(c, p, 16, 12, 18, 12);
  }

  static void chevronRight(Canvas c, Paint p) {
    _polyline(c, p, const [Offset(10, 6), Offset(16, 12), Offset(10, 18)]);
  }

  static void flame(Canvas c, Paint p) {
    c.drawPath(
      Path()
        ..moveTo(12, 3)
        ..cubicTo(14, 6, 17, 8, 17, 12)
        ..arcToPoint(const Offset(7, 12), radius: const Radius.circular(5))
        ..cubicTo(7, 10, 8, 9, 9, 8)
        ..cubicTo(9, 10, 10, 11, 11, 11)
        ..cubicTo(11, 8, 10, 6, 12, 3)
        ..close(),
      p,
    );
  }

  static void info(Canvas c, Paint p) {
    c.drawCircle(const Offset(12, 12), 9, p);
    _line(c, p, 12, 8, 12.01, 8);
    _polyline(c, p, const [Offset(11, 12), Offset(12, 12), Offset(12, 16), Offset(13, 16)]);
  }

  static void pencil(Canvas c, Paint p) {
    _polyline(c, p, const [
      Offset(4, 20),
      Offset(8, 20),
      Offset(19, 9),
      Offset(15, 5),
      Offset(4, 16),
    ], close: true);
  }

  static void textSize(Canvas c, Paint p) {
    _polyline(c, p, const [Offset(4, 7), Offset(4, 5), Offset(20, 5), Offset(20, 7)]);
    _line(c, p, 12, 5, 12, 19);
    _line(c, p, 9, 19, 15, 19);
  }

  static void moon(Canvas c, Paint p) {
    c.drawPath(
      Path()
        ..moveTo(12, 3)
        ..arcToPoint(const Offset(21, 12), radius: const Radius.circular(6), clockwise: false)
        ..arcToPoint(const Offset(12, 3), radius: const Radius.circular(9), largeArc: true)
        ..close(),
      p,
    );
  }

  static void speaker(Canvas c, Paint p) {
    _polyline(c, p, const [
      Offset(11, 5),
      Offset(6, 9),
      Offset(3, 9),
      Offset(3, 15),
      Offset(6, 15),
      Offset(11, 19),
    ], close: true);
    c.drawPath(
      Path()
        ..moveTo(15.5, 8.5)
        ..arcToPoint(const Offset(15.5, 15.5), radius: const Radius.circular(5)),
      p,
    );
  }

  /// Search (bank picker).
  static void search(Canvas c, Paint p) {
    c.drawCircle(const Offset(11, 11), 7, p);
    _line(c, p, 16.5, 16.5, 21, 21);
  }

  /// The invite sheet's gift (Referral.png).
  static void gift(Canvas c, Paint p) {
    _roundRect(c, p, 3, 8, 18, 4, 1);
    _roundRect(c, p, 5, 12, 14, 9, 1);
    _line(c, p, 12, 8, 12, 21);
    c.drawPath(
      Path()
        ..moveTo(12, 8)
        ..cubicTo(9, 8, 6.5, 6.2, 8, 4.4)
        ..cubicTo(9.6, 2.6, 12, 4.8, 12, 8)
        ..cubicTo(12, 4.8, 14.4, 2.6, 16, 4.4)
        ..cubicTo(17.5, 6.2, 15, 8, 12, 8),
      p,
    );
  }

  /// A friend joining (Referral.png).
  static void userPlus(Canvas c, Paint p) {
    c.drawCircle(const Offset(9, 7.5), 4, p);
    c.drawPath(
      Path()
        ..moveTo(2.5, 21)
        ..lineTo(2.5, 19)
        ..arcToPoint(const Offset(6.5, 15), radius: const Radius.circular(4))
        ..lineTo(11.5, 15)
        ..arcToPoint(const Offset(15.5, 19), radius: const Radius.circular(4))
        ..lineTo(15.5, 21),
      p,
    );
    _line(c, p, 19, 8, 19, 14);
    _line(c, p, 16, 11, 22, 11);
  }

  static void chat(Canvas c, Paint p) {
    c.drawPath(
      Path()
        ..moveTo(21, 15)
        ..arcToPoint(const Offset(19, 17), radius: const Radius.circular(2))
        ..lineTo(7, 17)
        ..lineTo(3, 21)
        ..lineTo(3, 5)
        ..arcToPoint(const Offset(5, 3), radius: const Radius.circular(2))
        ..lineTo(19, 3)
        ..arcToPoint(const Offset(21, 5), radius: const Radius.circular(2))
        ..close(),
      p,
    );
  }

  /// A speech bubble with a handset, for "Share on WhatsApp".
  static void whatsapp(Canvas c, Paint p) {
    c.drawPath(
      Path()
        ..moveTo(4.6, 17.6)
        ..arcToPoint(const Offset(7.2, 19.9), radius: const Radius.circular(9), largeArc: true)
        ..lineTo(3, 21)
        ..close(),
      p,
    );
    c.drawPath(
      Path()
        ..moveTo(9, 8.5)
        ..cubicTo(9, 11.8, 12, 15, 15.5, 15)
        ..lineTo(16.4, 13.6)
        ..lineTo(14.4, 12.6)
        ..lineTo(13.5, 13.5)
        ..cubicTo(12.4, 13, 11, 11.6, 10.5, 10.5)
        ..lineTo(11.4, 9.6)
        ..lineTo(10.4, 7.6)
        ..close(),
      p,
    );
  }

  static void instagram(Canvas c, Paint p) {
    _roundRect(c, p, 3, 3, 18, 18, 5);
    c.drawCircle(const Offset(12, 12), 4, p);
    c.drawCircle(const Offset(17.5, 6.5), 0.6, p);
  }

  /// Bank transfer (Withdraw.png).
  static void bank(Canvas c, Paint p) {
    _polyline(c, p, const [Offset(2, 9.5), Offset(12, 3.5), Offset(22, 9.5)], close: true);
    _line(c, p, 3, 21, 21, 21);
    for (final x in const [5.0, 9.7, 14.3, 19.0]) {
      _line(c, p, x, 12, x, 18);
    }
  }

  /// Airtime (Withdraw.png).
  static void phone(Canvas c, Paint p) {
    _roundRect(c, p, 6.5, 2, 11, 20, 2.5);
    _line(c, p, 11, 18, 13, 18);
  }

  /// "Checked for safety" (Withdraw.png).
  static void shield(Canvas c, Paint p) {
    c.drawPath(
      Path()
        ..moveTo(12, 22)
        ..cubicTo(12, 22, 20, 18, 20, 12)
        ..lineTo(20, 5)
        ..lineTo(12, 2)
        ..lineTo(4, 5)
        ..lineTo(4, 12)
        ..cubicTo(4, 18, 12, 22, 12, 22)
        ..close(),
      p,
    );
    _polyline(c, p, const [Offset(9, 12), Offset(11, 14), Offset(15, 10)]);
  }

  /// A life in Quick Rounds. Lost lives show as an outline (shape, not colour).
  static void heart(Canvas c, Paint p) {
    c.drawPath(
      Path()
        ..moveTo(12, 21)
        ..lineTo(4.5, 13.6)
        ..cubicTo(2.8, 12, 2, 10.4, 2, 8.5)
        ..cubicTo(2, 5.4, 4.4, 3, 7.5, 3)
        ..cubicTo(9.3, 3, 10.6, 3.7, 12, 5.2)
        ..cubicTo(13.4, 3.7, 14.7, 3, 16.5, 3)
        ..cubicTo(19.6, 3, 22, 5.4, 22, 8.5)
        ..cubicTo(22, 10.4, 21.2, 12, 19.5, 13.6)
        ..close(),
      p,
    );
  }

  /// The hint boost.
  static void bulb(Canvas c, Paint p) {
    c.drawPath(
      Path()
        ..moveTo(9, 18)
        ..lineTo(9, 14)
        ..cubicTo(8.7, 12.6, 6, 11.2, 6, 8)
        ..cubicTo(6, 4.7, 8.7, 2, 12, 2)
        ..cubicTo(15.3, 2, 18, 4.7, 18, 8)
        ..cubicTo(18, 11.2, 15.3, 12.6, 15, 14)
        ..lineTo(15, 18),
      p,
    );
    _line(c, p, 9, 18, 15, 18);
    _line(c, p, 10, 22, 14, 22);
  }

  /// Two eighth notes joined by a beam, for the Music switch.
  static void music(Canvas c, Paint p) {
    _polyline(c, p, const [Offset(9, 18), Offset(9, 5), Offset(21, 3), Offset(21, 16)]);
    c.drawCircle(const Offset(6, 18), 3, p);
    c.drawCircle(const Offset(18, 16), 3, p);
  }

  static void vibrate(Canvas c, Paint p) {
    _roundRect(c, p, 7, 3, 10, 18, 2);
    _line(c, p, 3, 9, 3, 15);
    _line(c, p, 21, 9, 21, 15);
  }

  static void lock(Canvas c, Paint p) {
    _roundRect(c, p, 5, 11, 14, 10, 2);
    c.drawPath(
      Path()
        ..moveTo(8, 11)
        ..lineTo(8, 7)
        ..arcToPoint(const Offset(16, 7), radius: const Radius.circular(4))
        ..lineTo(16, 11),
      p,
    );
  }

  static void question(Canvas c, Paint p) {
    c.drawCircle(const Offset(12, 12), 9, p);
    c.drawPath(
      Path()
        ..moveTo(9.5, 9)
        ..arcToPoint(const Offset(14.5, 9), radius: const Radius.circular(2.5))
        ..cubicTo(14.5, 11, 12, 11, 12, 13),
      p,
    );
    _line(c, p, 12, 17, 12.01, 17);
  }

  static void signOut(Canvas c, Paint p) {
    _polyline(c, p, const [Offset(15, 4), Offset(19, 4), Offset(19, 20), Offset(15, 20)]);
    _polyline(c, p, const [Offset(10, 8), Offset(6, 12), Offset(10, 16)]);
    _line(c, p, 6, 12, 16, 12);
  }

  static void bolt(Canvas c, Paint p) {
    _polyline(c, p, const [
      Offset(13, 2),
      Offset(4, 14),
      Offset(11, 14),
      Offset(10, 22),
      Offset(19, 10),
      Offset(12, 10),
    ], close: true);
  }

  static void starOutline(Canvas c, Paint p) {
    _polyline(c, p, const [
      Offset(12, 2),
      Offset(15, 9),
      Offset(22, 9.6),
      Offset(16.7, 14.2),
      Offset(18.4, 21),
      Offset(12, 17.3),
      Offset(5.6, 21),
      Offset(7.3, 14.2),
      Offset(2, 9.6),
      Offset(9, 9),
    ], close: true);
  }

  static void play(Canvas c, Paint p) {
    _polyline(c, p, const [Offset(7, 4), Offset(20, 12), Offset(7, 20)], close: true);
  }

  static void globe(Canvas c, Paint p) {
    c.drawCircle(const Offset(12, 12), 9, p);
    _line(c, p, 3, 12, 21, 12);
    c.drawPath(
      Path()
        ..moveTo(12, 3)
        ..relativeCubicTo(3, 3, 3, 15, 0, 18)
        ..moveTo(12, 3)
        ..relativeCubicTo(-3, 3, -3, 15, 0, 18),
      p,
    );
  }

  static void shapes(Canvas c, Paint p) {
    _roundRect(c, p, 3, 3, 7, 7, 2);
    c.drawCircle(const Offset(17.5, 6.5), 3.5, p);
    _polyline(c, p, const [
      Offset(6.5, 14),
      Offset(10.5, 21),
      Offset(2.5, 21),
    ], close: true);
    _roundRect(c, p, 14, 14, 7, 7, 2);
  }

  static void trophy(Canvas c, Paint p) {
    _line(c, p, 8, 21, 16, 21);
    _line(c, p, 12, 17, 12, 21);
    c.drawPath(
      Path()
        ..moveTo(7, 4)
        ..relativeLineTo(10, 0)
        ..relativeLineTo(0, 5)
        ..relativeArcToPoint(
          const Offset(-10, 0),
          radius: const Radius.circular(5),
        )
        ..close(),
      p,
    );
    c.drawPath(
      Path()
        ..moveTo(17, 6)
        ..relativeLineTo(3, 0)
        ..relativeArcToPoint(
          const Offset(-3, 4),
          radius: const Radius.circular(3),
        )
        ..moveTo(7, 6)
        ..lineTo(4, 6)
        ..relativeArcToPoint(
          const Offset(3, 4),
          radius: const Radius.circular(3),
          clockwise: false,
        ),
      p,
    );
  }

  static void wallet(Canvas c, Paint p) {
    _roundRect(c, p, 3, 6, 18, 13, 3);
    _line(c, p, 16, 12, 18, 12);
    c.drawPath(
      Path()
        ..moveTo(3, 9)
        ..relativeLineTo(13, 0)
        ..relativeArcToPoint(
          const Offset(2, -2),
          radius: const Radius.circular(2),
          clockwise: false,
        )
        ..lineTo(18, 5),
      p,
    );
  }

  static void calendar(Canvas c, Paint p) {
    _roundRect(c, p, 3, 5, 18, 16, 3);
    _line(c, p, 3, 10, 21, 10);
    _line(c, p, 8, 3, 8, 7);
    _line(c, p, 16, 3, 16, 7);
  }

  static void envelope(Canvas c, Paint p) {
    _roundRect(c, p, 3, 5, 18, 14, 3);
    _polyline(c, p, const [Offset(3, 8), Offset(12, 14), Offset(21, 8)]);
  }

  static void check(Canvas c, Paint p) {
    _polyline(c, p, const [Offset(5, 12), Offset(10, 17), Offset(19, 7)]);
  }

  static void star(Canvas c, Paint p) {
    _polyline(c, p, const [
      Offset(12, 2),
      Offset(15, 8),
      Offset(21, 8.9),
      Offset(16.5, 13.2),
      Offset(17.5, 19.5),
      Offset(12, 16.6),
      Offset(6.5, 19.5),
      Offset(7.5, 13.2),
      Offset(3, 8.9),
      Offset(9, 8),
    ], close: true);
  }

  static void chevronDown(Canvas c, Paint p) {
    _polyline(c, p, const [Offset(6, 9), Offset(12, 15), Offset(18, 9)]);
  }

  static void back(Canvas c, Paint p) {
    _polyline(c, p, const [Offset(15, 18), Offset(9, 12), Offset(15, 6)]);
  }
}
