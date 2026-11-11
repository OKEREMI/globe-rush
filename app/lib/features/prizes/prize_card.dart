import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/audio/game_sounds.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../wallet/money.dart';
import 'prize_details_screen.dart';
import 'prize_store.dart';

/// The sponsor prize line on Result (Result.png). Adults only; hidden when
/// there is no live pool for this mode or the player has no place yet.
class PrizeCard extends StatefulWidget {
  const PrizeCard({required this.services, required this.mode, this.pools, super.key});

  final AppServices services;
  final String mode;

  /// Given in tests and goldens instead of loading.
  final List<PrizePool>? pools;

  @override
  State<PrizeCard> createState() => _PrizeCardState();
}

class _PrizeCardState extends State<PrizeCard> {
  PrizePool? _pool;

  @override
  void initState() {
    super.initState();
    if (widget.pools != null) {
      _pool = _pick(widget.pools!);
    } else if (widget.services.home.data?.isAdult ?? false) {
      widget.services.prizes.live().then((pools) {
        if (mounted) setState(() => _pool = _pick(pools));
      });
    }
  }

  PrizePool? _pick(List<PrizePool> pools) {
    for (final pool in pools) {
      if (pool.mode == widget.mode && pool.you != null) return pool;
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final pool = _pool;
    if (pool == null) return const SizedBox.shrink();
    final l10n = AppLocalizations.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: AppSpace.s4),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          key: const Key('prize-card'),
          borderRadius: BorderRadius.circular(AppRadius.lg),
          onTap: withTap(
            () => Navigator.of(context).push(
              MaterialPageRoute<void>(builder: (_) => PrizeDetailsScreen(services: widget.services, poolId: pool.id)),
            ),
          ),
          child: Ink(
            padding: const EdgeInsets.fromLTRB(AppSpace.s5, AppSpace.s4, AppSpace.s4, AppSpace.s4),
            decoration: BoxDecoration(
              color: AppColors.surfaceCard,
              borderRadius: BorderRadius.circular(AppRadius.lg),
              boxShadow: cardShadow,
            ),
            child: Row(
              children: [
                const StrokeIcon(AppIcons.trophy, size: 24, color: AppColors.cashOutOrange),
                const SizedBox(width: AppSpace.s4),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        l10n.prizeCardTitle(pool.title, formatRp(pool.you!.rank)),
                        style: AppText.rowTitle.copyWith(fontSize: 16, height: 20 / 16),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        l10n.prizeCardBody(pool.winnersCount, pool.sponsor, shortDate(pool.periodEnd)),
                        style: AppText.mutedBody.copyWith(fontSize: 14, height: 18 / 14),
                      ),
                    ],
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
