import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../rounds/round_flow.dart';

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
    widget.services.rounds.syncInBackground();
  }

  Future<void> _play() async {
    if (_starting) return;
    setState(() => _starting = true);
    await startQuickRound(context, widget.services);
    if (mounted) setState(() => _starting = false);
    widget.services.rounds.syncInBackground();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpace.s5),
          child: Center(
            child: QuickRoundButton(
              label: AppLocalizations.of(context).quickRound,
              onPressed: _play,
            ),
          ),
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
