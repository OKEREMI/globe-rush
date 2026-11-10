import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../home/home_screen.dart' show SkeletonBox;
import '../wallet/money_widgets.dart';
import 'invite_widgets.dart';
import 'referral_store.dart';

/// Invite friends: the code, share buttons and each friend's progress.
/// Friends show by status only, never by name or number (privacy).
class InviteScreen extends StatefulWidget {
  const InviteScreen({required this.services, super.key});

  final AppServices services;

  @override
  State<InviteScreen> createState() => _InviteScreenState();
}

class _InviteScreenState extends State<InviteScreen> {
  @override
  void initState() {
    super.initState();
    widget.services.referrals.load();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      body: SafeArea(
        child: ListenableBuilder(
          listenable: widget.services.referrals,
          builder: (context, _) {
            final summary = widget.services.referrals.summary;
            return ListView(
              padding: const EdgeInsets.fromLTRB(AppSpace.s5, AppSpace.s6, AppSpace.s5, AppSpace.s6),
              children: [
                BackTitleBar(title: l10n.inviteFriends),
                const SizedBox(height: AppSpace.s5),
                if (summary == null) const SkeletonBox(height: 300) else ..._body(l10n, summary),
              ],
            );
          },
        ),
      ),
    );
  }

  List<Widget> _body(AppLocalizations l10n, ReferralSummary summary) {
    return [
      WhiteCard(
        padding: const EdgeInsets.fromLTRB(AppSpace.s5, 26, AppSpace.s5, 26),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(child: InviteAvatars(initials: initialsOf(widget.services.home.data?.displayName))),
            const SizedBox(height: 20),
            InviteHeadline(rewardKobo: summary.rewardKobo),
            const SizedBox(height: AppSpace.s3),
            Text(
              l10n.inviteBody(summary.playDaysNeeded),
              style: AppText.mutedBody.copyWith(fontSize: 16, height: 23 / 16),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: AppSpace.s5),
            _codeBox(l10n, summary.code ?? '—'),
            const SizedBox(height: AppSpace.s5),
            if (summary.code != null) InviteShareButtons(services: widget.services, summary: summary),
          ],
        ),
      ),
      const SizedBox(height: AppSpace.s4),
      WhiteCard(
        padding: const EdgeInsets.fromLTRB(AppSpace.s4, 18, AppSpace.s4, AppSpace.s2),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(child: Text(l10n.inviteFriends, style: AppText.shareTitle)),
                Text(
                  l10n.inviteMonthly(summary.thisMonth, summary.monthlyCap),
                  key: const Key('invite-monthly'),
                  style: AppText.caption,
                ),
              ],
            ),
            const SizedBox(height: AppSpace.s2),
            if (summary.friends.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: AppSpace.s4),
                child: Text(l10n.noFriendsYet, style: AppText.mutedBody),
              ),
            for (var i = 0; i < summary.friends.length; i += 1) ...[
              if (i > 0) const Divider(height: 1, color: AppColors.line),
              _friendRow(l10n, summary.friends[i], summary.playDaysNeeded),
            ],
          ],
        ),
      ),
      const SizedBox(height: AppSpace.s4),
      Text(l10n.inviteFinePrint, style: AppText.caption.copyWith(fontSize: 13), textAlign: TextAlign.center),
    ];
  }

  Widget _codeBox(AppLocalizations l10n, String code) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 14),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(color: AppColors.line, width: 2),
      ),
      child: Column(
        children: [
          Text(l10n.yourCode, style: AppText.mutedLabel),
          const SizedBox(height: 4),
          SelectableText(
            code,
            key: const Key('invite-code'),
            style: AppText.title.copyWith(letterSpacing: 4),
          ),
        ],
      ),
    );
  }

  Widget _friendRow(AppLocalizations l10n, ReferralFriend friend, int needed) {
    final (text, color, icon) = switch (friend.status) {
      'paid' => (l10n.friendPaid, AppColors.success, AppIcons.check),
      'qualified' || 'waiting_rate' => (l10n.friendQualified, AppColors.success, AppIcons.clock),
      'blocked' || 'rejected' => (l10n.friendBlocked, AppColors.inkMuted, AppIcons.close),
      _ when friend.playDays > 0 => (l10n.friendPlaying(friend.playDays, needed), AppColors.brandBlue, AppIcons.playCircle),
      _ => (l10n.friendJoined, AppColors.brandBlue, AppIcons.userPlus),
    };
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Row(
        children: [
          IconTile(icon, tint: AppColors.tintBlue, color: color),
          const SizedBox(width: AppSpace.s3),
          Expanded(child: Text(text, style: AppText.settingTitle.copyWith(color: color == AppColors.inkMuted ? color : AppColors.ink))),
        ],
      ),
    );
  }
}
