import 'dart:async';
import '../../core/audio/game_sounds.dart';
import '../../core/platform/game_audio.dart';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import 'engine/generators.dart' show Json;
import 'engine/scoring.dart';
import 'result_screen.dart';
import 'round_repository.dart';
import 'views/puzzle_views.dart';

const _tick = Duration(milliseconds: 100);
const _countdownFrom = 3;

/// A 60-second round. Gameplay shows only shapes, digits and symbols.
class RoundScreen extends StatefulWidget {
  const RoundScreen({
    required this.services,
    required this.plan,
    this.clockMs,
    this.skipCountdown = false,
    this.allowHint = true,
    super.key,
  });

  final AppServices services;
  final RoundPlan plan;

  /// Monotonic milliseconds since the round began. Tests supply their own.
  final int Function()? clockMs;
  final bool skipCountdown;
  final bool allowHint;

  @override
  State<RoundScreen> createState() => _RoundScreenState();
}

class _RoundScreenState extends State<RoundScreen> with PlaysMusic {
  @override
  MusicTrack get musicTrack => MusicTrack.round;

  late final RoundReplay _replay = RoundReplay(
    seed: widget.plan.seed,
    type: widget.plan.type,
    startLevel: widget.plan.startLevel,
    rules: widget.plan.rules,
  );
  final _stopwatch = Stopwatch();
  final _moves = <Json>[];
  final _remainingMs = ValueNotifier<int>(0);

  Timer? _ticker;
  Timer? _lockTimer;
  Timer? _countdownTimer;
  late int _countdown = widget.skipCountdown || widget.plan.practice ? 0 : _countdownFrom;
  late Json _item;
  late bool _hint;
  int _shownMs = 0;
  int _deviceStartedMs = 0;
  int _fastRun = 0;
  bool _locked = false;
  bool _finished = false;

  Json get _rules => widget.plan.rules;
  Json get _round => _rules['round'] as Json;
  int get _roundMs => _round['quick_ms'] as int;
  int get _nowMs => widget.clockMs?.call() ?? _stopwatch.elapsedMilliseconds;

  @override
  void initState() {
    super.initState();
    _remainingMs.value = _roundMs;
    _item = _replay.currentItem();
    _hint = widget.allowHint && widget.services.rounds.shouldShowHint(widget.plan.type);
    if (_countdown == 0) {
      _begin();
    } else {
      _countdownTimer = Timer.periodic(const Duration(seconds: 1), _countDown);
    }
  }

  void _countDown(Timer timer) {
    setState(() => _countdown -= 1);
    if (_countdown == 0) {
      timer.cancel();
      _begin();
    }
  }

  void _begin() {
    _stopwatch.start();
    _deviceStartedMs = DateTime.now().millisecondsSinceEpoch;
    _shownMs = _nowMs;
    if (!widget.plan.practice) _ticker = Timer.periodic(_tick, (_) => _onTick());
  }

  void _onTick() {
    final remaining = math.max(0, _roundMs - _nowMs);
    _remainingMs.value = remaining;
    if (remaining == 0) _finish();
  }

  @override
  void dispose() {
    _ticker?.cancel();
    _lockTimer?.cancel();
    _countdownTimer?.cancel();
    _remainingMs.dispose();
    super.dispose();
  }

  void _answer(Json answer) {
    if (_locked || _finished || (!widget.plan.practice && _nowMs >= _roundMs)) return;
    final now = _nowMs;
    final move = {'shown_ms': _shownMs, 'answered_ms': now, ...answer};
    final type = widget.plan.type;
    final target = targetMsFor(_rules, type, _replay.level);
    final right = _replay.apply(move);
    widget.services.settings.answerFeedback(correct: right);
    widget.services.sounds.effect(right ? SoundEffect.correct : SoundEffect.wrong);
    _moves.add(move);
    if (_hint) {
      _hint = false;
      widget.services.rounds.markHintSeen(type);
    }
    _fastRun = right && now - _shownMs < target ? _fastRun + 1 : 0;
    if (_moves.length >= (_round['max_items'] as int)) {
      if (widget.plan.practice) {
        Navigator.of(context).pop();
      } else {
        _finish();
      }
    } else if (right) {
      _showNext();
    } else {
      _lockAfterWrong();
    }
  }

  void _showNext() {
    setState(() {
      _locked = false;
      _item = _replay.currentItem();
      _shownMs = _nowMs;
    });
  }

  void _lockAfterWrong() {
    setState(() => _locked = true);
    _lockTimer = Timer(Duration(milliseconds: _round['wrong_lockout_ms'] as int), () {
      if (!_finished) _showNext();
    });
  }

  Future<void> _finish() async {
    if (_finished) return;
    _finished = true;
    widget.services.sounds.effect(SoundEffect.roundEnd);
    _ticker?.cancel();
    _lockTimer?.cancel();
    final round = <String, dynamic>{
      'seed': widget.plan.seed,
      'moves': _moves,
      'device_started_ms': _deviceStartedMs,
      'device_ended_ms': DateTime.now().millisecondsSinceEpoch,
      'monotonic_ms': _nowMs,
    };
    final services = widget.services;
    final outcome = await services.rounds.finishRound(round);
    await services.sync.refreshCount();
    services.analytics.track('round_finish', type: widget.plan.type);
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute<void>(
        builder: (_) => ResultScreen(services: services, outcome: outcome ?? _estimate()),
      ),
    );
  }

  /// Shown until the server confirms. XP appears at once; points never do.
  RoundOutcome _estimate() {
    final xp = widget.services.config.current?.values['xp'];
    return RoundOutcome(
      kind: RoundOutcomeKind.pending,
      score: _replay.score,
      correct: _replay.correct,
      attempted: _replay.attempted,
      accuracyBp: _replay.accuracyBp,
      bestCombo: _replay.bestCombo,
      stars: starsFor(_rules, _replay.accuracyBp, isBest: false),
      xp: xp is Map ? _estimateXp(xp) : 0,
      newBest: false,
    );
  }

  int _estimateXp(Map<dynamic, dynamic> xp) {
    final perRound = xp['per_round'];
    final perCorrect = xp['per_correct'];
    final cap = xp['round_cap'];
    final minimum = xp['min_correct'];
    if (perRound is! int || perCorrect is! int || cap is! int) return 0;
    if (_replay.correct < (minimum is int ? minimum : 0)) return 0;
    return math.min(cap, perRound + perCorrect * _replay.correct);
  }

  @override
  Widget build(BuildContext context) {
    return MediaQuery.withNoTextScaling(
      child: Scaffold(
        backgroundColor: AppColors.playNavy,
        body: SafeArea(
          child: _countdown > 0 ? _countdownView() : _playView(context),
        ),
      ),
    );
  }

  Widget _countdownView() {
    return Center(
      child: Text(
        '$_countdown',
        style: AppText.logo.copyWith(fontSize: 96, height: 1),
      ),
    );
  }

  Widget _playView(BuildContext context) {
    final onAnswer = _locked || _finished ? null : _answer;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 24, 20, 32),
      child: Column(
        children: [
          _topBar(context),
          const SizedBox(height: 24),
          _progressBars(),
          const SizedBox(height: 24),
          Expanded(child: _puzzle(onAnswer)),
          const SizedBox(height: 24),
          _streakRow(),
        ],
      ),
    );
  }

  Widget _puzzle(MoveCallback? onAnswer) {
    final key = ValueKey(_moves.length);
    return switch (widget.plan.type) {
      'number_balance' => NumberBalanceView(
        key: key,
        item: _item,
        onAnswer: onAnswer,
        hint: _hint,
        tilted: _locked,
      ),
      'rotate_fit' => RotateFitView(key: key, item: _item, onAnswer: onAnswer, hint: _hint),
      _ => WhatComesNextView(key: key, item: _item, onAnswer: onAnswer, hint: _hint),
    };
  }

  Widget _topBar(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Semantics(
          button: true,
          label: AppLocalizations.of(context).quitRound,
          excludeSemantics: true,
          child: GestureDetector(
            onTap: withTap(() => Navigator.of(context).pop()),
            child: Container(
              width: 44,
              height: 44,
              alignment: Alignment.center,
              decoration: const BoxDecoration(color: Color(0x1FFFFFFF), shape: BoxShape.circle),
              child: const StrokeIcon(
                AppIcons.close,
                size: 20,
                color: Colors.white,
                strokeWidth: 2.4,
              ),
            ),
          ),
        ),
        if (widget.plan.practice)
          const SizedBox.square(dimension: 84)
        else
          _TimerRing(remainingMs: _remainingMs, totalMs: _roundMs),
        if (widget.plan.practice) const SizedBox(width: 44) else _scorePill(),
      ],
    );
  }

  Widget _scorePill() {
    return Container(
      // A fixed minimum keeps the timer still as the score gets longer.
      constraints: const BoxConstraints(minWidth: 93),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: const Color(0x1FFFFFFF),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const FilledIcon(AppIcons.starOutline, size: 18, color: AppColors.starGold),
          const SizedBox(width: 6),
          Text(
            NumberFormat.decimalPattern().format(_replay.score),
            style: AppText.playChip.copyWith(color: Colors.white),
          ),
        ],
      ),
    );
  }

  Widget _progressBars() {
    final set = _round['progress_set'] as int;
    final done = _replay.attempted % set;
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        for (var index = 0; index < set; index += 1)
          Container(
            width: 28,
            height: 6,
            margin: EdgeInsets.only(left: index == 0 ? 0 : 6),
            decoration: BoxDecoration(
              color: index < done
                  ? AppColors.puzzleMint
                  : index == done
                  ? Colors.white
                  : const Color(0x33FFFFFF),
              borderRadius: BorderRadius.circular(3),
            ),
          ),
      ],
    );
  }

  Widget _streakRow() {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const StrokeIcon(AppIcons.check, size: 20, color: AppColors.puzzleMint, strokeWidth: 2.4),
        const SizedBox(width: 6),
        Text('×${_replay.combo}', style: AppText.playChip.copyWith(color: AppColors.puzzleMint)),
        Container(
          width: 1,
          height: 20,
          margin: const EdgeInsets.symmetric(horizontal: 16),
          color: const Color(0x33FFFFFF),
        ),
        const StrokeIcon(AppIcons.bolt, size: 20, color: AppColors.starGold),
        const SizedBox(width: 6),
        Text('×$_fastRun', style: AppText.playChip.copyWith(color: AppColors.starGold)),
      ],
    );
  }
}

class _TimerRing extends StatelessWidget {
  const _TimerRing({required this.remainingMs, required this.totalMs});

  final ValueNotifier<int> remainingMs;
  final int totalMs;

  @override
  Widget build(BuildContext context) {
    return RepaintBoundary(
      child: ValueListenableBuilder<int>(
        valueListenable: remainingMs,
        builder: (context, remaining, _) {
          final seconds = (remaining / 1000).ceil();
          final text = '${seconds ~/ 60}:${(seconds % 60).toString().padLeft(2, '0')}';
          return SizedBox.square(
            dimension: 84,
            child: CustomPaint(
              painter: _RingPainter(remaining / totalMs),
              child: Center(
                child: Text(
                  text,
                  style: AppText.playChip.copyWith(fontSize: 26, color: Colors.white),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  const _RingPainter(this.fraction);

  final double fraction;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Rect.fromCircle(center: size.center(Offset.zero), radius: 36);
    final track = Paint()
      ..color = const Color(0x26FFFFFF)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 8;
    canvas.drawArc(rect, 0, 2 * math.pi, false, track);
    canvas.drawArc(
      rect,
      -math.pi / 2,
      2 * math.pi * fraction,
      false,
      Paint()
        ..color = AppColors.rewardOrange
        ..style = PaintingStyle.stroke
        ..strokeWidth = 8
        ..strokeCap = StrokeCap.round,
    );
  }

  @override
  bool shouldRepaint(_RingPainter old) => old.fraction != fraction;
}
