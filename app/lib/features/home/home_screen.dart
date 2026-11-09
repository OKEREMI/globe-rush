import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../rounds/round_flow.dart';
import '../rounds/round_sync.dart';

/// A working Quick Round button for now. The full Home arrives in M7.
class HomeScreen extends StatefulWidget {
  const HomeScreen({required this.services, super.key});

  final AppServices services;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  bool _starting = false;

  @override
  void initState() {
    super.initState();
    widget.services.sync.start();
  }

  Future<void> _play() async {
    if (_starting) return;
    setState(() => _starting = true);
    await startQuickRound(context, widget.services);
    if (mounted) setState(() => _starting = false);
    widget.services.sync.sync();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpace.s5),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Spacer(),
              QuickRoundButton(
                label: AppLocalizations.of(context).quickRound,
                onPressed: _play,
              ),
              // The equal Spacer keeps the button centred, with or without the pill.
              Expanded(
                child: Align(
                  alignment: Alignment.topCenter,
                  child: Padding(
                    padding: const EdgeInsets.only(top: AppSpace.s4),
                    child: SyncIndicator(sync: widget.services.sync),
                  ),
                ),
              ),
            ],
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
            const StrokeIcon(AppIcons.timer, size: 18, color: AppColors.inkMuted),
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

class QuickRoundButton extends StatelessWidget {
  const QuickRoundButton({required this.label, required this.onPressed, super.key});

  final String label;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 68,
      decoration: BoxDecoration(
        color: AppColors.rewardOrangeShadow,
        borderRadius: BorderRadius.circular(AppRadius.button),
      ),
      alignment: Alignment.topCenter,
      child: Material(
        color: AppColors.rewardOrange,
        borderRadius: BorderRadius.circular(AppRadius.button),
        child: InkWell(
          key: const Key('quick-round'),
          onTap: onPressed,
          borderRadius: BorderRadius.circular(AppRadius.button),
          child: SizedBox(
            height: 64,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const FilledIcon(AppIcons.play, size: 24, color: AppColors.ink),
                const SizedBox(width: 10),
                Text(label, style: AppText.rewardButton),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
