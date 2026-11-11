import 'package:flutter/material.dart';

import '../../core/audio/game_sounds.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import 'bank_avatar.dart';
import 'money_widgets.dart';
import 'wallet_store.dart';

/// Matches a bank by name (ignoring case, spaces and dashes) or by code.
bool bankMatches(Bank bank, String query) {
  String squash(String text) => text.toLowerCase().replaceAll(RegExp(r'[\s\-]'), '');
  final q = squash(query);
  if (q.isEmpty) return true;
  return squash(bank.name).contains(q) || bank.code == query.trim();
}

/// Choose your bank (no mockup: follows Withdraw.png). The most-used banks
/// first, then every other bank Flutterwave supports, A–Z, with a search box.
class BankPickerScreen extends StatefulWidget {
  const BankPickerScreen({required this.list, this.initialQuery = '', super.key});

  final BankList list;

  /// Given in golden tests to show a search in progress.
  final String initialQuery;

  @override
  State<BankPickerScreen> createState() => _BankPickerScreenState();
}

class _BankPickerScreenState extends State<BankPickerScreen> {
  late final _search = TextEditingController(text: widget.initialQuery);

  @override
  void initState() {
    super.initState();
    _search.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final query = _search.text.trim();
    final banks = widget.list.banks;
    final List<Widget> rows;
    if (query.isEmpty) {
      final pinned = banks.where((b) => b.pinned != null).toList();
      final rest = banks.where((b) => b.pinned == null).toList();
      rows = [
        if (pinned.isNotEmpty) _header(l10n.mostUsedBanks),
        ...pinned.map(_row),
        if (rest.isNotEmpty) _header(l10n.allBanks),
        ...rest.map(_row),
      ];
    } else {
      final found = banks.where((b) => bankMatches(b, query)).toList();
      rows = found.isEmpty
          ? [
              Padding(
                key: const Key('no-bank-match'),
                padding: const EdgeInsets.symmetric(vertical: AppSpace.s6),
                child: Text(l10n.noBankMatch(query), style: AppText.mutedBody, textAlign: TextAlign.center),
              ),
            ]
          : found.map(_row).toList();
    }
    return Scaffold(
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(AppSpace.s5, AppSpace.s6, AppSpace.s5, AppSpace.s4),
              child: BackTitleBar(title: l10n.chooseBank),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(AppSpace.s5, 0, AppSpace.s5, AppSpace.s3),
              child: TextField(
                key: const Key('bank-search'),
                controller: _search,
                autofocus: false,
                textInputAction: TextInputAction.search,
                style: AppText.input,
                decoration: InputDecoration(
                  hintText: l10n.bankSearchHint,
                  prefixIcon: const Padding(
                    padding: EdgeInsets.all(12),
                    child: StrokeIcon(AppIcons.search, size: 22, color: AppColors.inkMuted),
                  ),
                  suffixIcon: query.isEmpty
                      ? null
                      : IconButton(
                          key: const Key('clear-bank-search'),
                          tooltip: l10n.clearSearch,
                          onPressed: _search.clear,
                          icon: const StrokeIcon(AppIcons.close, size: 20, color: AppColors.inkMuted),
                        ),
                ),
              ),
            ),
            Expanded(
              child: ListView(
                key: const Key('bank-list'),
                padding: const EdgeInsets.fromLTRB(AppSpace.s5, 0, AppSpace.s5, AppSpace.s6),
                children: [WhiteCard(padding: const EdgeInsets.symmetric(horizontal: AppSpace.s4, vertical: 6), child: Column(children: rows))],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _header(String text) {
    return Padding(
      padding: const EdgeInsets.only(top: 14, bottom: 6),
      child: Align(alignment: Alignment.centerLeft, child: Text(text, style: AppText.mutedLabel.copyWith(fontSize: 14))),
    );
  }

  Widget _row(Bank bank) {
    return Semantics(
      button: true,
      label: bank.name,
      onTap: withTap(() => Navigator.of(context).pop(bank)),
      excludeSemantics: true,
      child: InkWell(
        key: Key('bank-${bank.code}'),
        borderRadius: BorderRadius.circular(AppRadius.md),
        onTap: withTap(() => Navigator.of(context).pop(bank)),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Row(
              children: [
                BankAvatar(bank: bank, showLogo: widget.list.logos),
                const SizedBox(width: AppSpace.s3),
                Expanded(child: Text(bank.name, style: AppText.settingTitle.copyWith(fontSize: 16))),
                const StrokeIcon(AppIcons.chevronRight, size: 18, color: AppColors.inkMuted),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
