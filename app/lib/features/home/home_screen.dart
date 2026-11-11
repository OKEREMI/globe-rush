import 'package:flutter/material.dart';

import '../../core/audio/game_sounds.dart';
import '../../core/platform/game_audio.dart';
import '../../core/app_services.dart';
import '../../core/perf/frame_stats.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../daily/leaderboards_screen.dart';
import '../play/puzzle_picker_tab.dart';
import '../wallet/wallet_tab.dart';
import 'home_tab.dart';

enum AppTab { home, play, ranks, wallet }

/// The four tabs. Android's back button returns to Home before leaving the app.
class HomeScreen extends StatefulWidget {
  const HomeScreen({required this.services, this.initialTab = AppTab.home, super.key});

  final AppServices services;
  final AppTab initialTab;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> with PlaysMusic {
  @override
  MusicTrack get musicTrack => MusicTrack.home;

  late AppTab _tab = widget.initialTab;
  late final Set<AppTab> _visited = {widget.initialTab};
  int _walletVisit = 0;

  @override
  void initState() {
    super.initState();
    final services = widget.services;
    services.sync.start();
    services.home.load().then((_) => _setUpAds());
    services.settings.loadFromServer();
    _setUpReferrals();
    services.analytics.track('app_open').then((_) => services.analytics.flush());
  }

  /// Under-18s, and anyone whose age isn't known yet, get non-personalised ads.
  Future<void> _setUpAds() async {
    final ads = widget.services.ads;
    await ads.setAudience(adult: widget.services.home.data?.isAdult ?? false);
    await ads.preloadIfWifi();
  }

  /// A code from the Play Store link or typed at sign-up is claimed once.
  Future<void> _setUpReferrals() async {
    final referrals = widget.services.referrals;
    await referrals.readInstallReferrer();
    await referrals.load();
    await referrals.claimPending(enabled: referrals.summary?.enabled ?? false);
  }

  void _select(AppTab tab) {
    setState(() {
      _tab = tab;
      _visited.add(tab);
      if (tab == AppTab.wallet) _walletVisit += 1;
    });
    if (tab == AppTab.home || tab == AppTab.play) {
      widget.services.home.load();
      widget.services.boosts.load();
    }
  }

  Widget _tabBody(AppTab tab) {
    if (!_visited.contains(tab)) return const SizedBox.shrink();
    final services = widget.services;
    return switch (tab) {
      AppTab.home => HomeTab(services: services, onOpenWallet: () => _select(AppTab.wallet)),
      AppTab.play => PuzzlePickerTab(services: services),
      AppTab.ranks => LeaderboardsScreen(services: services, embedded: true),
      AppTab.wallet => WalletTab(key: ValueKey(_walletVisit), services: services),
    };
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return ListenableBuilder(
      listenable: widget.services.home,
      builder: (context, _) {
        // Under-18s have no wallet, so they get no Wallet tab.
        final showWallet = widget.services.home.data?.isAdult ?? false;
        final tabs = [
          (AppTab.home, AppIcons.home, l10n.tabHome),
          (AppTab.play, AppIcons.playCircle, l10n.tabPlay),
          (AppTab.ranks, AppIcons.bars, l10n.tabRanks),
          if (showWallet) (AppTab.wallet, AppIcons.walletTab, l10n.tabWallet),
        ];
        final tab = _tab == AppTab.wallet && !showWallet ? AppTab.home : _tab;
        return PopScope(
          canPop: tab == AppTab.home,
          onPopInvokedWithResult: (didPop, _) {
            if (!didPop) _select(AppTab.home);
          },
          child: FrameScope(
            name: tab.name,
            child: Scaffold(
              body: IndexedStack(
                index: AppTab.values.indexOf(tab),
                children: [for (final each in AppTab.values) _tabBody(each)],
              ),
              bottomNavigationBar: _BottomNav(tabs: tabs, selected: tab, onSelect: _select),
            ),
          ),
        );
      },
    );
  }
}

class _BottomNav extends StatelessWidget {
  const _BottomNav({required this.tabs, required this.selected, required this.onSelect});

  final List<(AppTab, IconDraw, String)> tabs;
  final AppTab selected;
  final ValueChanged<AppTab> onSelect;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        color: AppColors.surfaceCard,
        border: Border(top: BorderSide(color: AppColors.line)),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpace.s2),
          child: Row(
            children: [
              for (final (tab, icon, label) in tabs) Expanded(child: _item(tab, icon, label)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _item(AppTab tab, IconDraw icon, String label) {
    final active = tab == selected;
    final color = active ? AppColors.brandBlue : AppColors.inkMuted;
    return Semantics(
      button: true,
      selected: active,
      label: label,
      onTap: withTap(() => onSelect(tab)),
      excludeSemantics: true,
      child: InkWell(
        key: Key('tab-${tab.name}'),
        onTap: withTap(() => onSelect(tab)),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 15.5),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              StrokeIcon(icon, size: 22, color: color),
              const SizedBox(height: 4),
              Text(label, style: AppText.navLabel.copyWith(color: color)),
            ],
          ),
        ),
      ),
    );
  }
}

/// A rounded placeholder for loading states.
class SkeletonBox extends StatelessWidget {
  const SkeletonBox({required this.height, super.key});

  final double height;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: height,
      decoration: BoxDecoration(color: AppColors.line, borderRadius: BorderRadius.circular(20)),
    );
  }
}

/// The small card used for offline, error and account messages.
class NoticeBanner extends StatelessWidget {
  const NoticeBanner({required this.text, this.action, this.onAction, super.key});

  final String text;
  final String? action;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(color: AppColors.tintBlue, borderRadius: BorderRadius.circular(16)),
      child: Row(
        children: [
          const StrokeIcon(AppIcons.info, size: 20, color: AppColors.brandBlue),
          const SizedBox(width: 10),
          Expanded(
            child: Text(text, style: AppText.bodyNote.copyWith(color: AppColors.brandBlueDeep)),
          ),
          if (action != null)
            TextButton(
              onPressed: withTap(onAction),
              style: TextButton.styleFrom(minimumSize: const Size(44, 44)),
              child: Text(action!),
            ),
        ],
      ),
    );
  }
}
