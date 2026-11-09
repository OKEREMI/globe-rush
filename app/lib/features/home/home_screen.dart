import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../auth/auth_messages.dart';
import '../daily/challenges_card.dart';
import '../daily/daily_card.dart';
import '../daily/daily_repository.dart';
import '../daily/daily_result_screen.dart';
import '../daily/daily_screen.dart';
import '../daily/leaderboards_screen.dart';
import '../rounds/round_flow.dart';
import '../rounds/round_sync.dart';

/// Daily Puzzle, Quick Round and challenges for now. The full Home is M7.
class HomeScreen extends StatefulWidget {
  const HomeScreen({required this.services, super.key});

  final AppServices services;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  bool _starting = false;
  DailyToday? _today;
  List<DailyChallenge> _challenges = const [];

  @override
  void initState() {
    super.initState();
    widget.services.sync.start();
    _loadToday();
  }

  Future<void> _loadToday() async {
    final daily = widget.services.daily;
    try {
      final results = await Future.wait([daily.today(), daily.challenges()]);
      if (!mounted) return;
      setState(() {
        _today = results[0] as DailyToday;
        _challenges = results[1] as List<DailyChallenge>;
      });
    } on ApiException {
      if (mounted) setState(() => _today = null);
    }
  }

  Future<void> _play() async {
    if (_starting) return;
    setState(() => _starting = true);
    await startQuickRound(context, widget.services);
    if (mounted) setState(() => _starting = false);
    widget.services.sync.sync();
    _loadToday();
  }

  Future<void> _openDaily() async {
    final today = _today;
    if (_starting || today == null) return;
    final result = today.result;
    if (today.status == 'finished' && result != null) {
      await _open(DailyResultScreen(services: widget.services, result: result));
      return;
    }
    setState(() => _starting = true);
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final start = await widget.services.daily.start();
      if (mounted) await _open(DailyScreen(services: widget.services, start: start));
    } on ApiException catch (error) {
      messenger.showSnackBar(SnackBar(content: Text(authErrorMessage(l10n, error))));
    }
    if (mounted) setState(() => _starting = false);
  }

  Future<void> _open(Widget screen) async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));
    _loadToday();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(AppSpace.s5, AppSpace.s6, AppSpace.s5, AppSpace.s6),
          children: [
            DailyCard(today: _today, onPlay: _openDaily, onCountdownEnd: _loadToday),
            const SizedBox(height: AppSpace.s4),
            QuickRoundButton(label: l10n.quickRound, onPressed: _play),
            const SizedBox(height: AppSpace.s4),
            if (_challenges.isNotEmpty) ...[
              ChallengesCard(challenges: _challenges),
              const SizedBox(height: AppSpace.s2),
            ],
            TextButton(
              key: const Key('leaderboards-link'),
              onPressed: () => _open(LeaderboardsScreen(services: widget.services)),
              child: Text(l10n.leaderboards),
            ),
            Center(child: SyncIndicator(sync: widget.services.sync)),
          ],
        ),
      ),
    );
  }
}

/// Shows rounds waiting to upload, then a brief confirmation.
class SyncIndicator extends StatelessWidget {
  const SyncIndicator({required this.sync, super.key});

  final RoundSync sync;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return ListenableBuilder(
      listenable: sync,
      builder: (context, _) {
        if (sync.waiting > 0) {
          return _pill(
            const StrokeIcon(AppIcons.timer, size: 18, color: AppColors.inkMuted),
            l10n.roundsWaiting(sync.waiting),
            AppText.pill.copyWith(color: AppColors.inkMuted),
          );
        }
        if (sync.justSynced) {
          return _pill(
            const StrokeIcon(
              AppIcons.check,
              size: 18,
              color: AppColors.success,
              strokeWidth: 2.4,
            ),
            l10n.synced,
            AppText.pill.copyWith(color: AppColors.success),
          );
        }
        return const SizedBox.shrink();
      },
    );
  }

  Widget _pill(Widget icon, String text, TextStyle style) {
    return Semantics(
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: AppColors.surfaceCard,
          borderRadius: BorderRadius.circular(999),
          boxShadow: cardShadow,
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            icon,
            const SizedBox(width: 6),
            Flexible(child: Text(text, style: style)),
          ],
        ),
      ),
    );
  }
}

class QuickRoundButton extends StatelessWidget {
  const QuickRoundButton({required this.label, required this.onPressed, super.key});

  final String label;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 68,
      decoration: BoxDecoration(
        color: AppColors.rewardOrangeShadow,
        borderRadius: BorderRadius.circular(20),
      ),
      alignment: Alignment.topCenter,
      child: Material(
        color: AppColors.rewardOrange,
        borderRadius: BorderRadius.circular(20),
        child: InkWell(
          key: const Key('quick-round'),
          onTap: onPressed,
          borderRadius: BorderRadius.circular(20),
          child: SizedBox(
            height: 64,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const FilledIcon(AppIcons.play, size: 22, color: AppColors.ink),
                const SizedBox(width: 10),
                Flexible(
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(label, style: AppText.rewardButton),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
