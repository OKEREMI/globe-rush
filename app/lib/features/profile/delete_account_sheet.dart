import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/audio/game_sounds.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../wallet/money.dart';
import '../wallet/money_widgets.dart';
import '../wallet/withdraw_screen.dart';

const deleteRed = Color(0xFFC62828);

/// What the sheet ended with.
enum DeleteOutcome { deleted, withdrawFirst }

/// Delete account (decision C12): shows the balance, offers "Withdraw first"
/// at or above the minimum, and needs the forfeit acknowledged. A payout on
/// its way makes deletion wait.
class DeleteAccountSheet extends StatefulWidget {
  const DeleteAccountSheet({required this.services, this.summary, super.key});

  final AppServices services;

  /// Given in goldens instead of loading.
  final Map<String, dynamic>? summary;

  @override
  State<DeleteAccountSheet> createState() => _DeleteAccountSheetState();
}

class _DeleteAccountSheetState extends State<DeleteAccountSheet> {
  Map<String, dynamic>? _summary;
  bool _acknowledged = false;
  bool _sending = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _summary = widget.summary;
    if (_summary == null) _load();
  }

  Future<void> _load() async {
    try {
      final body = await widget.services.auth.authorizedGet('/v1/account/deletion');
      if (mounted) setState(() => _summary = body);
    } on Object catch (error) {
      if (mounted) setState(() => _error = moneyError(AppLocalizations.of(context), error));
    }
  }

  int get _rp {
    final s = _summary!;
    return (s['available_rp'] as int) + (s['pending_rp'] as int) + ((s['unsent_withdrawal_rp'] as int?) ?? 0);
  }

  Future<void> _delete() async {
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await widget.services.auth.authorizedDelete('/v1/account', {
        'confirm': 'DELETE',
        'acknowledge_forfeit': _acknowledged || _rp == 0,
      });
      if (mounted) Navigator.of(context).pop(DeleteOutcome.deleted);
    } on Object catch (error) {
      if (mounted) {
        setState(() {
          _sending = false;
          _error = moneyError(AppLocalizations.of(context), error);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final summary = _summary;
    return SafeArea(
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
            const SizedBox(height: AppSpace.s5),
            Text(l10n.deleteTitle, style: AppText.heading),
            const SizedBox(height: AppSpace.s3),
            if (summary == null && _error == null)
              const Padding(
                padding: EdgeInsets.all(AppSpace.s6),
                child: Center(child: CircularProgressIndicator()),
              ),
            if (summary != null) ..._body(l10n, summary),
            if (_error != null) ...[
              const SizedBox(height: AppSpace.s3),
              Text(
                _error!,
                key: const Key('delete-error'),
                style: AppText.bodyNote.copyWith(color: deleteRed),
                textAlign: TextAlign.center,
              ),
            ],
            const SizedBox(height: AppSpace.s2),
            TextButton(
              key: const Key('delete-cancel'),
              onPressed: withTap(() => Navigator.of(context).pop()),
              child: Text(l10n.notNow),
            ),
          ],
        ),
      ),
    );
  }

  List<Widget> _body(AppLocalizations l10n, Map<String, dynamic> summary) {
    if (summary['withdrawal_in_progress'] == true) {
      return [Text(l10n.deleteWaitPayout, key: const Key('delete-wait'), style: AppText.mutedBody)];
    }
    final rp = _rp;
    final canDelete = rp == 0 || _acknowledged;
    return [
      if (rp > 0) ...[
        Text(l10n.deleteBalance(formatRp(rp)), style: AppText.bodyStrong.copyWith(fontSize: 17)),
        const SizedBox(height: AppSpace.s2),
        if (summary['can_withdraw_first'] == true) ...[
          FilledButton(
            key: const Key('withdraw-first'),
            onPressed: withTap(() => Navigator.of(context).pop(DeleteOutcome.withdrawFirst)),
            child: Text(l10n.withdrawFirst),
          ),
          const SizedBox(height: AppSpace.s4),
        ],
        Text(l10n.deleteForfeit(formatRp(rp)), style: AppText.mutedBody),
        const SizedBox(height: AppSpace.s2),
        InkWell(
          key: const Key('delete-acknowledge'),
          onTap: withTap(() => setState(() => _acknowledged = !_acknowledged)),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Row(
              children: [
                Checkbox(
                  value: _acknowledged,
                  activeColor: deleteRed,
                  onChanged: (value) => setState(() => _acknowledged = value ?? false),
                ),
                Expanded(child: Text(l10n.deleteAcknowledge, style: AppText.settingTitle)),
              ],
            ),
          ),
        ),
      ] else
        Text(l10n.deleteNoBalance, style: AppText.mutedBody),
      const SizedBox(height: AppSpace.s4),
      FilledButton(
        key: const Key('delete-confirm'),
        style: FilledButton.styleFrom(backgroundColor: deleteRed),
        onPressed: canDelete && !_sending ? withTap(_delete) : null,
        child: _sending
            ? const SizedBox.square(
                dimension: 22,
                child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
              )
            : Text(l10n.deleteConfirm),
      ),
    ];
  }
}

/// Opens the sheet; "Withdraw first" goes straight to the Withdraw screen.
Future<DeleteOutcome?> showDeleteAccountSheet(BuildContext context, AppServices services) async {
  final outcome = await showModalBottomSheet<DeleteOutcome>(
    context: context,
    isScrollControlled: true,
    backgroundColor: AppColors.surfaceCard,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
    builder: (_) => DeleteAccountSheet(services: services),
  );
  if (outcome == DeleteOutcome.withdrawFirst && context.mounted) {
    try {
      final wallet = await services.wallet.wallet();
      if (context.mounted) {
        await Navigator.of(context).push(
          MaterialPageRoute<void>(builder: (_) => WithdrawScreen(services: services, wallet: wallet)),
        );
      }
    } on Object catch (error) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(moneyError(AppLocalizations.of(context), error))),
        );
      }
    }
  }
  return outcome;
}
