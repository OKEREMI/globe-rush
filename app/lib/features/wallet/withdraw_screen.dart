import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/app_services.dart';
import '../../core/audio/game_sounds.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import 'add_account_screen.dart';
import 'money.dart';
import 'money_widgets.dart';
import 'wallet_store.dart';
import 'verify_identity_screen.dart';
import 'withdrawal_status_screen.dart';

/// Withdraw (Withdraw.png). The app only asks; the server checks the
/// minimum, balance, holds and limits, and pays once per idempotency key.
class WithdrawScreen extends StatefulWidget {
  const WithdrawScreen({required this.services, required this.wallet, super.key});

  final AppServices services;
  final WalletData wallet;

  @override
  State<WithdrawScreen> createState() => _WithdrawScreenState();
}

class _WithdrawScreenState extends State<WithdrawScreen> {
  String _method = 'airtime';
  final _amount = TextEditingController();
  List<Destination> _banks = const [];
  bool _hasLegalName = false;
  bool _sending = false;
  String? _error;

  /// Kept across retries of the same request, so a timeout never pays twice.
  String? _key;

  WalletData get _wallet => widget.wallet;

  @override
  void initState() {
    super.initState();
    final presets = _presets();
    _amount.text = (presets.length > 1 ? presets[1] : _wallet.available).toString();
    _amount.addListener(_changed);
    _loadDestinations();
  }

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  Future<void> _loadDestinations() async {
    try {
      final (list, hasName) = await widget.services.wallet.destinations();
      if (!mounted) return;
      setState(() {
        _banks = list.where((d) => d.method == 'bank').toList();
        _hasLegalName = hasName;
      });
    } on Object {
      // Offline: the bank option shows "Add a bank account" until it loads.
    }
  }

  void _changed() => setState(() {
    _key = null;
    _error = null;
  });

  void _select(String method) {
    setState(() {
      _method = method;
      _key = null;
      _error = null;
    });
  }

  int get _amountRp => int.tryParse(_amount.text.replaceAll(',', '')) ?? 0;

  int? _minRp(String method) => koboToRp(_wallet.rate, _wallet.methods[method]?.minKobo);

  /// Round amounts at and above the minimum, then everything.
  List<int> _presets() {
    final min = _minRp(_method) ?? 0;
    final step = min <= 0 ? 1000 : min;
    return [step, step * 2].where((amount) => amount < _wallet.available).toList();
  }

  Future<void> _addBank() async {
    final added = await Navigator.of(context).push<Destination>(
      MaterialPageRoute(builder: (_) => AddAccountScreen(services: widget.services, needsLegalName: !_hasLegalName)),
    );
    if (added != null && mounted) {
      setState(() {
        _banks = [..._banks, added];
        _hasLegalName = true;
        _method = 'bank';
      });
    }
  }

  Future<void> _confirm() async {
    final l10n = AppLocalizations.of(context);
    final min = _minRp(_method);
    if (min != null && _amountRp < min) {
      setState(() => _error = l10n.errBelowMinimum);
      return;
    }
    if (_amountRp > _wallet.available) {
      setState(() => _error = l10n.errInsufficient);
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    final store = widget.services.wallet;
    try {
      final destination = _method == 'airtime' ? await store.airtimeDestination() : _banks.last.id;
      final key = _key ??= newIdempotencyKey();
      final withdrawal = await store.withdraw(key: key, destinationId: destination, amountRp: _amountRp);
      if (!mounted) return;
      await Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(
          builder: (_) => WithdrawalStatusScreen(services: widget.services, withdrawalId: withdrawal.id, first: withdrawal),
        ),
      );
    } on ApiException catch (error) {
      if (error.code == 'id_check_required' && mounted) {
        setState(() => _sending = false);
        await _verifyIdentity();
        return;
      }
      _showError(l10n, error);
    } on Object catch (error) {
      _showError(l10n, error);
    }
  }

  void _showError(AppLocalizations l10n, Object error) {
    if (!mounted) return;
    setState(() {
      _sending = false;
      _error = moneyError(l10n, error);
    });
  }

  /// A larger withdrawal needs an identity check (screen 18). Once it passes,
  /// the same withdrawal is sent again (nothing was created the first time).
  Future<void> _verifyIdentity() async {
    final passed = await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(builder: (_) => VerifyIdentityScreen(services: widget.services)),
    );
    if (passed == true && mounted) await _confirm();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(AppSpace.s5, AppSpace.s6, AppSpace.s5, AppSpace.s4),
                children: [
                  BackTitleBar(title: l10n.withdraw),
                  const SizedBox(height: AppSpace.s6),
                  Text(l10n.sendTo, style: AppText.mutedLabel.copyWith(fontSize: 14)),
                  const SizedBox(height: 10),
                  _methodCard(l10n, 'airtime', AppIcons.phone, l10n.airtime, l10n.airtimeBody),
                  const SizedBox(height: 10),
                  _methodCard(l10n, 'bank', AppIcons.bank, l10n.bankTransfer, l10n.bankBody),
                  const SizedBox(height: AppSpace.s5),
                  Text(l10n.amountLabel, style: AppText.mutedLabel.copyWith(fontSize: 14)),
                  const SizedBox(height: 10),
                  _amountField(l10n),
                  const SizedBox(height: AppSpace.s3),
                  _chips(l10n),
                  const SizedBox(height: AppSpace.s5),
                  _summary(l10n),
                  const SizedBox(height: AppSpace.s5),
                  IconNote(icon: AppIcons.shield, color: AppColors.success, text: l10n.safetyNote),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(AppSpace.s5, 0, AppSpace.s5, AppSpace.s5),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (_error != null) ...[
                    Text(
                      _error!,
                      key: const Key('withdraw-error'),
                      style: AppText.bodyNote.copyWith(color: const Color(0xFFC0392B)),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: AppSpace.s3),
                  ],
                  FilledButton(
                    key: const Key('confirm-withdrawal'),
                    onPressed: _sending || (_method == 'bank' && _banks.isEmpty) ? null : withTap(_confirm),
                    child: _sending
                        ? const SizedBox.square(
                            dimension: 22,
                            child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                          )
                        : Text(l10n.confirmWithdrawal),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _methodCard(AppLocalizations l10n, String method, IconDraw icon, String title, String body) {
    final selected = _method == method;
    final min = _wallet.methods[method]?.minKobo;
    return Semantics(
      selected: selected,
      button: true,
      child: Material(
        color: AppColors.surfaceCard,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.lg),
          side: BorderSide(color: selected ? AppColors.brandBlue : AppColors.line, width: selected ? 2.5 : 2),
        ),
        child: InkWell(
          key: Key('method-$method'),
          borderRadius: BorderRadius.circular(AppRadius.lg),
          onTap: withTap(() => _select(method)),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(AppSpace.s4, AppSpace.s4, AppSpace.s4, AppSpace.s4),
            child: Row(
              children: [
                IconTile(icon, tint: AppColors.tintBlue, color: AppColors.brandBlue),
                const SizedBox(width: AppSpace.s3),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: AppText.rowTitle.copyWith(fontSize: 17, height: 22 / 17)),
                      const SizedBox(height: 3),
                      Text(body, style: AppText.mutedBody.copyWith(fontSize: 14, height: 20 / 14)),
                      if (min != null && selected)
                        Text(l10n.minimumAmount(formatNaira(min)), style: AppText.caption),
                    ],
                  ),
                ),
                const SizedBox(width: AppSpace.s2),
                _Radio(on: selected),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _amountField(AppLocalizations l10n) {
    return TextField(
      key: const Key('amount'),
      controller: _amount,
      keyboardType: TextInputType.number,
      inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(7)],
      style: AppText.title.copyWith(fontSize: 30, height: 1.2),
      decoration: InputDecoration(
        contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 18),
        suffixText: 'RP',
        suffixStyle: AppText.bodyStrong.copyWith(color: AppColors.inkMuted, fontSize: 18),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.lg),
          borderSide: const BorderSide(color: AppColors.brandBlue, width: 2.5),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppRadius.lg),
          borderSide: const BorderSide(color: AppColors.brandBlue, width: 2.5),
        ),
      ),
    );
  }

  Widget _chips(AppLocalizations l10n) {
    final options = [
      for (final amount in _presets()) (formatRp(amount), amount),
      (l10n.allAmount(formatRp(_wallet.available)), _wallet.available),
    ];
    return Wrap(
      spacing: 10,
      runSpacing: 10,
      children: [
        for (final (label, amount) in options)
          _Chip(
            label: label,
            selected: _amountRp == amount,
            onTap: () => _amount.text = amount.toString(),
          ),
      ],
    );
  }

  Widget _summary(AppLocalizations l10n) {
    final kobo = rpToKobo(_wallet.rate, _amountRp) ?? 0;
    final fee = _wallet.methods[_method]?.feeKobo ?? 0;
    final receive = (kobo - fee).clamp(0, kobo);
    final phone = widget.services.home.data?.phoneLast4;
    final bank = _banks.isEmpty ? null : _banks.last;
    return WhiteCard(
      padding: const EdgeInsets.fromLTRB(AppSpace.s4, 18, AppSpace.s4, 18),
      child: Column(
        children: [
          _line(l10n.youReceive, l10n.nairaValue(formatNaira(receive)), key: const Key('you-receive')),
          const SizedBox(height: AppSpace.s3),
          _line(l10n.fee, fee == 0 ? l10n.feeFree : '₦${formatNaira(fee)}'),
          const SizedBox(height: AppSpace.s3),
          if (_method == 'airtime')
            _line(l10n.toLabel, l10n.yourNumber('•••• ${phone ?? ''}'))
          else if (bank != null)
            _line(l10n.toLabel, '${bank.bankName ?? ''} •••• ${bank.last4 ?? ''}')
          else
            Row(
              children: [
                Text(l10n.toLabel, style: AppText.mutedBody.copyWith(fontSize: 16)),
                const Spacer(),
                TextButton(
                  key: const Key('add-bank'),
                  style: TextButton.styleFrom(minimumSize: const Size(44, 44)),
                  onPressed: withTap(_addBank),
                  child: Text(l10n.addBankAccount),
                ),
              ],
            ),
        ],
      ),
    );
  }

  Widget _line(String label, String value, {Key? key}) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: AppText.mutedBody.copyWith(fontSize: 16)),
        const SizedBox(width: AppSpace.s4),
        Expanded(
          child: Text(
            value,
            key: key,
            textAlign: TextAlign.right,
            style: AppText.bodyStrong.copyWith(fontSize: 16, fontWeight: FontWeight.w600),
          ),
        ),
      ],
    );
  }
}

class _Radio extends StatelessWidget {
  const _Radio({required this.on});

  final bool on;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 24,
      height: 24,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: on ? AppColors.brandBlue : Colors.transparent,
        border: Border.all(color: on ? AppColors.brandBlue : AppColors.switchOff, width: 2),
      ),
      alignment: Alignment.center,
      child: on
          ? Container(width: 9, height: 9, decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle))
          : null,
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip({required this.label, required this.selected, required this.onTap});

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: selected ? AppColors.tintBlue : AppColors.surfaceCard,
      shape: StadiumBorder(side: BorderSide(color: selected ? AppColors.brandBlue : AppColors.line, width: 2)),
      child: InkWell(
        customBorder: const StadiumBorder(),
        onTap: withTap(onTap),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 26, vertical: 12),
          child: Text(
            label,
            style: AppText.bodyStrong.copyWith(
              fontSize: 16,
              fontWeight: FontWeight.w600,
              color: selected ? AppColors.brandBlueDeep : AppColors.ink,
            ),
          ),
        ),
      ),
    );
  }
}
