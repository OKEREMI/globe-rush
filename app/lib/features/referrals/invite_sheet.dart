import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/audio/game_sounds.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import 'invite_widgets.dart';
import 'referral_store.dart';

/// The invite pop-up (Referral.png): a bottom sheet over the dimmed screen.
class InviteSheet extends StatelessWidget {
  const InviteSheet({required this.services, required this.summary, super.key});

  final AppServices services;
  final ReferralSummary summary;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Container(
      decoration: const BoxDecoration(
        color: AppColors.surfaceCard,
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      child: SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(24, 12, 24, AppSpace.s5),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 5,
                  decoration: BoxDecoration(color: AppColors.line, borderRadius: BorderRadius.circular(3)),
                ),
              ),
              const SizedBox(height: 26),
              Center(child: InviteAvatars(initials: initialsOf(services.home.data?.displayName))),
              const SizedBox(height: 22),
              InviteHeadline(rewardKobo: summary.rewardKobo),
              const SizedBox(height: AppSpace.s3),
              Text(
                l10n.inviteBody(summary.playDaysNeeded),
                style: AppText.mutedBody.copyWith(fontSize: 16, height: 23 / 16),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 22),
              InviteShareButtons(services: services, summary: summary),
              const SizedBox(height: AppSpace.s4),
              TextButton(
                key: const Key('invite-not-now'),
                onPressed: withTap(() => Navigator.of(context).pop()),
                child: Text(l10n.notNow, style: AppText.secondaryButton.copyWith(fontSize: 17)),
              ),
              const SizedBox(height: AppSpace.s2),
              Text(l10n.inviteFinePrint, style: AppText.caption.copyWith(fontSize: 13), textAlign: TextAlign.center),
            ],
          ),
        ),
      ),
    );
  }
}

Future<void> showInviteSheet(BuildContext context, AppServices services, ReferralSummary summary) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    barrierColor: const Color(0x8C9A9DB0),
    builder: (_) => InviteSheet(services: services, summary: summary),
  );
}

/// Offers the invite at a quiet, happy moment, if the rules allow (E10).
Future<void> maybeOfferInvite(BuildContext context, AppServices services, InviteMoment moment) async {
  if (!(services.home.data?.isAdult ?? false) && moment == InviteMoment.payoutArrived) return;
  final store = services.referrals;
  if (store.summary == null) await store.load();
  final config = services.config.current?.values ?? const {};
  final allowed = store.shouldOffer(
    moment: moment,
    joinedAt: services.home.data?.joinedAt,
    justWatchedVideo: services.ads.justWatchedVideo,
    minAccountDays: (config['invite_min_account_days'] as int?) ?? 2,
    everyDays: (config['invite_every_days'] as int?) ?? 3,
  );
  final summary = store.summary;
  if (!allowed || summary == null || !context.mounted) return;
  await store.markShown();
  services.analytics.track('invite_offered', type: moment.name);
  if (context.mounted) await showInviteSheet(context, services, summary);
}

/// Offers the invite once, just after [child] first shows, when [when] holds.
class InviteTrigger extends StatefulWidget {
  const InviteTrigger({
    required this.services,
    required this.moment,
    required this.when,
    required this.child,
    super.key,
  });

  final AppServices services;
  final InviteMoment moment;
  final bool when;
  final Widget child;

  @override
  State<InviteTrigger> createState() => _InviteTriggerState();
}

class _InviteTriggerState extends State<InviteTrigger> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    // A short pause lets the score land before anything slides up.
    if (widget.when) {
      _timer = Timer(const Duration(milliseconds: 900), () {
        if (mounted) maybeOfferInvite(context, widget.services, widget.moment);
      });
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
