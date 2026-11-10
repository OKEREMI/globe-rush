import 'package:flutter/material.dart';

import '../../core/ads/ads_controller.dart';
import '../../core/app_services.dart';
import '../../core/audio/game_sounds.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';

/// Screen 13: says exactly what the video gives, with a clear No option.
/// Nothing plays unless the player taps Watch. Returns true once the server
/// has verified the video and the boost is ready. No mockup: follows the
/// existing sheets and tokens.
Future<bool> showBoostOffer(
  BuildContext context,
  AppServices services, {
  required String reward,
  int streakDays = 0,
}) async {
  services.analytics.track('ad_offer_shown', type: reward);
  final ready = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    backgroundColor: AppColors.surfaceCard,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.hero)),
    ),
    builder: (_) => BoostOfferSheet(services: services, reward: reward, streakDays: streakDays),
  );
  return ready ?? false;
}

enum _SheetState { offer, loading, onItsWay, noVideo, limit, notGranted, offline }

class BoostOfferSheet extends StatefulWidget {
  const BoostOfferSheet({
    required this.services,
    required this.reward,
    this.streakDays = 0,
    this.initialState,
    super.key,
  });

  final AppServices services;
  final String reward;
  final int streakDays;

  /// For golden tests of each state.
  final String? initialState;

  @override
  State<BoostOfferSheet> createState() => _BoostOfferSheetState();
}

class _BoostOfferSheetState extends State<BoostOfferSheet> {
  late _SheetState _state = _SheetState.values.firstWhere(
    (state) => state.name == widget.initialState,
    orElse: () => _SheetState.offer,
  );
  String? _token;

  @override
  void initState() {
    super.initState();
    widget.services.ads.loadForOffer();
  }

  Future<void> _watch() async {
    final ads = widget.services.ads;
    setState(() => _state = _SheetState.loading);
    VideoOutcome outcome;
    try {
      final offer = await ads.requestBoostToken(widget.reward);
      _token = offer!.token;
      outcome = await ads.watch(offer, reward: widget.reward);
    } on ApiException catch (error) {
      outcome = AdsController.refusal(error);
    }
    _show(outcome);
  }

  Future<void> _checkAgain() async {
    final token = _token;
    if (token == null) return;
    setState(() => _state = _SheetState.loading);
    _show(await widget.services.ads.waitForServer(token));
  }

  void _show(VideoOutcome outcome) {
    if (!mounted) return;
    if (outcome == VideoOutcome.ready) {
      widget.services.boosts.load(force: true);
      Navigator.of(context).pop(true);
      return;
    }
    setState(() {
      _state = switch (outcome) {
        VideoOutcome.onItsWay => _SheetState.onItsWay,
        VideoOutcome.limit => _SheetState.limit,
        VideoOutcome.notGranted => _SheetState.notGranted,
        VideoOutcome.offline => _SheetState.offline,
        _ => _SheetState.noVideo,
      };
    });
  }

  (IconDraw, String, String) _copy(AppLocalizations l10n) => switch (widget.reward) {
    'hint' => (AppIcons.bulb, l10n.boostHintTitle, l10n.boostHintBody),
    'streak_save' => (AppIcons.flame, l10n.boostStreakTitle(widget.streakDays), l10n.boostStreakBody),
    _ => (AppIcons.timer, l10n.boostPlusTitle, l10n.boostPlusBody),
  };

  String? _message(AppLocalizations l10n) => switch (_state) {
    _SheetState.onItsWay => l10n.videoOnItsWay,
    _SheetState.noVideo => l10n.videoNone,
    _SheetState.limit => l10n.videoLimit,
    _SheetState.notGranted => l10n.videoNotGranted,
    _SheetState.offline => l10n.offlineBanner,
    _ => null,
  };

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final (icon, title, body) = _copy(l10n);
    final message = _message(l10n);
    final canWatch = _state == _SheetState.offer || _state == _SheetState.loading;
    final left = widget.services.boosts.videosLeft;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(AppSpace.s6, AppSpace.s6, AppSpace.s6, AppSpace.s4),
        child: Column(
          key: const Key('boost-sheet'),
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Container(
                  width: 56,
                  height: 56,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: AppColors.tintBlue,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: StrokeIcon(icon, size: 28, color: AppColors.brandBlue),
                ),
                const SizedBox(width: 14),
                Expanded(child: Text(title, style: AppText.heading)),
              ],
            ),
            const SizedBox(height: AppSpace.s4),
            Text(body, style: AppText.body),
            const SizedBox(height: AppSpace.s3),
            Text(l10n.boostRule, style: AppText.bodyNote),
            if (left > 0 && canWatch) ...[
              const SizedBox(height: AppSpace.s2),
              Text(l10n.videosLeft(left), style: AppText.caption),
            ],
            if (message != null) ...[
              const SizedBox(height: AppSpace.s4),
              Container(
                key: const Key('boost-sheet-message'),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: AppColors.tintBlue,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Text(message, style: AppText.bodyNote.copyWith(color: AppColors.brandBlueDeep)),
              ),
            ],
            const SizedBox(height: AppSpace.s5),
            if (canWatch)
              FilledButton(
                key: const Key('watch-video'),
                onPressed: _state == _SheetState.loading ? null : withTap(_watch),
                child: _state == _SheetState.loading
                    ? Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const SizedBox.square(
                            dimension: 20,
                            child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                          ),
                          const SizedBox(width: AppSpace.s3),
                          Text(l10n.loadingVideo),
                        ],
                      )
                    : Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const FilledIcon(AppIcons.play, size: 18, color: Colors.white),
                          const SizedBox(width: AppSpace.s2),
                          Text(l10n.watchVideo),
                        ],
                      ),
              ),
            if (_state == _SheetState.onItsWay)
              FilledButton(
                key: const Key('sheet-check-again'),
                onPressed: withTap(_checkAgain),
                child: Text(l10n.checkAgain),
              ),
            const SizedBox(height: AppSpace.s2),
            TextButton(
              key: const Key('no-thanks'),
              style: TextButton.styleFrom(minimumSize: const Size(44, 48)),
              onPressed: withTap(() => Navigator.of(context).pop(false)),
              child: Text(canWatch || _state == _SheetState.onItsWay ? l10n.noThanks : l10n.close),
            ),
          ],
        ),
      ),
    );
  }
}
