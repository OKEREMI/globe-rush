import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/audio/game_sounds.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../wallet/money.dart';
import 'notices_store.dart';

/// Prizes won and withdrawals finished, shown on Home (decision C8).
class NoticesCard extends StatelessWidget {
  const NoticesCard({required this.services, super.key});

  final AppServices services;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return ListenableBuilder(
      listenable: services.notices,
      builder: (context, _) {
        final notices = services.notices.notices;
        if (notices.isEmpty) return const SizedBox.shrink();
        return Padding(
          padding: const EdgeInsets.only(bottom: AppSpace.s4),
          child: Container(
            key: const Key('notices'),
            padding: const EdgeInsets.fromLTRB(AppSpace.s4, AppSpace.s3, AppSpace.s2, AppSpace.s2),
            decoration: BoxDecoration(color: AppColors.tintOrange, borderRadius: BorderRadius.circular(AppRadius.lg)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (final notice in notices.take(3))
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 6),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        StrokeIcon(_icon(notice), size: 20, color: AppColors.rewardOrangeDeep),
                        const SizedBox(width: AppSpace.s3),
                        Expanded(
                          child: Text(
                            _text(l10n, notice),
                            style: AppText.rowName.copyWith(height: 20 / 14, color: AppColors.ink),
                          ),
                        ),
                      ],
                    ),
                  ),
                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton(
                    key: const Key('dismiss-notices'),
                    style: TextButton.styleFrom(minimumSize: const Size(44, 44), foregroundColor: AppColors.rewardOrangeDeep),
                    onPressed: withTap(services.notices.dismissAll),
                    child: Text(l10n.dismiss),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  IconDraw _icon(Notice notice) {
    if (notice.kind == 'prize') return AppIcons.trophy;
    return notice.isPayoutPaid ? AppIcons.check : AppIcons.info;
  }

  String _text(AppLocalizations l10n, Notice notice) {
    if (notice.kind == 'prize') return l10n.noticePrize(formatRp(notice.rp), notice.title ?? '', notice.rank ?? 0);
    return switch (notice.status) {
      'paid' => l10n.noticePaid(formatRp(notice.rp)),
      'rejected' => l10n.noticeRejected,
      _ => l10n.noticeFailed,
    };
  }
}
