import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/app_services.dart';
import '../../core/audio/game_sounds.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../help/help_screen.dart';
import '../home/home_screen.dart' show NoticeBanner, SkeletonBox;
import 'money.dart';
import 'money_widgets.dart';
import 'wallet_store.dart';

/// Screen 18, Verify identity (no mockup: styled like Withdraw.png). Opened
/// when a withdrawal needs an extra check (decision S2). Until a checking
/// service exists the server says "not available" and this screen says so
/// plainly. Pops `true` once the check has passed.
class VerifyIdentityScreen extends StatefulWidget {
  const VerifyIdentityScreen({required this.services, super.key});

  final AppServices services;

  @override
  State<VerifyIdentityScreen> createState() => _VerifyIdentityScreenState();
}

class _VerifyIdentityScreenState extends State<VerifyIdentityScreen> {
  final _number = TextEditingController();
  IdentityStatus? _status;
  String _idType = 'bvn';
  bool _loadFailed = false;
  bool _offline = false;
  bool _checking = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _number.addListener(() => setState(() {}));
    _load();
  }

  @override
  void dispose() {
    _number.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loadFailed = false);
    try {
      final status = await widget.services.wallet.identity();
      if (mounted) setState(() => _status = status);
    } on ApiException catch (error) {
      if (mounted) {
        setState(() {
          _loadFailed = true;
          _offline = error.status == 0;
        });
      }
    }
  }

  Future<void> _check() async {
    final l10n = AppLocalizations.of(context);
    setState(() {
      _checking = true;
      _error = null;
    });
    try {
      final status = await widget.services.wallet.checkIdentity(idType: _idType, idNumber: _number.text);
      _number.clear();
      if (!mounted) return;
      setState(() {
        _status = status;
        _checking = false;
      });
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _checking = false;
        _error = switch (error.code) {
          'identity_unavailable' => null,
          'rate_limited' => l10n.waitAMoment,
          'network' => l10n.offlineBanner,
          _ => l10n.idCheckTryLater,
        };
        if (error.code == 'identity_unavailable') _load();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final status = _status;
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(AppSpace.s5, AppSpace.s6, AppSpace.s5, AppSpace.s5),
          children: [
            BackTitleBar(title: l10n.verifyIdentityTitle),
            const SizedBox(height: AppSpace.s5),
            if (_loadFailed)
              NoticeBanner(text: _offline ? l10n.offlineBanner : l10n.genericError, action: l10n.retry, onAction: _load)
            else if (status == null)
              const SkeletonBox(height: 260)
            else
              ..._body(l10n, status),
            const SizedBox(height: AppSpace.s4),
            HelpLink(services: widget.services),
          ],
        ),
      ),
    );
  }

  List<Widget> _body(AppLocalizations l10n, IdentityStatus status) {
    final amount = status.requiredAboveKobo;
    final why = amount == null ? l10n.idWhyNoAmount : l10n.idWhy(formatNaira(amount));
    if (status.status == 'passed') return _passed(l10n);
    if (status.status == 'pending') return _pending(l10n);
    if (!status.available) return _notAvailable(l10n, why);
    return _form(l10n, why, failed: status.status == 'failed');
  }

  List<Widget> _passed(AppLocalizations l10n) => [
    _statusCard(
      key: const Key('id-passed'),
      icon: AppIcons.check,
      tint: AppColors.successTint,
      color: AppColors.success,
      title: l10n.idPassedTitle,
      body: l10n.idPassedBody,
    ),
    const SizedBox(height: AppSpace.s6),
    FilledButton(
      key: const Key('id-back-to-withdraw'),
      onPressed: withTap(() => Navigator.of(context).pop(true)),
      child: Text(l10n.idBackToWithdraw),
    ),
  ];

  List<Widget> _pending(AppLocalizations l10n) => [
    _statusCard(
      key: const Key('id-pending'),
      icon: AppIcons.clock,
      tint: AppColors.tintBlue,
      color: AppColors.brandBlue,
      title: l10n.idPendingTitle,
      body: l10n.idPendingBody,
    ),
    const SizedBox(height: AppSpace.s6),
    FilledButton(onPressed: withTap(() => Navigator.of(context).pop(false)), child: Text(l10n.backToWallet)),
  ];

  List<Widget> _notAvailable(AppLocalizations l10n, String why) => [
    _statusCard(
      key: const Key('id-not-available'),
      icon: AppIcons.shield,
      tint: AppColors.tintBlue,
      color: AppColors.brandBlue,
      title: l10n.idNotReadyTitle,
      body: '$why ${l10n.idNotReadyBody}',
    ),
    const SizedBox(height: AppSpace.s6),
    FilledButton(
      key: const Key('id-smaller-amount'),
      onPressed: withTap(() => Navigator.of(context).pop(false)),
      child: Text(l10n.idSmallerAmount),
    ),
  ];

  List<Widget> _form(AppLocalizations l10n, String why, {required bool failed}) {
    final ready = _number.text.length == 11 && !_checking;
    return [
      Text(why, style: AppText.mutedBody),
      if (failed) ...[
        const SizedBox(height: AppSpace.s4),
        Container(
          key: const Key('id-failed'),
          padding: const EdgeInsets.all(AppSpace.s4),
          decoration: BoxDecoration(color: AppColors.tintOrange, borderRadius: BorderRadius.circular(AppRadius.lg)),
          child: IconNote(icon: AppIcons.info, color: AppColors.rewardOrangeDeep, text: l10n.idFailedBody),
        ),
      ],
      const SizedBox(height: AppSpace.s5),
      Text(l10n.idTypeLabel, style: AppText.mutedLabel.copyWith(fontSize: 14)),
      const SizedBox(height: 10),
      Row(
        children: [
          Expanded(child: _typeChoice('bvn', l10n.idTypeBvn)),
          const SizedBox(width: AppSpace.s3),
          Expanded(child: _typeChoice('nin', l10n.idTypeNin)),
        ],
      ),
      const SizedBox(height: AppSpace.s5),
      Text(_idType == 'bvn' ? l10n.idNumberBvn : l10n.idNumberNin, style: AppText.mutedLabel.copyWith(fontSize: 14)),
      const SizedBox(height: 10),
      TextField(
        key: const Key('id-number'),
        controller: _number,
        keyboardType: TextInputType.number,
        autocorrect: false,
        enableSuggestions: false,
        inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(11)],
        style: AppText.field.copyWith(letterSpacing: 1.5),
        decoration: const InputDecoration(hintText: '12345678901'),
      ),
      const SizedBox(height: AppSpace.s4),
      IconNote(icon: AppIcons.lock, color: AppColors.success, text: l10n.idPrivacyNote),
      const SizedBox(height: AppSpace.s6),
      if (_error != null) ...[
        Text(
          _error!,
          key: const Key('id-error'),
          style: AppText.bodyNote.copyWith(color: const Color(0xFFC0392B)),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: AppSpace.s3),
      ],
      FilledButton(
        key: const Key('id-check'),
        onPressed: ready ? withTap(_check) : null,
        child: _checking
            ? Semantics(
                label: l10n.idChecking,
                child: const SizedBox.square(
                  dimension: 22,
                  child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                ),
              )
            : Text(l10n.idCheckButton),
      ),
    ];
  }

  Widget _typeChoice(String type, String label) {
    final selected = _idType == type;
    return Semantics(
      selected: selected,
      button: true,
      label: label,
      excludeSemantics: true,
      onTap: () => setState(() => _idType = type),
      child: Material(
        color: selected ? AppColors.tintBlue : AppColors.surfaceCard,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.md),
          side: BorderSide(color: selected ? AppColors.brandBlue : AppColors.line, width: selected ? 2.5 : 2),
        ),
        child: InkWell(
          key: Key('id-type-$type'),
          borderRadius: BorderRadius.circular(AppRadius.md),
          onTap: withTap(() => setState(() => _idType = type)),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 52),
            child: Center(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: AppSpace.s2, vertical: AppSpace.s2),
                child: Text(
                  label,
                  textAlign: TextAlign.center,
                  style: AppText.rowTitle.copyWith(color: selected ? AppColors.brandBlue : AppColors.ink),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _statusCard({
    required Key key,
    required IconDraw icon,
    required Color tint,
    required Color color,
    required String title,
    required String body,
  }) {
    return WhiteCard(
      key: key,
      padding: const EdgeInsets.all(AppSpace.s5),
      child: Column(
        children: [
          IconTile(icon, tint: tint, color: color, size: 56),
          const SizedBox(height: AppSpace.s4),
          Text(title, style: AppText.heading, textAlign: TextAlign.center),
          const SizedBox(height: AppSpace.s2),
          Text(body, style: AppText.mutedBody, textAlign: TextAlign.center),
        ],
      ),
    );
  }
}
