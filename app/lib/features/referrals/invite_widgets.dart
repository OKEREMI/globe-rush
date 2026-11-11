import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/app_services.dart';
import '../../core/audio/game_sounds.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../wallet/money.dart';
import 'referral_store.dart';

const _mint = Color(0xFF7CE0B5);
const _mintInk = Color(0xFF0E5A3A);
const _greyButton = Color(0xFFEEF0F6);

/// Up to two letters from the player's name, for the blue avatar.
String initialsOf(String? name) {
  final words = (name ?? '').trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
  if (words.isEmpty) return '?';
  if (words.length == 1) return words.first.characters.take(2).toString().toUpperCase();
  return (words[0].characters.first + words[1].characters.first).toUpperCase();
}

/// Player, gift, friend: the three overlapping circles (Referral.png).
class InviteAvatars extends StatelessWidget {
  const InviteAvatars({required this.initials, super.key});

  final String initials;

  @override
  Widget build(BuildContext context) {
    Widget ring(Widget child, double size) => Container(
      width: size + 8,
      height: size + 8,
      alignment: Alignment.center,
      decoration: const BoxDecoration(color: AppColors.surfaceCard, shape: BoxShape.circle),
      child: child,
    );
    return ExcludeSemantics(
      child: SizedBox(
        height: 72,
        width: 176,
        child: Stack(
          alignment: Alignment.center,
          children: [
            Positioned(
              left: 0,
              child: ring(
                Container(
                  width: 64,
                  height: 64,
                  alignment: Alignment.center,
                  decoration: const BoxDecoration(color: AppColors.brandBlue, shape: BoxShape.circle),
                  child: Text(initials, style: AppText.heading.copyWith(color: Colors.white)),
                ),
                64,
              ),
            ),
            Positioned(
              right: 0,
              child: ring(
                Container(
                  width: 64,
                  height: 64,
                  alignment: Alignment.center,
                  decoration: const BoxDecoration(color: _mint, shape: BoxShape.circle),
                  child: const StrokeIcon(AppIcons.userPlus, size: 30, color: _mintInk),
                ),
                64,
              ),
            ),
            ring(
              Container(
                width: 44,
                height: 44,
                alignment: Alignment.center,
                decoration: const BoxDecoration(color: AppColors.tintOrange, shape: BoxShape.circle),
                child: const StrokeIcon(AppIcons.gift, size: 22, color: AppColors.rewardOrangeDeep),
              ),
              44,
            ),
          ],
        ),
      ),
    );
  }
}

/// "Invite friends, earn ₦1,000" with the amount in deep orange.
class InviteHeadline extends StatelessWidget {
  const InviteHeadline({required this.rewardKobo, super.key});

  final int rewardKobo;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final style = AppText.title.copyWith(fontSize: 30, height: 34 / 30);
    return Text.rich(
      TextSpan(
        style: style,
        children: [
          TextSpan(text: l10n.inviteTitlePrefix),
          TextSpan(
            text: l10n.inviteAmount(formatNaira(rewardKobo)),
            style: style.copyWith(color: AppColors.rewardOrangeDeep),
          ),
        ],
      ),
      textAlign: TextAlign.center,
    );
  }
}

/// The orange Share invite button with its solid shadow, and the row of
/// share targets. Each target opens the system share sheet with the link.
class InviteShareButtons extends StatelessWidget {
  const InviteShareButtons({required this.services, required this.summary, super.key});

  final AppServices services;
  final ReferralSummary summary;

  String _text(AppLocalizations l10n) => l10n.inviteShareText(summary.code ?? '', summary.link ?? '');

  Future<void> _share(AppLocalizations l10n) async {
    services.analytics.track('invite_shared');
    await services.share.shareText(_text(l10n));
  }

  Future<void> _copy(BuildContext context, AppLocalizations l10n) async {
    await Clipboard.setData(ClipboardData(text: _text(l10n)));
    if (context.mounted) {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(l10n.linkCopied)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          button: true,
          label: l10n.shareInvite,
          onTap: withTap(() => _share(l10n)),
          excludeSemantics: true,
          child: GestureDetector(
            key: const Key('share-invite'),
            onTap: withTap(() => _share(l10n)),
            child: Container(
              height: 62,
              decoration: BoxDecoration(
                color: AppColors.rewardOrange,
                borderRadius: BorderRadius.circular(18),
                boxShadow: const [BoxShadow(color: AppColors.rewardOrangeShadow, offset: Offset(0, 5))],
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const StrokeIcon(AppIcons.share, size: 24, color: AppColors.ink, strokeWidth: 2.2),
                  const SizedBox(width: AppSpace.s3),
                  Text(l10n.shareInvite, style: AppText.rewardButton.copyWith(fontSize: 24)),
                ],
              ),
            ),
          ),
        ),
        const SizedBox(height: AppSpace.s6),
        LayoutBuilder(
          builder: (context, constraints) {
            // 18 points between targets, less on a narrow card.
            final gap = ((constraints.maxWidth - 5 * 48) / 5).clamp(4.0, 18.0);
            return Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                for (final (key, icon, label) in [
                  ('whatsapp', AppIcons.whatsapp, l10n.shareWhatsApp),
                  ('x', AppIcons.close, l10n.shareX),
                  ('instagram', AppIcons.instagram, l10n.shareInstagram),
                  ('sms', AppIcons.chat, l10n.shareSms),
                ])
                  _target(key, icon, label, gap, () => _share(l10n)),
                _target('copy', AppIcons.copy, l10n.copyLink, gap, () => _copy(context, l10n)),
              ],
            );
          },
        ),
      ],
    );
  }

  Widget _target(String key, IconDraw icon, String label, double gap, VoidCallback onTap) {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: gap / 2),
      child: Semantics(
        button: true,
        label: label,
        onTap: withTap(onTap),
        excludeSemantics: true,
        child: InkWell(
          key: Key('share-$key'),
          customBorder: const CircleBorder(),
          onTap: withTap(onTap),
          child: Container(
            width: 48,
            height: 48,
            alignment: Alignment.center,
            decoration: const BoxDecoration(color: _greyButton, shape: BoxShape.circle),
            child: StrokeIcon(icon, size: 22, color: AppColors.inkMuted),
          ),
        ),
      ),
    );
  }
}
