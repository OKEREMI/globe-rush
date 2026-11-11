import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/audio/game_sounds.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../help/help_screen.dart';
import 'money.dart';
import 'money_widgets.dart';
import 'wallet_store.dart';

/// Withdrawal status (screen 17): requested, safety check, sent, paid.
/// A failed, rejected or cancelled one says the points came back.
class WithdrawalStatusScreen extends StatefulWidget {
  const WithdrawalStatusScreen({required this.services, required this.withdrawalId, this.first, super.key});

  final AppServices services;
  final String withdrawalId;

  /// What the request returned, shown until the fresh copy loads.
  final Withdrawal? first;

  @override
  State<WithdrawalStatusScreen> createState() => _WithdrawalStatusScreenState();
}

class _WithdrawalStatusScreenState extends State<WithdrawalStatusScreen> {
  Withdrawal? _withdrawal;
  String? _error;

  @override
  void initState() {
    super.initState();
    _withdrawal = widget.first;
    _load();
  }

  Future<void> _load() async {
    try {
      final fresh = await widget.services.wallet.withdrawal(widget.withdrawalId);
      if (mounted) setState(() => _withdrawal = fresh);
    } on Object catch (error) {
      if (mounted && _withdrawal == null) setState(() => _error = moneyError(AppLocalizations.of(context), error));
    }
  }

  /// The step now under way: 1 safety check, 2 sending, 3 waiting for the
  /// bank or network, 4 all done.
  int _step(String status) => switch (status) {
    'paid' => 4,
    'sent' => 3,
    'approved' || 'sending' => 2,
    _ => 1,
  };

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final withdrawal = _withdrawal;
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(AppSpace.s5, AppSpace.s6, AppSpace.s5, AppSpace.s5),
          children: [
            BackTitleBar(title: l10n.withdrawalTitle),
            const SizedBox(height: AppSpace.s6),
            if (_error != null) Text(_error!, style: AppText.mutedBody),
            if (withdrawal != null) ...[
              _amountCard(l10n, withdrawal),
              const SizedBox(height: AppSpace.s4),
              if (withdrawal.returned) _returnedCard(l10n, withdrawal) else _steps(l10n, withdrawal),
              const SizedBox(height: AppSpace.s5),
              IconNote(icon: AppIcons.shield, color: AppColors.success, text: l10n.safetyNote),
            ],
            const SizedBox(height: AppSpace.s4),
            HelpLink(services: widget.services),
            const SizedBox(height: AppSpace.s2),
            FilledButton(
              key: const Key('back-to-wallet'),
              onPressed: withTap(() => Navigator.of(context).pop()),
              child: Text(l10n.backToWallet),
            ),
          ],
        ),
      ),
    );
  }

  Widget _amountCard(AppLocalizations l10n, Withdrawal withdrawal) {
    final receive = withdrawal.amountKobo - withdrawal.feeKobo;
    return WhiteCard(
      padding: const EdgeInsets.all(AppSpace.s5),
      child: Row(
        children: [
          IconTile(
            withdrawal.method == 'bank' ? AppIcons.bank : AppIcons.phone,
            tint: AppColors.tintBlue,
            color: AppColors.brandBlue,
            size: 48,
          ),
          const SizedBox(width: AppSpace.s4),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(withdrawal.method == 'bank' ? l10n.bankTransfer : l10n.airtime, style: AppText.rowTitle),
                const SizedBox(height: 4),
                Text(l10n.rpAmount(formatRp(withdrawal.amountRp)), style: AppText.heading),
                Text(l10n.nairaValue(formatNaira(receive)), style: AppText.mutedBody),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _steps(AppLocalizations l10n, Withdrawal withdrawal) {
    final step = _step(withdrawal.status);
    final hold = withdrawal.holdUntil;
    final labels = [
      (l10n.stepRequested, shortDateTime(withdrawal.createdAt)),
      (l10n.stepReview, hold != null && hold.isAfter(DateTime.now()) ? l10n.waitsUntil(shortDateTime(hold)) : null),
      (l10n.stepSent, null),
      (l10n.stepPaid, null),
    ];
    return WhiteCard(
      padding: const EdgeInsets.fromLTRB(AppSpace.s5, AppSpace.s5, AppSpace.s5, AppSpace.s2),
      child: Column(
        children: [
          for (var i = 0; i < labels.length; i += 1)
            _StepRow(
              key: Key('step-$i'),
              title: labels[i].$1,
              note: labels[i].$2,
              done: i < step,
              current: i == step,
              last: i == labels.length - 1,
            ),
        ],
      ),
    );
  }

  Widget _returnedCard(AppLocalizations l10n, Withdrawal withdrawal) {
    final body = switch (withdrawal.status) {
      'rejected' => l10n.withdrawalRejectedBody,
      'cancelled' => l10n.withdrawalCancelledBody,
      _ => l10n.withdrawalFailedBody,
    };
    return Container(
      key: const Key('withdrawal-returned'),
      padding: const EdgeInsets.all(AppSpace.s4),
      decoration: BoxDecoration(color: AppColors.tintOrange, borderRadius: BorderRadius.circular(AppRadius.lg)),
      child: IconNote(icon: AppIcons.info, color: AppColors.rewardOrangeDeep, text: body),
    );
  }
}

class _StepRow extends StatelessWidget {
  const _StepRow({
    required this.title,
    required this.note,
    required this.done,
    required this.current,
    required this.last,
    super.key,
  });

  final String title;
  final String? note;
  final bool done;
  final bool current;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final color = done || current ? AppColors.brandBlue : AppColors.switchOff;
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Column(
            children: [
              Container(
                width: 28,
                height: 28,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: done ? AppColors.brandBlue : AppColors.surfaceCard,
                  border: Border.all(color: color, width: 2.5),
                ),
                child: done
                    ? const StrokeIcon(AppIcons.check, size: 16, color: Colors.white, strokeWidth: 2.6)
                    : current
                    ? Container(
                        width: 10,
                        height: 10,
                        decoration: const BoxDecoration(color: AppColors.brandBlue, shape: BoxShape.circle),
                      )
                    : null,
              ),
              if (!last) Expanded(child: Container(width: 2.5, color: done ? AppColors.brandBlue : AppColors.line)),
            ],
          ),
          const SizedBox(width: AppSpace.s4),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.only(top: 3, bottom: 22),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: AppText.rowTitle.copyWith(color: done || current ? AppColors.ink : AppColors.inkMuted),
                  ),
                  if (note != null) ...[const SizedBox(height: 3), Text(note!, style: AppText.bodyNote)],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
