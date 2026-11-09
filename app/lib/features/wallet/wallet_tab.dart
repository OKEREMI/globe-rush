import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../core/app_services.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../home/home_screen.dart';

/// Part 1 of the wallet: the real balance only. Withdrawals arrive in M5.
class WalletTab extends StatefulWidget {
  const WalletTab({required this.services, super.key});

  final AppServices services;

  @override
  State<WalletTab> createState() => _WalletTabState();
}

class _WalletTabState extends State<WalletTab> {
  Map<String, dynamic>? _wallet;
  bool _failed = false;
  bool _offline = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final body = await widget.services.auth.authorizedGet('/v1/wallet');
      if (mounted) {
        setState(() {
          _wallet = body;
          _failed = false;
          _offline = false;
        });
      }
    } on ApiException catch (error) {
      if (mounted) {
        setState(() {
          _failed = true;
          _offline = error.status == 0;
        });
      }
    }
  }

  int? _hoursUntil(String? iso) {
    if (iso == null) return null;
    final minutes = DateTime.parse(iso).difference(DateTime.now()).inMinutes;
    return minutes <= 0 ? 0 : (minutes / 60).ceil();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final wallet = _wallet;
    return SafeArea(
      bottom: false,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(AppSpace.s5, AppSpace.s6, AppSpace.s5, AppSpace.s6),
        children: [
          Text(l10n.tabWallet, style: AppText.title),
          const SizedBox(height: AppSpace.s4),
          if (_failed) ...[
            NoticeBanner(
              text: _offline ? l10n.offlineBanner : l10n.genericError,
              action: l10n.retry,
              onAction: _load,
            ),
            const SizedBox(height: AppSpace.s4),
          ],
          if (wallet != null)
            _balanceCard(l10n, wallet)
          else if (!_failed)
            const SkeletonBox(height: 220),
          const SizedBox(height: AppSpace.s4),
          _infoCard(l10n),
        ],
      ),
    );
  }

  Widget _balanceCard(AppLocalizations l10n, Map<String, dynamic> wallet) {
    final format = NumberFormat.decimalPattern();
    final pending = wallet['pending'] as int;
    final hours = _hoursUntil(wallet['next_release_at'] as String?);
    final frozen = wallet['frozen'] as bool;
    return Container(
      padding: const EdgeInsets.all(22),
      decoration: BoxDecoration(
        color: AppColors.rewardOrange,
        borderRadius: BorderRadius.circular(AppRadius.hero),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(l10n.walletAvailable, style: AppText.rowName),
          const SizedBox(height: 4),
          Text(
            l10n.rpAmount(format.format(wallet['available'] as int)),
            style: AppText.logo.copyWith(color: AppColors.ink),
          ),
          if (pending > 0) ...[
            const SizedBox(height: AppSpace.s3),
            _pendingPill(l10n, format.format(pending), hours ?? 0),
          ],
          const SizedBox(height: AppSpace.s3),
          Text(
            frozen ? l10n.accountFrozen : l10n.withdrawalsComingSoon,
            style: AppText.rowNameStrong,
            textAlign: TextAlign.center,
          ),
        ],
      ),
    );
  }

  Widget _pendingPill(AppLocalizations l10n, String pending, int hours) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: const Color(0x4DFFFFFF),
        borderRadius: BorderRadius.circular(AppRadius.md),
      ),
      child: Row(
        children: [
          const StrokeIcon(AppIcons.clock, size: 18, color: AppColors.ink),
          const SizedBox(width: AppSpace.s2),
          Expanded(child: Text(l10n.pendingReady(pending, hours), style: AppText.rowName)),
        ],
      ),
    );
  }

  Widget _infoCard(AppLocalizations l10n) {
    return Container(
      padding: const EdgeInsets.all(AppSpace.s4),
      decoration: BoxDecoration(
        color: AppColors.surfaceCard,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        boxShadow: cardShadow,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const StrokeIcon(AppIcons.info, size: 20, color: AppColors.brandBlue),
          const SizedBox(width: AppSpace.s3),
          Expanded(child: Text(l10n.walletInfo, style: AppText.consent.copyWith(fontSize: 14))),
        ],
      ),
    );
  }
}
