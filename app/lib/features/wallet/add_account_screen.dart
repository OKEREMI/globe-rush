import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/app_services.dart';
import '../../core/audio/game_sounds.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import 'money_widgets.dart';
import 'wallet_store.dart';

/// Add a bank account (screen 16). The server asks the bank for the account
/// name and checks it matches the player's legal name, which is asked once.
class AddAccountScreen extends StatefulWidget {
  const AddAccountScreen({required this.services, required this.needsLegalName, super.key});

  final AppServices services;
  final bool needsLegalName;

  @override
  State<AddAccountScreen> createState() => _AddAccountScreenState();
}

class _AddAccountScreenState extends State<AddAccountScreen> {
  final _number = TextEditingController();
  final _name = TextEditingController();
  List<Bank>? _banks;
  Bank? _bank;
  bool _sending = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _number.addListener(() => setState(() => _error = null));
    _name.addListener(() => setState(() => _error = null));
    _loadBanks();
  }

  @override
  void dispose() {
    _number.dispose();
    _name.dispose();
    super.dispose();
  }

  Future<void> _loadBanks() async {
    try {
      final banks = await widget.services.wallet.banks();
      if (mounted) setState(() => _banks = banks);
    } on Object catch (error) {
      if (mounted) setState(() => _error = moneyError(AppLocalizations.of(context), error));
    }
  }

  bool get _ready =>
      _bank != null && _number.text.length == 10 && (!widget.needsLegalName || _name.text.trim().length >= 3);

  Future<void> _chooseBank() async {
    final banks = _banks;
    if (banks == null) return;
    final chosen = await showModalBottomSheet<Bank>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surfaceCard,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (context) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.7,
        builder: (context, controller) => ListView(
          controller: controller,
          padding: const EdgeInsets.symmetric(vertical: AppSpace.s4),
          children: [
            for (final bank in banks)
              ListTile(
                minTileHeight: 52,
                title: Text(bank.name, style: AppText.settingTitle),
                onTap: () => Navigator.of(context).pop(bank),
              ),
          ],
        ),
      ),
    );
    if (chosen != null) setState(() => _bank = chosen);
  }

  Future<void> _submit() async {
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      final added = await widget.services.wallet.addBank(
        bankCode: _bank!.code,
        accountNumber: _number.text,
        legalName: widget.needsLegalName ? _name.text.trim() : null,
      );
      if (mounted) Navigator.of(context).pop(added);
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
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(AppSpace.s5, AppSpace.s6, AppSpace.s5, AppSpace.s5),
          children: [
            BackTitleBar(title: l10n.addAccountTitle),
            const SizedBox(height: AppSpace.s6),
            Text(l10n.bank, style: AppText.mutedLabel.copyWith(fontSize: 14)),
            const SizedBox(height: 10),
            _bankField(l10n),
            const SizedBox(height: AppSpace.s5),
            Text(l10n.accountNumber, style: AppText.mutedLabel.copyWith(fontSize: 14)),
            const SizedBox(height: 10),
            TextField(
              key: const Key('account-number'),
              controller: _number,
              keyboardType: TextInputType.number,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
              style: AppText.field.copyWith(letterSpacing: 1.5),
              decoration: const InputDecoration(hintText: '0123456789'),
            ),
            if (widget.needsLegalName) ...[
              const SizedBox(height: AppSpace.s5),
              Text(l10n.legalName, style: AppText.mutedLabel.copyWith(fontSize: 14)),
              const SizedBox(height: 10),
              TextField(
                key: const Key('legal-name'),
                controller: _name,
                textCapitalization: TextCapitalization.words,
                inputFormatters: [LengthLimitingTextInputFormatter(120)],
                style: AppText.field,
              ),
              const SizedBox(height: 10),
              IconNote(icon: AppIcons.lock, text: l10n.legalNameNote),
            ],
            const SizedBox(height: AppSpace.s5),
            IconNote(icon: AppIcons.shield, color: AppColors.success, text: l10n.bankBody),
            const SizedBox(height: AppSpace.s6),
            if (_error != null) ...[
              Text(
                _error!,
                key: const Key('add-account-error'),
                style: AppText.bodyNote.copyWith(color: const Color(0xFFC0392B)),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: AppSpace.s3),
            ],
            FilledButton(
              key: const Key('check-account'),
              onPressed: _ready && !_sending ? withTap(_submit) : null,
              child: _sending
                  ? const SizedBox.square(
                      dimension: 22,
                      child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                    )
                  : Text(l10n.checkAccount),
            ),
          ],
        ),
      ),
    );
  }

  Widget _bankField(AppLocalizations l10n) {
    return Material(
      color: AppColors.surfaceCard,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.md),
        side: const BorderSide(color: AppColors.inputBorder, width: 2),
      ),
      child: InkWell(
        key: const Key('choose-bank'),
        borderRadius: BorderRadius.circular(AppRadius.md),
        onTap: withTap(_chooseBank),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpace.s4, vertical: 16),
          child: Row(
            children: [
              const StrokeIcon(AppIcons.bank, size: 22, color: AppColors.brandBlue),
              const SizedBox(width: AppSpace.s3),
              Expanded(
                child: Text(
                  _bank?.name ?? l10n.chooseBank,
                  style: _bank == null ? AppText.fieldHint : AppText.field,
                ),
              ),
              const StrokeIcon(AppIcons.chevronDown, size: 20, color: AppColors.inkMuted),
            ],
          ),
        ),
      ),
    );
  }
}
