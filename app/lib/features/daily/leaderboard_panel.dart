import 'package:flutter/material.dart';
import '../../core/audio/game_sounds.dart';
import 'package:intl/intl.dart';

import '../../core/app_services.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../wallet/money.dart' show shortDateTime;
import 'daily_repository.dart';
import 'share_text.dart';

const _avatarColors = [AppColors.puzzleYellow, AppColors.puzzleMint, AppColors.puzzlePink];
const _firstPlaceColor = AppColors.cashOutOrange;

/// A two-option switch in the style of the Daily.png Nigeria / Global tabs.
class SegmentedTabs extends StatelessWidget {
  const SegmentedTabs({
    required this.labels,
    required this.selected,
    required this.onSelect,
    super.key,
  });

  final List<String> labels;
  final int selected;
  final ValueChanged<int> onSelect;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          for (var index = 0; index < labels.length; index += 1)
            Expanded(
              child: Semantics(
                button: true,
                selected: index == selected,
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: withTap(() => onSelect(index)),
                  child: Container(
                    height: 36,
                    alignment: Alignment.center,
                    decoration: index == selected
                        ? BoxDecoration(
                            color: AppColors.surfaceCard,
                            borderRadius: BorderRadius.circular(10),
                            boxShadow: cardShadow,
                          )
                        : null,
                    child: Text(
                      labels[index],
                      style: index == selected ? AppText.tabActive : AppText.tabIdle,
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Country and global tabs, the ranked rows, and your own pinned row.
class LeaderboardPanel extends StatefulWidget {
  const LeaderboardPanel({required this.services, required this.board, super.key});

  final AppServices services;

  /// daily or weekly.
  final String board;

  @override
  State<LeaderboardPanel> createState() => _LeaderboardPanelState();
}

class _LeaderboardPanelState extends State<LeaderboardPanel> {
  static const _regions = ['country', 'global'];
  int _region = 0;
  Leaderboard? _data;
  bool _failed = false;
  bool _offline = false;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  @override
  void didUpdateWidget(LeaderboardPanel old) {
    super.didUpdateWidget(old);
    if (old.board != widget.board) _load();
  }

  void _load() {
    setState(() {
      _data = null;
      _failed = false;
    });
    _fetch();
  }

  Future<void> _fetch() async {
    try {
      final data = await widget.services.daily.leaderboard(widget.board, _regions[_region]);
      if (mounted) setState(() => _data = data);
    } on ApiException catch (error) {
      if (mounted) {
        setState(() {
          _failed = true;
          _offline = error.status == 0;
        });
      }
    }
  }

  String _format(int value) {
    return widget.board == 'daily'
        ? formatClock(value)
        : NumberFormat.decimalPattern().format(value);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SegmentedTabs(
          labels: [l10n.regionNigeria, l10n.regionGlobal],
          selected: _region,
          onSelect: (index) {
            setState(() => _region = index);
            _load();
          },
        ),
        const SizedBox(height: 10),
        Expanded(child: _body(l10n)),
      ],
    );
  }

  Widget _body(AppLocalizations l10n) {
    final data = _data;
    if (_failed) {
      return _message(_offline ? l10n.networkError : l10n.genericError, retry: l10n.retry);
    }
    if (data == null) return _skeleton();
    final youRank = data.youRank;
    final savedAt = data.savedAt;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (savedAt != null)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpace.s2),
            child: Text(
              l10n.boardLastUpdated(shortDateTime(savedAt)),
              key: const Key('board-last-updated'),
              style: AppText.caption,
              textAlign: TextAlign.center,
            ),
          ),
        Expanded(
          child: data.entries.isEmpty
              ? _message(l10n.boardEmpty)
              : ListView(
                  padding: EdgeInsets.zero,
                  children: [for (final entry in data.entries) _row(entry)],
                ),
        ),
        const SizedBox(height: 10),
        if (youRank != null) _youRow(l10n, youRank, data.youValue!) else _notRanked(l10n),
      ],
    );
  }

  Widget _skeleton() {
    return Column(
      children: [
        for (var i = 0; i < 3; i += 1)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 4),
            child: Container(
              height: 32,
              decoration: BoxDecoration(
                color: AppColors.surface,
                borderRadius: BorderRadius.circular(12),
              ),
            ),
          ),
      ],
    );
  }

  Widget _message(String text, {String? retry}) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(text, textAlign: TextAlign.center, style: AppText.mutedBody),
          if (retry != null)
            SizedBox(
              width: 160,
              child: TextButton(onPressed: withTap(_load), child: Text(retry)),
            ),
        ],
      ),
    );
  }

  Widget _row(BoardEntry entry) {
    final color = _avatarColors[(entry.rank - 1) % _avatarColors.length];
    return Padding(
      padding: const EdgeInsets.only(left: 4, right: 4, top: 6, bottom: 16),
      child: Row(
        children: [
          SizedBox(
            width: 24,
            child: Text(
              '${entry.rank}',
              style: AppText.rankNumber.copyWith(
                color: entry.rank == 1 ? _firstPlaceColor : AppColors.inkMuted,
              ),
            ),
          ),
          const SizedBox(width: AppSpace.s3),
          Container(
            width: 32,
            height: 32,
            decoration: BoxDecoration(color: color, shape: BoxShape.circle),
          ),
          const SizedBox(width: AppSpace.s3),
          Expanded(child: Text(entry.name, style: AppText.rowName)),
          Text(_format(entry.value), style: AppText.rowName),
        ],
      ),
    );
  }

  Widget _youRow(AppLocalizations l10n, int rank, int value) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
      decoration: BoxDecoration(
        color: AppColors.tintBlue,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          Text(
            '#${NumberFormat.decimalPattern().format(rank)}',
            style: AppText.rankNumber.copyWith(color: AppColors.brandBlue, fontSize: 13),
          ),
          const SizedBox(width: AppSpace.s3),
          Container(
            width: 32,
            height: 32,
            decoration: const BoxDecoration(color: AppColors.brandBlue, shape: BoxShape.circle),
          ),
          const SizedBox(width: AppSpace.s3),
          Expanded(child: Text(l10n.you, style: AppText.rowNameStrong)),
          Text(_format(value), style: AppText.rowNameStrong),
        ],
      ),
    );
  }

  Widget _notRanked(AppLocalizations l10n) {
    return Container(
      padding: const EdgeInsets.all(12),
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: AppColors.tintBlue,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(l10n.boardNotRanked, style: AppText.rowName),
    );
  }
}
