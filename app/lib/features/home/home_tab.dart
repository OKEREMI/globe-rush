import '../referrals/invite_sheet.dart';
import '../referrals/referral_store.dart' show InviteMoment;
import 'notices_card.dart';
import 'package:flutter/material.dart';
import '../../core/audio/game_sounds.dart';
import 'package:intl/intl.dart';

import '../../core/app_services.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../auth/auth_messages.dart';
import '../boosts/streak_save_card.dart';
import '../daily/challenges_card.dart';
import '../daily/daily_card.dart';
import '../daily/daily_repository.dart';
import '../daily/daily_result_screen.dart';
import '../daily/daily_screen.dart';
import '../profile/profile_screen.dart';
import '../rounds/round_flow.dart';
import '../rounds/round_sync.dart';
import 'home_screen.dart';
import 'home_store.dart';

/// Home from Main.png. The Power-ups card waits for M4.
class HomeTab extends StatefulWidget {
  const HomeTab({
    required this.services,
    required this.onOpenWallet,
    super.key,
  });

  final AppServices services;
  final VoidCallback onOpenWallet;

  @override
  State<HomeTab> createState() => _HomeTabState();
}

class _HomeTabState extends State<HomeTab> {
  bool _starting = false;
  DailyToday? _today;
  List<DailyChallenge> _challenges = const [];

  AppServices get services => widget.services;

  @override
  void initState() {
    super.initState();
    _loadToday();
    _loadNotices();
  }

  /// A paid withdrawal is a happy moment for the invite pop-up (E10).
  Future<void> _loadNotices() async {
    await services.notices.load();
    if (!mounted) return;
    if (services.notices.notices.any((notice) => notice.isPayoutPaid)) {
      await maybeOfferInvite(context, services, InviteMoment.payoutArrived);
    }
  }

  Future<void> _loadToday() async {
    final daily = services.daily;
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

  Future<void> _refresh() async {
    await Future.wait([
      services.home.load(),
      _loadToday(),
      services.boosts.load(force: true),
      services.notices.load(),
    ]);
  }

  Future<void> _play() async {
    if (_starting) return;
    setState(() => _starting = true);
    await startQuickRound(context, services);
    if (mounted) setState(() => _starting = false);
    services.sync.sync();
    _refresh();
  }

  Future<void> _openDaily() async {
    final today = _today;
    if (_starting || today == null) return;
    final result = today.result;
    if (today.status == 'finished' && result != null) {
      await _open(DailyResultScreen(services: services, result: result));
      return;
    }
    setState(() => _starting = true);
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final start = await services.daily.start();
      if (mounted) await _open(DailyScreen(services: services, start: start));
    } on ApiException catch (error) {
      messenger.showSnackBar(
        SnackBar(content: Text(authErrorMessage(l10n, error))),
      );
    }
    if (mounted) setState(() => _starting = false);
  }

  Future<void> _open(Widget screen) async {
    await Navigator.of(context)
        .push(MaterialPageRoute<void>(builder: (_) => screen));
    _refresh();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return SafeArea(
      bottom: false,
      child: ListenableBuilder(
        listenable: services.home,
        builder: (context, _) {
          final store = services.home;
          final data = store.data;
          return RefreshIndicator(
            onRefresh: _refresh,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(
                AppSpace.s5,
                AppSpace.s6,
                AppSpace.s5,
                AppSpace.s6,
              ),
              children: [
                ..._banners(l10n, data, store),
                NoticesCard(services: services),
                if (data != null)
                  ..._summary(l10n, data, offline: store.offline)
                else
                  ..._skeleton(store.loading),
                StreakSaveCard(services: services, onSaved: _refresh),
                // The Daily card has its own offline state (button off, a short note).
                DailyCard(
                  today: _today,
                  onPlay: _openDaily,
                  onCountdownEnd: _refresh,
                ),
                const SizedBox(height: AppSpace.s4),
                QuickRoundButton(label: l10n.quickRound, onPressed: _play),
                const SizedBox(height: AppSpace.s4),
                if (data != null) ...[
                  _RankCard(rank: data.rankToday),
                  const SizedBox(height: AppSpace.s3),
                ],
                if (_challenges.isNotEmpty)
                  ChallengesCard(challenges: _challenges),
                const SizedBox(height: AppSpace.s3),
                Center(child: SyncIndicator(sync: services.sync)),
              ],
            ),
          );
        },
      ),
    );
  }

  List<Widget> _banners(
    AppLocalizations l10n,
    HomeData? data,
    HomeStore store,
  ) {
    Widget spaced(Widget child) {
      return Padding(
        padding: const EdgeInsets.only(bottom: AppSpace.s3),
        child: child,
      );
    }

    return [
      if (store.offline)
        spaced(NoticeBanner(text: l10n.offlineBanner))
      else if (store.failed)
        spaced(
          NoticeBanner(
            text: l10n.genericError,
            action: l10n.retry,
            onAction: _refresh,
          ),
        ),
      if (data?.isFrozen ?? false)
        spaced(NoticeBanner(text: l10n.accountFrozen)),
    ];
  }

  List<Widget> _skeleton(bool loading) {
    if (!loading) return const [];
    return const [
      SkeletonBox(height: 56),
      SizedBox(height: AppSpace.s4),
      SkeletonBox(height: 28),
      SizedBox(height: AppSpace.s4),
      SkeletonBox(height: 76),
      SizedBox(height: AppSpace.s4),
    ];
  }

  String _greeting(AppLocalizations l10n, int hour) {
    if (hour < 12) return l10n.greetingMorning;
    return hour < 17 ? l10n.greetingAfternoon : l10n.greetingEvening;
  }

  List<Widget> _summary(AppLocalizations l10n, HomeData data, {required bool offline}) {
    return [
      _header(l10n, data),
      const SizedBox(height: AppSpace.s4),
      _xpBar(l10n, data),
      const SizedBox(height: AppSpace.s4),
      if (data.isAdult) ...[
        OfflineDim(
          offline: offline,
          child: _RewardCard(points: data.available ?? 0, onOpen: widget.onOpenWallet),
        ),
        const SizedBox(height: AppSpace.s4),
      ],
    ];
  }

  Widget _header(AppLocalizations l10n, HomeData data) {
    final firstTime = data.roundsPlayed == 0;
    return Row(
      children: [
        Semantics(
          button: true,
          label: l10n.profileTitle,
          onTap: withTap(() => _open(ProfileScreen(services: services))),
          excludeSemantics: true,
          child: GestureDetector(
            key: const Key('profile-button'),
            onTap: withTap(() => _open(ProfileScreen(services: services))),
            child: Container(
              width: 44,
              height: 44,
              alignment: Alignment.center,
              decoration: const BoxDecoration(
                color: AppColors.brandBlue,
                shape: BoxShape.circle,
              ),
              child: Text(
                data.initials,
                style: AppText.playChip.copyWith(color: Colors.white),
              ),
            ),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(_greeting(l10n, data.localHour), style: AppText.bodyNote),
              Text(
                l10n.levelNumber(data.level),
                style: AppText.screenTitleOnLight,
              ),
            ],
          ),
        ),
        StreakPill(
          text: firstTime
              ? l10n.playFirstRound
              : l10n.dayStreak(data.streak.current),
        ),
      ],
    );
  }

  Widget _xpBar(AppLocalizations l10n, HomeData data) {
    final forNext = data.forNext;
    final format = NumberFormat.decimalPattern();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              forNext == null ? l10n.topLevel : l10n.xpToLevel(data.level + 1),
              style: AppText.caption,
            ),
            if (forNext != null)
              Text(
                '${format.format(data.intoLevel)} / ${format.format(forNext)}',
                style: AppText.caption,
              ),
          ],
        ),
        const SizedBox(height: 6),
        ClipRRect(
          borderRadius: BorderRadius.circular(4),
          child: LinearProgressIndicator(
            value: forNext == null ? 1 : data.intoLevel / forNext,
            minHeight: 8,
            color: AppColors.brandBlue,
            backgroundColor: AppColors.inputBorder,
          ),
        ),
      ],
    );
  }
}

class StreakPill extends StatelessWidget {
  const StreakPill({required this.text, super.key});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: const BoxConstraints(maxWidth: 210),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
      decoration: BoxDecoration(
        color: AppColors.surfaceCard,
        borderRadius: BorderRadius.circular(999),
        boxShadow: cardShadow,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const StrokeIcon(
            AppIcons.flame,
            size: 18,
            color: AppColors.cashOutOrange,
          ),
          const SizedBox(width: 6),
          Flexible(child: Text(text, style: AppText.pill)),
        ],
      ),
    );
  }
}

class _RewardCard extends StatelessWidget {
  const _RewardCard({required this.points, required this.onOpen});

  final int points;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        boxShadow: cardShadow,
      ),
      child: Material(
        color: AppColors.surfaceCard,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        child: InkWell(
          key: const Key('wallet-card'),
          onTap: withTap(onOpen),
          borderRadius: BorderRadius.circular(AppRadius.lg),
          child: Padding(
            padding: const EdgeInsets.all(AppSpace.s4),
            child: Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: AppColors.tintOrange,
                    borderRadius: BorderRadius.circular(AppRadius.md),
                  ),
                  child: const StrokeIcon(
                    AppIcons.wallet,
                    size: 24,
                    color: AppColors.cashOutOrange,
                  ),
                ),
                const SizedBox(width: AppSpace.s3),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(l10n.rewardPoints, style: AppText.caption),
                      Text(
                        l10n.rpAmount(
                          NumberFormat.decimalPattern().format(points),
                        ),
                        style: AppText.heading,
                      ),
                    ],
                  ),
                ),
                Text(
                  l10n.walletLink,
                  style: AppText.label.copyWith(color: AppColors.brandBlue),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _RankCard extends StatelessWidget {
  const _RankCard({required this.rank});

  final int? rank;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final value = rank;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.surfaceCard,
        borderRadius: BorderRadius.circular(18),
        boxShadow: cardShadow,
      ),
      child: Row(
        children: [
          const StrokeIcon(
            AppIcons.trophy,
            size: 22,
            color: AppColors.brandBlue,
          ),
          const SizedBox(width: AppSpace.s3),
          Expanded(child: Text(l10n.nigeriaRank, style: AppText.rowName)),
          Text(
            value == null
                ? l10n.notRankedYet
                : l10n.rankToday(NumberFormat.decimalPattern().format(value)),
            style: AppText.caption,
          ),
        ],
      ),
    );
  }
}

class QuickRoundButton extends StatelessWidget {
  const QuickRoundButton({
    required this.label,
    required this.onPressed,
    this.buttonKey,
    super.key,
  });

  final String label;
  final VoidCallback onPressed;
  final Key? buttonKey;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: AppColors.rewardOrangeShadow,
        borderRadius: BorderRadius.circular(20),
      ),
      padding: const EdgeInsets.only(bottom: 4),
      child: Material(
        color: AppColors.rewardOrange,
        borderRadius: BorderRadius.circular(20),
        child: InkWell(
          key: buttonKey ?? const Key('quick-round'),
          onTap: withTap(onPressed),
          borderRadius: BorderRadius.circular(20),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 64),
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
            const StrokeIcon(
              AppIcons.timer,
              size: 18,
              color: AppColors.inkMuted,
            ),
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

/// Offline, the wallet needs the server: its card is greyed and not tappable
/// (screen-flow map), while Quick Rounds keep working.
class OfflineDim extends StatelessWidget {
  const OfflineDim({required this.offline, required this.child, super.key});

  final bool offline;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    if (!offline) return child;
    return Semantics(
      enabled: false,
      child: IgnorePointer(
        child: Opacity(key: const Key('offline-dim'), opacity: 0.45, child: child),
      ),
    );
  }
}
