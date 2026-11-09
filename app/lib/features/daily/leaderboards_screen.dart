import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import 'leaderboard_panel.dart';

/// No mockup exists for this screen; it follows the style of Daily.png.
class LeaderboardsScreen extends StatefulWidget {
  const LeaderboardsScreen({required this.services, super.key});

  final AppServices services;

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
          padding: const EdgeInsets.symmetric(horizontal: AppSpace.s5, vertical: AppSpace.s6),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              BlueTopBar(title: l10n.leaderboards),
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
  const BlueTopBar({required this.title, super.key});

  final String title;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Semantics(
          button: true,
          label: AppLocalizations.of(context).back,
          excludeSemantics: true,
          child: GestureDetector(
            onTap: () => Navigator.of(context).pop(),
            child: Container(
              width: 44,
              height: 44,
              alignment: Alignment.center,
              decoration: const BoxDecoration(color: Color(0x29FFFFFF), shape: BoxShape.circle),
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
