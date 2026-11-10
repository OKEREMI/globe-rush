import 'package:app/core/perf/frame_stats.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('summarises frames: janky over 16.7 ms, 90th percentile, worst', () {
    final build = [for (var i = 0; i < 100; i += 1) 4000 + i * 100]; // 4.0 to 13.9 ms
    final raster = List<int>.filled(100, 5000)..[50] = 20000; // one slow draw
    expect(FrameStats.summarize(build, raster), {
      'frames': 100,
      'janky': 1,
      'p90_build': 129,
      'p90_raster': 50,
      'worst': 290,
    });
  });

  testWidgets('screens name themselves while open, innermost first', (tester) async {
    await tester.pumpWidget(const FrameScope(name: 'home', child: SizedBox()));
    expect(FrameStats.screen, 'home');
    await tester.pumpWidget(
      const FrameScope(name: 'home', child: FrameScope(name: 'round', child: SizedBox())),
    );
    expect(FrameStats.screen, 'round');
    await tester.pumpWidget(
      const FrameScope(name: 'home', child: FrameScope(name: 'game_over', child: SizedBox())),
    );
    expect(FrameStats.screen, 'game_over');
    await tester.pumpWidget(const SizedBox());
    expect(FrameStats.screen, 'other');
  });
}
