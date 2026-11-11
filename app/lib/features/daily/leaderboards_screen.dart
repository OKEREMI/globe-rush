import 'package:flutter/material.dart';

import '../../core/audio/game_sounds.dart';
import '../../core/app_services.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import 'leaderboard_panel.dart';

/// No mockup exists for this screen; it follows the style of Daily.png.
class LeaderboardsScreen extends StatefulWidget {
  const LeaderboardsScreen({
    required this.services,
    this.embedded = false,
    super.key,
  });

  final AppServices services;

  /// True in the Ranks tab, where the bottom nav replaces the back button.
  final bool embedded;

  @override
  State<LeaderboardsScreen> createState() => _LeaderboardsScreenState();
}

class _LeaderboardsScreenState extends State<LeaderboardsScreen> {
  static const _boards = ['daily', 'weekly'];
  int _board = 0;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      backgroundColor: AppColors.brandBlue,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpace.s5,
            vertical: AppSpace.s6,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              BlueTopBar(title: l10n.leaderboards, showBack: !widget.embedded),
              const SizedBox(height: AppSpace.s4),
              Expanded(
                child: Container(
                  padding: const EdgeInsets.all(AppSpace.s4),
                  decoration: BoxDecoration(
                    color: AppColors.surfaceCard,
                    borderRadius: BorderRadius.circular(24),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      SegmentedTabs(
                        labels: [l10n.boardToday, l10n.boardWeek],
                        selected: _board,
                        onSelect: (index) => setState(() => _board = index),
                      ),
                      const SizedBox(height: 10),
                      Expanded(
                        child: LeaderboardPanel(
                          key: ValueKey(_boards[_board]),
                          services: widget.services,
                          board: _boards[_board],
                        ),
                      ),
                    ],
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

/// The back button and centred title used on blue screens.
class BlueTopBar extends StatelessWidget {
  const BlueTopBar({required this.title, this.showBack = true, super.key});

  final String title;
  final bool showBack;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        if (!showBack) const SizedBox(width: 44, height: 44),
        if (showBack)
          Semantics(
            button: true,
            label: AppLocalizations.of(context).back,
            onTap: withTap(() => Navigator.of(context).pop()),
            excludeSemantics: true,
            child: GestureDetector(
              onTap: withTap(() => Navigator.of(context).pop()),
              child: Container(
                width: 44,
                height: 44,
                alignment: Alignment.center,
                decoration: const BoxDecoration(
                  color: Color(0x29FFFFFF),
                  shape: BoxShape.circle,
                ),
                child: const StrokeIcon(
                  AppIcons.back,
                  size: 20,
                  color: Colors.white,
                  strokeWidth: 2.4,
                ),
              ),
            ),
          ),
        Expanded(
          child: Text(
            title,
            textAlign: TextAlign.center,
            style: AppText.screenTitleOnBlue,
          ),
        ),
        const SizedBox(width: 44),
      ],
    );
  }
}
