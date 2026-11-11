import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../home/home_screen.dart' show NoticeBanner, SkeletonBox;
import '../wallet/money.dart';
import '../wallet/money_widgets.dart';
import 'prize_store.dart';

/// Prize details (screen 12): the pool, the prize split, the top 10, the
/// player's place and the rules. Free entry, skill only (rule 7).
class PrizeDetailsScreen extends StatefulWidget {
  const PrizeDetailsScreen({required this.services, required this.poolId, this.pool, super.key});

  final AppServices services;
  final String poolId;

  /// Given in goldens instead of loading.
  final PrizePool? pool;

  @override
  State<PrizeDetailsScreen> createState() => _PrizeDetailsScreenState();
}

class _PrizeDetailsScreenState extends State<PrizeDetailsScreen> {
  PrizePool? _pool;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _pool = widget.pool;
    if (_pool == null) _load();
  }

  Future<void> _load() async {
    try {
      final pool = await widget.services.prizes.details(widget.poolId);
      if (mounted) setState(() => _pool = pool);
    } on Object {
      if (mounted) setState(() => _failed = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final pool = _pool;
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(AppSpace.s5, AppSpace.s6, AppSpace.s5, AppSpace.s6),
          children: [
            BackTitleBar(title: l10n.prizeTitle),
            const SizedBox(height: AppSpace.s5),
            if (_failed) NoticeBanner(text: l10n.genericError, action: l10n.retry, onAction: _load),
            if (pool == null && !_failed) const SkeletonBox(height: 180),
            if (pool != null) ..._body(l10n, pool),
          ],
        ),
      ),
    );
  }

  List<Widget> _body(AppLocalizations l10n, PrizePool pool) {
    return [
      _hero(l10n, pool),
      const SizedBox(height: AppSpace.s4),
      _placeCard(l10n, pool),
      const SizedBox(height: AppSpace.s4),
      _splitCard(l10n, pool),
      if (pool.top.isNotEmpty || pool.winners.isNotEmpty) ...[
        const SizedBox(height: AppSpace.s4),
        _topCard(l10n, pool),
      ],
      const SizedBox(height: AppSpace.s4),
      WhiteCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(l10n.rulesTitle, style: AppText.shareTitle),
            const SizedBox(height: AppSpace.s2),
            Text(pool.rules, style: AppText.consent.copyWith(fontSize: 14, height: 20 / 14)),
          ],
        ),
      ),
    ];
  }

  Widget _hero(AppLocalizations l10n, PrizePool pool) {
    return Container(
      padding: const EdgeInsets.all(22),
      decoration: BoxDecoration(color: AppColors.rewardOrange, borderRadius: BorderRadius.circular(AppRadius.hero)),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(pool.sponsor, style: AppText.rowName.copyWith(color: const Color(0xFF6B3300), fontSize: 15)),
                const SizedBox(height: 4),
                Text(pool.title, style: AppText.heading),
                const SizedBox(height: 8),
                Text(l10n.prizePoolTotal(formatRp(pool.totalRp)), style: AppText.bodyStrong),
                Text(
                  pool.notStartedAt(DateTime.now())
                      ? l10n.prizeNotStarted(shortDateTime(pool.periodStart!))
                      : l10n.prizeEnds(shortDateTime(pool.periodEnd)),
                  key: const Key('prize-period'),
                  style: AppText.rowName.copyWith(color: const Color(0xFF6B3300)),
                ),
              ],
            ),
          ),
          Container(
            width: 64,
            height: 64,
            alignment: Alignment.center,
            decoration: const BoxDecoration(color: Color(0x59FFFFFF), shape: BoxShape.circle),
            child: const StrokeIcon(AppIcons.trophy, size: 32, color: AppColors.ink),
          ),
        ],
      ),
    );
  }

  Widget _placeCard(AppLocalizations l10n, PrizePool pool) {
    final you = pool.you;
    final text = pool.adultsOnly
        ? l10n.prizeAdultsOnly
        : you == null
        ? l10n.prizeNotRanked
        : l10n.prizeYourPlace(formatRp(you.rank), formatRp(you.of ?? you.rank));
    return Container(
      key: const Key('prize-place'),
      padding: const EdgeInsets.all(AppSpace.s4),
      decoration: BoxDecoration(color: AppColors.tintBlue, borderRadius: BorderRadius.circular(AppRadius.lg)),
      child: Row(
        children: [
          const StrokeIcon(AppIcons.bars, size: 22, color: AppColors.brandBlue),
          const SizedBox(width: AppSpace.s3),
          Expanded(child: Text(text, style: AppText.rowTitle.copyWith(color: AppColors.brandBlueDeep))),
        ],
      ),
    );
  }

  Widget _splitCard(AppLocalizations l10n, PrizePool pool) {
    return WhiteCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(l10n.prizesTitle, style: AppText.shareTitle),
          const SizedBox(height: AppSpace.s2),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (var i = 0; i < pool.prizes.length; i += 1)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(color: AppColors.tintOrange, borderRadius: BorderRadius.circular(12)),
                  child: Text(
                    '${l10n.prizePlace(i + 1)}  ${l10n.rpAmount(formatRp(pool.prizes[i]))}',
                    style: AppText.rowNameStrong.copyWith(color: AppColors.rewardOrangeDeep),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _topCard(AppLocalizations l10n, PrizePool pool) {
    final rows = pool.winners.isNotEmpty ? pool.winners : pool.top;
    return WhiteCard(
      padding: const EdgeInsets.fromLTRB(AppSpace.s4, AppSpace.s4, AppSpace.s4, AppSpace.s2),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(l10n.topTen, style: AppText.shareTitle),
          const SizedBox(height: AppSpace.s2),
          for (final row in rows)
            Container(
              margin: const EdgeInsets.only(bottom: 6),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: row.isYou ? AppColors.tintBlue : Colors.transparent,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Row(
                children: [
                  SizedBox(width: 44, child: Text(l10n.prizePlace(row.rank), style: AppText.rankNumber)),
                  Expanded(
                    child: Text(
                      row.isYou ? l10n.prizeYou : '—',
                      style: row.isYou ? AppText.rowNameStrong.copyWith(color: AppColors.brandBlueDeep) : AppText.rowName,
                    ),
                  ),
                  Text(
                    row.rp != null ? l10n.rpAmount(formatRp(row.rp!)) : formatRp(row.score ?? 0),
                    style: AppText.rowNameStrong,
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
