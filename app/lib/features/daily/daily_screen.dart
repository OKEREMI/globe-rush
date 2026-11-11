import 'dart:async';

import '../../core/audio/game_sounds.dart';
import '../../core/platform/game_audio.dart';
import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../auth/auth_messages.dart';
import '../rounds/engine/daily.dart';
import '../rounds/engine/generators.dart' show Json, isCorrect;
import '../rounds/views/puzzle_views.dart';
import 'daily_repository.dart';
import 'daily_result_screen.dart';

/// The 15-item Daily Puzzle. No timer is shown, but the clock keeps running.
class DailyScreen extends StatefulWidget {
  const DailyScreen({required this.services, required this.start, this.clockMs, super.key});

  final AppServices services;
  final DailyStart start;

  /// Milliseconds since the attempt began. Tests supply their own.
  final int Function()? clockMs;

  @override
  State<DailyScreen> createState() => _DailyScreenState();
}

class _DailyScreenState extends State<DailyScreen> with PlaysMusic {
  @override
  MusicTrack get musicTrack => MusicTrack.round;

  final _stopwatch = Stopwatch();
  late final List<DailySlot> _plan = dailyPlan(widget.start.seed, widget.start.rules);
  late final List<Json> _moves = List<Json>.of(widget.start.savedMoves);
  late final int _baseMs = _resumeBase();

  Timer? _lockTimer;
  int _shownMs = 0;
  bool _locked = false;
  bool _submitting = false;
  String? _error;

  Json get _rules => widget.start.rules;
  int get _lockoutMs => (_rules['round'] as Json)['wrong_lockout_ms'] as int;
  int get _index => _moves.length;
  int get _nowMs => widget.clockMs?.call() ?? _baseMs + _stopwatch.elapsedMilliseconds;

  /// After a crash the clock continues from the server's start time, and never
  /// runs behind an answer that was already saved.
  int _resumeBase() {
    final elapsed = widget.start.elapsedMs;
    if (_moves.isEmpty) return elapsed;
    final index = _moves.length - 1;
    final item = dailyItem(widget.start.seed, index, _rules, _plan);
    final last = _moves.last;
    final earliest =
        (last['answered_ms'] as int) + (isCorrect(item, last) ? 0 : _lockoutMs);
    return elapsed > earliest ? elapsed : earliest;
  }

  @override
  void initState() {
    super.initState();
    _stopwatch.start();
    _shownMs = _nowMs;
    if (_index >= _plan.length) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _submit());
    }
  }

  @override
  void dispose() {
    _lockTimer?.cancel();
    super.dispose();
  }

  void _answer(Json answer) {
    if (_locked || _submitting) return;
    final item = dailyItem(widget.start.seed, _index, _rules, _plan);
    final move = {'shown_ms': _shownMs, 'answered_ms': _nowMs, ...answer};
    final right = isCorrect(item, move);
    widget.services.settings.answerFeedback(correct: right);
    widget.services.sounds.effect(right ? SoundEffect.correct : SoundEffect.wrong);
    setState(() {
      _moves.add(move);
      _locked = !right;
    });
    widget.services.daily.saveProgress(widget.start.date, _moves);
    if (right) {
      _advance();
    } else {
      _lockTimer = Timer(Duration(milliseconds: _lockoutMs), _advance);
    }
  }

  void _advance() {
    if (_index >= _plan.length) {
      widget.services.sounds.effect(SoundEffect.roundEnd);
      _submit();
      return;
    }
    setState(() {
      _locked = false;
      _shownMs = _nowMs;
    });
  }

  Future<void> _submit() async {
    setState(() {
      _submitting = true;
      _error = null;
    });
    final l10n = AppLocalizations.of(context);
    final services = widget.services;
    try {
      final result = await services.daily.submit(widget.start.date, _moves);
      services.analytics.track('daily_finish', value: result.correct);
      if (!mounted) return;
      if (!result.isFinished) {
        setState(() => _error = l10n.dailyNotCounted);
        return;
      }
      await Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(
          builder: (_) => DailyResultScreen(services: services, result: result, justFinished: true),
        ),
      );
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = authErrorMessage(l10n, error));
    }
  }

  @override
  Widget build(BuildContext context) {
    return MediaQuery.withNoTextScaling(
      child: Scaffold(
        backgroundColor: AppColors.playNavy,
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 24, 20, 32),
            child: Column(
              children: [
                _topBar(context),
                const SizedBox(height: 24),
                _progressBars(),
                const SizedBox(height: 24),
                Expanded(child: _submitting ? _submitView(context) : _puzzle()),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _topBar(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Row(
      children: [
        Semantics(
          button: true,
          label: l10n.back,
          onTap: withTap(() => Navigator.of(context).pop()),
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
        Expanded(
          child: Text(
            '#${widget.start.number}',
            textAlign: TextAlign.center,
            style: AppText.playChip.copyWith(color: Colors.white, fontSize: 20),
          ),
        ),
        const SizedBox(width: 44),
      ],
    );
  }

  Widget _progressBars() {
    return Row(
      children: [
        for (var index = 0; index < _plan.length; index += 1) ...[
          if (index > 0) const SizedBox(width: 4),
          Expanded(
            child: Container(
              height: 6,
              decoration: BoxDecoration(
                color: index < _index
                    ? AppColors.puzzleMint
                    : index == _index
                    ? Colors.white
                    : const Color(0x33FFFFFF),
                borderRadius: BorderRadius.circular(3),
              ),
            ),
          ),
        ],
      ],
    );
  }

  Widget _puzzle() {
    final index = _index >= _plan.length ? _plan.length - 1 : _index;
    final item = dailyItem(widget.start.seed, index, _rules, _plan);
    final onAnswer = _locked ? null : _answer;
    final key = ValueKey(_index);
    return switch (_plan[index].type) {
      'number_balance' => NumberBalanceView(
        key: key,
        item: item,
        onAnswer: onAnswer,
        hint: false,
        tilted: _locked,
      ),
      'rotate_fit' => RotateFitView(key: key, item: item, onAnswer: onAnswer, hint: false),
      _ => WhatComesNextView(key: key, item: item, onAnswer: onAnswer, hint: false),
    };
  }

  Widget _submitView(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final error = _error;
    if (error == null) {
      return const Center(child: CircularProgressIndicator(color: Colors.white));
    }
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            error,
            textAlign: TextAlign.center,
            style: AppText.bodyStrong.copyWith(color: Colors.white),
          ),
          const SizedBox(height: AppSpace.s4),
          FilledButton(onPressed: withTap(_submit), child: Text(l10n.retry)),
        ],
      ),
    );
  }
}
