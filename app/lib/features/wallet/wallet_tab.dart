import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/audio/game_sounds.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../home/home_screen.dart';
import '../help/help_screen.dart';
import '../prizes/prize_details_screen.dart';
import '../referrals/invite_screen.dart';
import 'money.dart';
import 'money_widgets.dart';
import 'wallet_store.dart';
import 'withdraw_screen.dart';
import 'withdrawal_status_screen.dart';

/// The wallet (Wallet.png): balance, withdraw, today's points against the
/// cap, sponsor prizes and recent activity. Adults only (rule 5).
class WalletTab extends StatefulWidget {
  const WalletTab({required this.services, this.now, super.key});

  final AppServices services;

  /// Fixed in golden tests so "pending" labels don't drift.
  final DateTime Function()? now;

  @override
  State<WalletTab> createState() => _WalletTabState();
}

class _WalletTabState extends State<WalletTab> {
  WalletData? _wallet;
  List<ActivityItem>? _activity;
  bool _failed = false;
  bool _offline = false;

  /// When the balance on screen is the copy kept on the phone (offline).
  DateTime? _savedAt;
  DateTime? _loadedAt;

  DateTime get _now => widget.now?.call() ?? DateTime.now();

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final store = widget.services.wallet;
    try {
      final wallet = await store.wallet();
      if (mounted) {
        setState(() {
          _wallet = wallet;
          _failed = false;
          _offline = false;
          _savedAt = null;
          _loadedAt = _now;
        });
      }
      // The balance matters most; activity can fail on its own.
      final activity = await store.activity();
      if (mounted) setState(() => _activity = activity);
    } on ApiException catch (error) {
      if (!mounted) return;
      final offline = error.status == 0;
      setState(() {
        _offline = offline;
        if (_wallet == null && offline) {
          // Offline: show the last balance kept on the phone, marked as saved.
          final cached = store.cachedWallet();
          _wallet = cached?.$1;
          _savedAt = cached?.$2;
        } else if (offline) {
          _savedAt ??= _loadedAt;
        }
        _failed = _wallet == null || offline;
      });
    }
    widget.services.referrals.load();
  }

  Future<void> _open(Widget screen) async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));
    if (mounted) _load();
  }

  int _hoursUntil(DateTime? at) {
    if (at == null) return 0;
    final minutes = at.difference(_now).inMinutes;
    return minutes <= 0 ? 0 : (minutes / 60).ceil();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final wallet = _wallet;
    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(AppSpace.s5, AppSpace.s6, AppSpace.s5, AppSpace.s6),
          children: [
            Text(l10n.tabWallet, style: AppText.title),
            const SizedBox(height: AppSpace.s5),
            if (_failed) ...[
              NoticeBanner(
                text: _offline ? l10n.offlineBanner : l10n.genericError,
                action: l10n.retry,
                onAction: _load,
              ),
              const SizedBox(height: AppSpace.s4),
            ],
            if (_savedAt != null && wallet != null) ...[
              Text(
                l10n.walletSavedAt(shortDateTime(_savedAt!)),
                key: const Key('wallet-saved-at'),
                style: AppText.caption,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: AppSpace.s3),
            ],
            if (wallet == null && !_failed) const SkeletonBox(height: 250),
            if (wallet != null) ...[
              _balanceCard(l10n, wallet),
              for (final withdrawal in wallet.openWithdrawals) ...[
                const SizedBox(height: AppSpace.s3),
                _openWithdrawal(l10n, withdrawal),
              ],
              if (wallet.underReview || wallet.onHoldRp > 0) ...[
                const SizedBox(height: AppSpace.s4),
                _reviewNote(l10n, wallet),
              ],
              if (wallet.dailyRpCap > 0) ...[
                const SizedBox(height: AppSpace.s4),
                _todayCard(l10n, wallet),
              ],
            ],
            const SizedBox(height: AppSpace.s4),
            WhiteCard(
              padding: const EdgeInsets.all(AppSpace.s4),
              child: IconNote(icon: AppIcons.info, text: l10n.walletInfo),
            ),
            const SizedBox(height: AppSpace.s2),
            HelpLink(services: widget.services),
            ListenableBuilder(
              listenable: widget.services.referrals,
              builder: (context, _) => _inviteEntry(l10n),
            ),
            if (wallet != null && wallet.prizePools.isNotEmpty) ...[
              const SizedBox(height: AppSpace.s4),
              _prizesCard(l10n, wallet.prizePools),
            ],
            if (_activity != null) ...[
              const SizedBox(height: AppSpace.s4),
              _activityCard(l10n, _activity!),
            ],
          ],
        ),
      ),
    );
  }

  Widget _balanceCard(AppLocalizations l10n, WalletData wallet) {
    final brown = AppText.rowName.copyWith(color: const Color(0xFF6B3300), fontSize: 15, height: 20 / 15);
    final kobo = wallet.availableKobo;
    return Container(
      key: const Key('balance-card'),
      padding: const EdgeInsets.fromLTRB(22, 22, 22, 22),
      decoration: BoxDecoration(color: AppColors.rewardOrange, borderRadius: BorderRadius.circular(AppRadius.hero)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(l10n.walletAvailableToWithdraw, style: brown),
          const SizedBox(height: 6),
          Text(
            l10n.rpAmount(formatRp(wallet.available)),
            style: AppText.logo.copyWith(color: AppColors.ink, fontSize: 44, height: 1.1),
          ),
          const SizedBox(height: 2),
          Text(
            kobo == null ? l10n.nairaRateTbd : l10n.nairaValue(formatNaira(kobo)),
            style: brown.copyWith(fontSize: kobo == null ? 13 : 16, fontWeight: FontWeight.w600),
          ),
          if (wallet.pending > 0) ...[
            const SizedBox(height: AppSpace.s4),
            _pendingPill(l10n, wallet),
          ],
          const SizedBox(height: AppSpace.s4),
          if (wallet.frozen)
            Text(l10n.accountFrozen, style: AppText.rowNameStrong, textAlign: TextAlign.center)
          else if (_offline)
            Text(
              l10n.withdrawOffline,
              key: const Key('withdraw-offline'),
              style: AppText.rowNameStrong,
              textAlign: TextAlign.center,
            )
          else if (wallet.rate == null)
            Text(l10n.payoutsNotYet, style: AppText.rowNameStrong, textAlign: TextAlign.center)
          else if (wallet.available == 0 && wallet.pending == 0)
            Text(
              l10n.walletEmpty,
              key: const Key('wallet-empty'),
              style: AppText.rowNameStrong,
              textAlign: TextAlign.center,
            )
          else
            _withdrawButton(l10n, wallet),
        ],
      ),
    );
  }

  Widget _pendingPill(AppLocalizations l10n, WalletData wallet) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(color: const Color(0x59FFFFFF), borderRadius: BorderRadius.circular(AppRadius.md)),
      child: Row(
        children: [
          const StrokeIcon(AppIcons.clock, size: 20, color: AppColors.ink),
          const SizedBox(width: AppSpace.s3),
          Expanded(
            child: Text(
              _hoursUntil(wallet.nextReleaseAt) == 0
                  ? l10n.pendingSoon(formatRp(wallet.pending))
                  : l10n.pendingReady(formatRp(wallet.pending), _hoursUntil(wallet.nextReleaseAt)),
              style: AppText.rowName.copyWith(fontSize: 15),
            ),
          ),
        ],
      ),
    );
  }

  Widget _withdrawButton(AppLocalizations l10n, WalletData wallet) {
    return FilledButton(
      key: const Key('withdraw'),
      style: FilledButton.styleFrom(backgroundColor: AppColors.ink, minimumSize: const Size.fromHeight(54)),
      onPressed: withTap(() => _open(WithdrawScreen(services: widget.services, wallet: wallet))),
      child: Text(l10n.withdraw),
    );
  }

  Widget _openWithdrawal(AppLocalizations l10n, Withdrawal withdrawal) {
    return WhiteCard(
      padding: EdgeInsets.zero,
      child: InkWell(
        key: Key('open-withdrawal-${withdrawal.id}'),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        onTap: withTap(() => _open(WithdrawalStatusScreen(services: widget.services, withdrawalId: withdrawal.id))),
        child: Padding(
          padding: const EdgeInsets.all(AppSpace.s4),
          child: Row(
            children: [
              IconTile(
                withdrawal.method == 'bank' ? AppIcons.bank : AppIcons.phone,
                tint: AppColors.tintBlue,
                color: AppColors.brandBlue,
              ),
              const SizedBox(width: AppSpace.s3),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(withdrawal.method == 'bank' ? l10n.bankTransfer : l10n.airtime, style: AppText.rowTitle),
                    const SizedBox(height: 3),
                    Text(
                      wallet.nextPayoutAt == null
                          ? withdrawalStatusLabel(l10n, withdrawal.status)
                          : l10n.nextPayout(shortDateTime(wallet.nextPayoutAt!)),
                      style: AppText.bodyNote,
                    ),
                  ],
                ),
              ),
              Text('−${formatRp(withdrawal.amountRp)}', style: AppText.bodyStrong.copyWith(fontSize: 17)),
              const SizedBox(width: AppSpace.s2),
              const StrokeIcon(AppIcons.chevronRight, size: 18, color: AppColors.inkMuted),
            ],
          ),
        ),
      ),
    );
  }

  WalletData get wallet => _wallet!;

  /// A calm note while the account is being checked (M6). Never the reasons.
  /// Tapping it opens Help (screen-flow map: "message points to Help").
  Widget _reviewNote(AppLocalizations l10n, WalletData wallet) {
    final text = wallet.onHoldRp > 0 ? l10n.walletOnHold(formatRp(wallet.onHoldRp)) : l10n.walletUnderReview;
    return Semantics(
      button: true,
      label: '$text ${l10n.helpFaq}',
      excludeSemantics: true,
      onTap: () => HelpScreen.open(context, widget.services),
      child: Material(
        color: AppColors.tintBlue,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        child: InkWell(
          key: const Key('review-note'),
          borderRadius: BorderRadius.circular(AppRadius.lg),
          onTap: withTap(() => HelpScreen.open(context, widget.services)),
          child: Padding(
            padding: const EdgeInsets.all(AppSpace.s4),
            child: Row(
              children: [
                Expanded(child: IconNote(icon: AppIcons.clock, text: text)),
                const SizedBox(width: AppSpace.s2),
                const StrokeIcon(AppIcons.chevronRight, size: 18, color: AppColors.inkMuted),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _todayCard(AppLocalizations l10n, WalletData wallet) {
    final cap = wallet.dailyRpCap;
    final share = cap == 0 ? 0.0 : (wallet.todayRp / cap).clamp(0.0, 1.0);
    return WhiteCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.todayRp(formatRp(wallet.todayRp), formatRp(cap)),
            key: const Key('today-rp'),
            style: AppText.rowTitle,
          ),
          const SizedBox(height: 10),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: share,
              minHeight: 8,
              color: AppColors.rewardOrange,
              backgroundColor: AppColors.tintOrange,
            ),
          ),
          const SizedBox(height: 10),
          if (cap > 0 && wallet.todayRp >= cap)
            Text(l10n.capReached, key: const Key('cap-reached'), style: AppText.bodyNote.copyWith(fontWeight: FontWeight.w700))
          else
            Text(l10n.todayRpNote(formatRp(cap)), style: AppText.bodyNote),
        ],
      ),
    );
  }

  Widget _inviteEntry(AppLocalizations l10n) {
    final summary = widget.services.referrals.summary;
    if (summary == null || !summary.enabled || summary.code == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: AppSpace.s4),
      child: WhiteCard(
        padding: EdgeInsets.zero,
        child: InkWell(
          key: const Key('wallet-invite'),
          borderRadius: BorderRadius.circular(AppRadius.lg),
          onTap: withTap(() => _open(InviteScreen(services: widget.services))),
          child: Padding(
            padding: const EdgeInsets.all(AppSpace.s4),
            child: Row(
              children: [
                const IconTile(AppIcons.gift, tint: AppColors.tintOrange, color: AppColors.rewardOrangeDeep),
                const SizedBox(width: AppSpace.s3),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(l10n.inviteFriends, style: AppText.rowTitle),
                      const SizedBox(height: 3),
                      Text(
                        l10n.inviteFriendsBody(formatNaira(summary.rewardKobo), summary.playDaysNeeded),
                        style: AppText.bodyNote,
                      ),
                    ],
                  ),
                ),
                const StrokeIcon(AppIcons.chevronRight, size: 18, color: AppColors.inkMuted),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _prizesCard(AppLocalizations l10n, List<PrizePoolLine> pools) {
    return WhiteCard(
      padding: const EdgeInsets.fromLTRB(AppSpace.s4, 18, AppSpace.s4, 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(l10n.sponsorPrizes, style: AppText.shareTitle),
          const SizedBox(height: 6),
          for (final pool in pools)
            InkWell(
              key: Key('wallet-pool-${pool.id}'),
              onTap: withTap(() => _open(PrizeDetailsScreen(services: widget.services, poolId: pool.id))),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 10),
                child: Row(
                  children: [
                    const IconTile(AppIcons.trophy, tint: AppColors.tintOrange, color: AppColors.cashOutOrange),
                    const SizedBox(width: AppSpace.s3),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(pool.title, style: AppText.rowTitle),
                          const SizedBox(height: 3),
                          Text(
                            pool.periodStart != null && pool.periodStart!.isAfter(_now)
                                ? l10n.prizePoolLineStarts(pool.sponsor, formatRp(pool.totalRp), shortDate(pool.periodStart!))
                                : l10n.prizePoolLine(pool.sponsor, formatRp(pool.totalRp), shortDate(pool.periodEnd)),
                            style: AppText.bodyNote,
                          ),
                        ],
                      ),
                    ),
                    const StrokeIcon(AppIcons.chevronRight, size: 18, color: AppColors.inkMuted),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _activityCard(AppLocalizations l10n, List<ActivityItem> items) {
    return WhiteCard(
      padding: const EdgeInsets.fromLTRB(AppSpace.s4, 20, AppSpace.s4, AppSpace.s3),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(l10n.recentActivity, style: AppText.shareTitle),
          const SizedBox(height: AppSpace.s2),
          if (items.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: AppSpace.s4),
              child: Text(l10n.noActivity, style: AppText.mutedBody),
            ),
          for (var i = 0; i < items.length; i += 1) ...[
            if (i > 0) const Divider(height: 1, color: AppColors.line),
            _activityRow(l10n, items[i]),
          ],
        ],
      ),
    );
  }

  Widget _activityRow(AppLocalizations l10n, ActivityItem item) {
    final (icon, tint, color, title) = _activityLook(l10n, item);
    final status = item.withdrawalStatus;
    final String subtitle;
    Color subtitleColor = AppColors.inkMuted;
    if (status != null) {
      subtitle = '${withdrawalStatusLabel(l10n, status)} · ${shortDate(item.createdAt)}';
      if (status == 'paid') subtitleColor = AppColors.success;
    } else if (item.pendingAt(_now)) {
      subtitle = l10n.activityPending(shortDateTime(item.createdAt));
    } else {
      subtitle = shortDateTime(item.createdAt);
    }
    final positive = item.amount > 0;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 13),
      child: Row(
        children: [
          IconTile(icon, tint: tint, color: color, filled: icon == AppIcons.star),
          const SizedBox(width: AppSpace.s4),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: AppText.settingTitle.copyWith(fontSize: 16)),
                const SizedBox(height: 3),
                Text(
                  subtitle,
                  style: AppText.bodyNote.copyWith(
                    color: subtitleColor,
                    fontWeight: subtitleColor == AppColors.success ? FontWeight.w600 : null,
                  ),
                ),
              ],
            ),
          ),
          Text(
            positive ? '+${formatRp(item.amount)}' : '−${formatRp(-item.amount)}',
            style: AppText.bodyStrong.copyWith(
              fontSize: 17,
              color: positive ? AppColors.rewardOrangeDeep : AppColors.ink,
            ),
          ),
        ],
      ),
    );
  }

  (IconDraw, Color, Color, String) _activityLook(AppLocalizations l10n, ActivityItem item) {
    return switch (item.reason) {
      'prize_award' => (AppIcons.trophy, AppColors.tintOrange, AppColors.cashOutOrange, l10n.activityPrize),
      'streak' => (AppIcons.star, AppColors.tintBlue, AppColors.brandBlue, l10n.activityStreak),
      'challenge' => (AppIcons.check, AppColors.tintBlue, AppColors.brandBlue, l10n.activityChallenge),
      'referral' => (AppIcons.userPlus, AppColors.successTint, AppColors.success, l10n.activityReferral),
      'withdrawal' => (
        item.withdrawalMethod == 'bank' ? AppIcons.bank : AppIcons.phone,
        AppColors.successTint,
        AppColors.success,
        item.withdrawalMethod == 'bank' ? l10n.bankTransfer : l10n.airtime,
      ),
      'reversal' => (AppIcons.wallet, AppColors.tintBlue, AppColors.brandBlue, l10n.activityReversal),
      'adjustment' => (AppIcons.pencil, AppColors.tintBlue, AppColors.brandBlue, l10n.activityAdjustment),
      'sponsor_view' => (AppIcons.play, AppColors.tintBlue, AppColors.brandBlue, l10n.activitySponsor),
      'offer' => (AppIcons.shapes, AppColors.tintBlue, AppColors.brandBlue, l10n.activityOffer),
      _ => (AppIcons.playCircle, AppColors.tintBlue, AppColors.brandBlue, l10n.activityRound),
    };
  }
}

String withdrawalStatusLabel(AppLocalizations l10n, String status) {
  return switch (status) {
    'paid' => l10n.statusPaid,
    'failed' => l10n.statusFailed,
    'sent' || 'sending' => l10n.statusSent,
    'cancelled' => l10n.statusCancelled,
    'rejected' => l10n.statusRejected,
    _ => l10n.statusInReview,
  };
}
