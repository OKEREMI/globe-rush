import 'dart:ui';

/// Puzzle colours from tokens.json. Index 0-5 matches the generator's `color`.
/// Colour is never needed to solve a puzzle: it only repeats another feature.
abstract final class PuzzlePalette {
  /// On play-navy tiles.
  static const onNavy = <Color>[
    Color(0xFFFFB25C), // yellow
    Color(0xFF7CE0B5), // mint
    Color(0xFFFF8AB3), // pink
    Color(0xFFFFFFFF), // white
    Color(0xFF6CB8FF), // sky
    Color(0xFFC3A6FF), // lilac
  ];

  /// The same colours, darkened for white answer tiles.
  static const onWhite = <Color>[
    Color(0xFFA85600), // yellow
    Color(0xFF1E7F50), // mint
    Color(0xFFCF3C78), // pink
    Color(0xFF14162B), // white becomes ink
    Color(0xFF1668CF), // sky
    Color(0xFF6D3FD1), // lilac
  ];

  static const navyTile = Color(0x1AFFFFFF);
}

double relativeLuminance(Color color) {
  double channel(double value) {
    return value <= 0.03928 ? value / 12.92 : _pow((value + 0.055) / 1.055);
  }

  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

double _pow(double base) {
  // base ^ 2.4, using only the operations in dart:ui's scope.
  final squared = base * base;
  return squared * _root5(squared);
}

double _root5(double value) {
  var guess = value < 1 ? 0.9 : value;
  for (var i = 0; i < 40; i += 1) {
    guess = (4 * guess + value / (guess * guess * guess * guess)) / 5;
  }
  return guess;
}

double contrastRatio(Color a, Color b) {
  final first = relativeLuminance(a);
  final second = relativeLuminance(b);
  final lighter = first > second ? first : second;
  final darker = first > second ? second : first;
  return (lighter + 0.05) / (darker + 0.05);
}
