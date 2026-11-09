import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/app_services.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import 'auth_controller.dart';
import 'auth_messages.dart';
import 'code_screen.dart';

class WelcomeScreen extends StatefulWidget {
  const WelcomeScreen({required this.services, super.key});

  final AppServices services;

  @override
  State<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends State<WelcomeScreen> {
  final _phone = TextEditingController();
  bool _consented = false;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final l10n = AppLocalizations.of(context);
    final phone = internationalPhone(_phone.text);
    if (phone == null) {
      setState(() => _error = l10n.phoneInvalid);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.services.auth.requestCode(phone);
      _openCodeScreen(phone);
    } on ApiException catch (error) {
      // The cooldown means a code was already sent, so that screen still applies.
      if (error.code == 'otp_cooldown') {
        _openCodeScreen(phone);
      } else if (mounted) {
        setState(() => _error = authErrorMessage(l10n, error));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _openCodeScreen(String phone) {
    if (!mounted) return;
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => CodeScreen(services: widget.services, phone: phone),
      ),
    );
  }

  void _showTerms() {
    final l10n = AppLocalizations.of(context);
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: AppColors.surfaceCard,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(
          top: Radius.circular(AppRadius.hero),
        ),
      ),
      builder: (sheetContext) => Padding(
        padding: const EdgeInsets.all(AppSpace.s6),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(l10n.consentPlaceholder, style: AppText.body),
            const SizedBox(height: AppSpace.s4),
            TextButton(
              onPressed: () => Navigator.of(sheetContext).pop(),
              child: Text(l10n.close),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final height = MediaQuery.sizeOf(context).height;
    return Scaffold(
      backgroundColor: AppColors.brandBlue,
      body: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(height: height * 0.3, child: const _Hero()),
            // The white card always reaches the bottom of the screen.
            ConstrainedBox(
              constraints: BoxConstraints(minHeight: height * 0.7),
              child: _form(context),
            ),
          ],
        ),
      ),
    );
  }

  Widget _form(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final error = _error;
    final canSend = _consented && !_busy;
    return Material(
      color: AppColors.surfaceCard,
      borderRadius: const BorderRadius.vertical(top: Radius.circular(32)),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpace.s6,
          28,
          AppSpace.s6,
          AppSpace.s6,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(l10n.tagline, style: AppText.title),
            const SizedBox(height: AppSpace.s5),
            const _ValueRow(),
            const SizedBox(height: AppSpace.s5),
            Text(l10n.phoneLabel, style: AppText.mutedLabel),
            const SizedBox(height: AppSpace.s2),
            _phoneRow(l10n),
            if (error != null) ...[
              const SizedBox(height: AppSpace.s2),
              Text(error, style: AppText.label),
            ],
            const SizedBox(height: AppSpace.s3),
            _consentRow(l10n),
            const SizedBox(height: AppSpace.s4),
            FilledButton(
              onPressed: canSend ? _send : null,
              child: Text(l10n.sendCode),
            ),
            const SizedBox(height: AppSpace.s3),
            Text(
              l10n.welcomeFooter,
              textAlign: TextAlign.center,
              style: AppText.caption,
            ),
          ],
        ),
      ),
    );
  }

  Widget _phoneRow(AppLocalizations l10n) {
    return Row(
      children: [
        Container(
          height: 52,
          padding: const EdgeInsets.symmetric(horizontal: 14),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(AppRadius.md),
          ),
          child: Text('+234', style: AppText.prefix),
        ),
        const SizedBox(width: AppSpace.s2),
        Expanded(
          child: TextField(
            controller: _phone,
            keyboardType: TextInputType.phone,
            style: AppText.input,
            inputFormatters: [
              FilteringTextInputFormatter.allow(RegExp(r'[\d ]')),
              LengthLimitingTextInputFormatter(14),
            ],
            decoration: InputDecoration(
              hintText: l10n.phoneHint,
              contentPadding: const EdgeInsets.symmetric(
                horizontal: 14,
                vertical: 14,
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _consentRow(AppLocalizations l10n) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        CheckboxListTile(
          value: _consented,
          onChanged: (value) => setState(() => _consented = value ?? false),
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          title: Text(l10n.consentText, style: AppText.body),
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton(
            onPressed: _showTerms,
            style: TextButton.styleFrom(minimumSize: const Size(0, 44)),
            child: Text(l10n.consentRead),
          ),
        ),
      ],
    );
  }
}

class _Hero extends StatelessWidget {
  const _Hero();

  Widget _dot(Color color, double size) {
    return DecoratedBox(
      decoration: BoxDecoration(color: color, shape: BoxShape.circle),
      child: SizedBox.square(dimension: size),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      alignment: Alignment.center,
      children: [
        Positioned(
          left: 40,
          top: 48,
          child: _dot(AppColors.puzzleYellow, 56),
        ),
        Positioned(
          right: 48,
          top: 64,
          child: Transform.rotate(
            angle: 0.35,
            child: Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: AppColors.puzzleMint,
                borderRadius: BorderRadius.circular(8),
              ),
            ),
          ),
        ),
        Positioned(
          left: 70,
          bottom: 32,
          child: _dot(AppColors.puzzlePink, 40),
        ),
        Positioned(
          right: 70,
          bottom: 40,
          child: Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(color: Colors.white, width: 6),
            ),
          ),
        ),
        Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.language, size: 96, color: Colors.white),
            Text(AppLocalizations.of(context).appName, style: AppText.logo),
          ],
        ),
      ],
    );
  }
}

class _ValueRow extends StatelessWidget {
  const _ValueRow();

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Row(
      children: [
        _ValueTile(
          icon: Icons.category_outlined,
          label: l10n.valueSolve,
          tint: AppColors.tintBlue,
          color: AppColors.brandBlue,
        ),
        const SizedBox(width: AppSpace.s2),
        _ValueTile(
          icon: Icons.emoji_events_outlined,
          label: l10n.valueWin,
          tint: AppColors.tintBlue,
          color: AppColors.brandBlue,
        ),
        const SizedBox(width: AppSpace.s2),
        _ValueTile(
          icon: Icons.account_balance_wallet_outlined,
          label: l10n.valueCashOut,
          tint: AppColors.tintOrange,
          color: AppColors.rewardOrangeDeep,
        ),
      ],
    );
  }
}

class _ValueTile extends StatelessWidget {
  const _ValueTile({
    required this.icon,
    required this.label,
    required this.tint,
    required this.color,
  });

  final IconData icon;
  final String label;
  final Color tint;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        children: [
          Container(
            width: 64,
            height: 64,
            decoration: BoxDecoration(
              color: tint,
              borderRadius: BorderRadius.circular(AppRadius.lg),
            ),
            child: Icon(icon, size: 30, color: color),
          ),
          const SizedBox(height: AppSpace.s2),
          Text(label, style: AppText.label, textAlign: TextAlign.center),
        ],
      ),
    );
  }
}
