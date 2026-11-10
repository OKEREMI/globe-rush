import 'dart:async';
import 'package:flutter/scheduler.dart';
import 'package:flutter/widgets.dart';

import '../analytics/analytics.dart';

/// On only in test builds (`--dart-define=FRAME_STATS=true`).
const frameStatsEnabled = bool.fromEnvironment('FRAME_STATS');

/// A frame slower than this misses 60 fps.
const _budgetMicros = 16667;

/// Records how long each frame took to build (Dart) and draw (raster), per
/// screen, and sends a summary as `frame_stats` events: frames, janky frames,
/// 90th-percentile build and raster times (tenths of a ms), and the worst frame.
class FrameStats {
  FrameStats._();

  static final _screens = <String>['other'];
  static final _build = <String, List<int>>{};
  static final _raster = <String, List<int>>{};
  static bool _started = false;

  static String get screen => _screens.last;

  static void start(Analytics analytics) {
    if (!frameStatsEnabled || _started) return;
    _started = true;
    SchedulerBinding.instance.addTimingsCallback(_record);
    // Send when the app goes to the background, where nothing is drawing.
    AppLifecycleListener(onHide: () => unawaited(report(analytics)));
  }

  static void _record(List<FrameTiming> timings) {
    final name = screen;
    for (final timing in timings) {
      (_build[name] ??= []).add(timing.buildDuration.inMicroseconds);
      (_raster[name] ??= []).add(timing.rasterDuration.inMicroseconds);
    }
  }

  static void push(String name) => _screens.add(name);

  static void rename(String from, String to) {
    final index = _screens.lastIndexOf(from);
    if (index > 0) _screens[index] = to;
  }

  static void pop(String name) {
    final index = _screens.lastIndexOf(name);
    if (index > 0) _screens.removeAt(index);
  }

  static int _p90(List<int> values) {
    final sorted = values.toList()..sort();
    return sorted[((sorted.length - 1) * 9) ~/ 10];
  }

  /// Frames, janky frames (over 16.7 ms to build or draw), 90th-percentile
  /// build and raster (tenths of a ms) and the worst frame (tenths of a ms).
  @visibleForTesting
  static Map<String, int> summarize(List<int> buildMicros, List<int> rasterMicros) {
    var janky = 0;
    var worst = 0;
    for (var i = 0; i < buildMicros.length; i += 1) {
      if (buildMicros[i] > _budgetMicros || rasterMicros[i] > _budgetMicros) janky += 1;
      final total = buildMicros[i] + rasterMicros[i];
      if (total > worst) worst = total;
    }
    return {
      'frames': buildMicros.length,
      'janky': janky,
      'p90_build': _p90(buildMicros) ~/ 100,
      'p90_raster': _p90(rasterMicros) ~/ 100,
      'worst': worst ~/ 100,
    };
  }

  static Future<void> report(Analytics analytics) async {
    if (!frameStatsEnabled) return;
    for (final name in _build.keys.toList()) {
      final build = _build[name]!;
      if (build.length < 30) continue;
      final summary = summarize(build, _raster[name]!);
      for (final entry in summary.entries) {
        await analytics.track('frame_stats', type: '$name:${entry.key}', value: entry.value);
      }
    }
    _build.clear();
    _raster.clear();
    await analytics.flush();
  }
}

/// Names the screen for frame measurements while it is open.
class FrameScope extends StatefulWidget {
  const FrameScope({required this.name, required this.child, super.key});

  final String name;
  final Widget child;

  @override
  State<FrameScope> createState() => _FrameScopeState();
}

class _FrameScopeState extends State<FrameScope> {
  @override
  void initState() {
    super.initState();
    FrameStats.push(widget.name);
  }

  @override
  void didUpdateWidget(FrameScope old) {
    super.didUpdateWidget(old);
    if (old.name != widget.name) FrameStats.rename(old.name, widget.name);
  }

  @override
  void dispose() {
    FrameStats.pop(widget.name);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
