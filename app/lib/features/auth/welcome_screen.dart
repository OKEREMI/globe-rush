import 'package:flutter/gestures.dart';
import '../../core/audio/game_sounds.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/app_services.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../help/support_contact.dart';
import 'auth_controller.dart';
import 'auth_messages.dart';
import 'code_screen.dart';

const consentCheckboxKey = Key('consent-checkbox');

const _heroHeight = 330.0;
const _heroShareOfScreen = 0.4;

class WelcomeScreen extends StatefulWidget {
  const WelcomeScreen({required this.services, super.key});

  final AppServices services;

  @override
  State<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends State<WelcomeScreen> {
  final _phone = TextEditingController();
  final _inviteCode = TextEditingController();
  bool _showInviteCode = false;
  final _termsTap = TapGestureRecognizer();
  final _privacyTap = TapGestureRecognizer();
  bool _consented = false;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _termsTap.onTap = _showTerms;
    _privacyTap.onTap = _showTerms;
  }

  @override
  void dispose() {
    _phone.dispose();
    _inviteCode.dispose();
    _termsTap.dispose();
    _privacyTap.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final l10n = AppLocalizations.of(context);
    if (!_consented) {
      setState(() => _error = l10n.consentNeeded);
      return;
    }
    final phone = internationalPhone(_phone.text);
    if (phone == null) {
      setState(() => _error = l10n.phoneInvalid);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    // A typed code is a fallback to the Play Store link; claimed after sign-in.
    await widget.services.referrals.setTypedCode(_inviteCode.text);
    try {
      await widget.services.auth.requestCode(phone);
      _openCodeScreen(phone);
    } on ApiException catch (error) {
      // The cooldown means a code was already sent, so that screen still applies.
      if (error.code == 'otp_cooldown') {
        _openCodeScreen(phone);
      } else if (mounted) {
        final email = SupportContact.fromConfig(widget.services.config.current?.values).email;
        setState(() => _error = authErrorMessage(l10n, error, supportEmail: email));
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
              onPressed: withTap(() => Navigator.of(sheetContext).pop()),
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
    final heroHeight = (height * _heroShareOfScreen).clamp(200.0, _heroHeight);
    return Scaffold(
      backgroundColor: AppColors.brandBlue,
      body: CustomScrollView(
        slivers: [
          SliverToBoxAdapter(
            child: SizedBox(height: heroHeight, child: const _Hero()),
          ),
          SliverFillRemaining(
            hasScrollBody: false,
            child: _form(context),
          ),
        ],
      ),
    );
  }

  Widget _form(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final error = _error;
    final bottomInset = MediaQuery.viewPaddingOf(context).bottom;
    return Material(
      color: AppColors.surfaceCard,
      borderRadius: const BorderRadius.vertical(top: Radius.circular(32)),
      child: Padding(
        padding: EdgeInsets.fromLTRB(
          AppSpace.s6,
          28,
          AppSpace.s6,
          AppSpace.s6 + bottomInset,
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
            if (_referralsOn) _inviteCodeRow(l10n),
            const SizedBox(height: AppSpace.s5),
            _consentRow(l10n),
            if (error != null) ...[
              const SizedBox(height: AppSpace.s3),
              Text(error, style: AppText.label),
            ],
            const Spacer(),
            const SizedBox(height: AppSpace.s5),
            FilledButton(
              onPressed: withTap(_busy ? null : _send),
              child: Text(l10n.sendCode),
            ),
            const SizedBox(height: AppSpace.s5),
            Text(
              l10n.welcomeFooter,
              textAlign: TextAlign.center,
              style: AppText.fine,
            ),
          ],
        ),
      ),
    );
  }

  /// Invites are behind the `referrals` flag (off until the M6 fraud checks).
  bool get _referralsOn {
    final flags = widget.services.config.current?.values['flags'];
    return flags is Map && flags['referrals'] == true;
  }

  Widget _inviteCodeRow(AppLocalizations l10n) {
    if (!_showInviteCode) {
      return Align(
        alignment: Alignment.centerLeft,
        child: TextButton(
          key: const Key('have-invite-code'),
          style: TextButton.styleFrom(minimumSize: const Size(44, 44), padding: EdgeInsets.zero),
          onPressed: withTap(() => setState(() => _showInviteCode = true)),
          child: Text(l10n.haveInviteCode),
        ),
      );
    }
    return Padding(
      padding: const EdgeInsets.only(top: AppSpace.s3),
      child: TextField(
        key: const Key('invite-code-field'),
        controller: _inviteCode,
        textCapitalization: TextCapitalization.characters,
        style: AppText.input.copyWith(letterSpacing: 2),
        inputFormatters: [
          FilteringTextInputFormatter.allow(RegExp(r'[A-Za-z0-9]')),
          LengthLimitingTextInputFormatter(12),
        ],
        decoration: InputDecoration(
          hintText: l10n.inviteCode,
          contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 15),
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
                horizontal: 12,
                vertical: 15,
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _consentRow(AppLocalizations l10n) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _ConsentBox(
          checked: _consented,
          label: l10n.consentCheckboxLabel,
          onChanged: (value) => setState(() => _consented = value),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Text.rich(
            TextSpan(
              style: AppText.consent,
              children: [
                TextSpan(text: l10n.consentPrefix),
                TextSpan(
                  text: l10n.consentTerms,
                  style: AppText.consentLink,
                  recognizer: _termsTap,
                ),
                TextSpan(text: l10n.consentAnd),
                TextSpan(
                  text: l10n.consentPrivacy,
                  style: AppText.consentLink,
                  recognizer: _privacyTap,
                ),
                TextSpan(text: l10n.consentSuffix),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// A 20 px box as in the mockup, with a 44 px touch area around it.
class _ConsentBox extends StatelessWidget {
  const _ConsentBox({
    required this.checked,
    required this.label,
    required this.onChanged,
  });

  final bool checked;
  final String label;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      checked: checked,
      label: label,
      onTap: withTap(() => onChanged(!checked)),
      excludeSemantics: true,
      child: SizedBox.square(
        dimension: 20,
        child: OverflowBox(
          maxWidth: 44,
          maxHeight: 44,
          child: GestureDetector(
            key: consentCheckboxKey,
            behavior: HitTestBehavior.opaque,
            onTap: withTap(() => onChanged(!checked)),
            child: SizedBox.square(
              dimension: 44,
              child: Center(
                child: Container(
                  width: 20,
                  height: 20,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: checked
                        ? AppColors.brandBlue
                        : AppColors.surfaceCard,
                    border: checked
                        ? null
                        : Border.all(color: AppColors.inkMuted),
                    borderRadius: BorderRadius.circular(4),
                  ),
                  child: checked
                      ? const StrokeIcon(
                          AppIcons.check,
                          size: 16,
                          color: AppColors.surfaceCard,
                          strokeWidth: 3,
                        )
                      : null,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Hero extends StatelessWidget {
  const _Hero();

  @override
  Widget build(BuildContext context) {
    return Stack(
      alignment: Alignment.center,
      children: [
        const Positioned(left: 40, top: 60, child: _Circle()),
        Positioned(
          right: 48,
          top: 80,
          child: Transform.rotate(
            angle: 0.349,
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
        const Positioned(
          left: 70,
          bottom: 50,
          child: CustomPaint(size: Size(48, 40), painter: _TrianglePainter()),
        ),
        Positioned(
          right: 36,
          bottom: 28,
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
            const StrokeIcon(
              AppIcons.globe,
              size: 112,
              color: Colors.white,
              strokeWidth: 1.5,
            ),
            const SizedBox(height: AppSpace.s2),
            Text(AppLocalizations.of(context).appName, style: AppText.logo),
          ],
        ),
      ],
    );
  }
}

class _Circle extends StatelessWidget {
  const _Circle();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 56,
      height: 56,
      decoration: const BoxDecoration(
        color: AppColors.puzzleYellow,
        shape: BoxShape.circle,
      ),
    );
  }
}

class _TrianglePainter extends CustomPainter {
  const _TrianglePainter();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawPath(
      Path()
        ..moveTo(size.width / 2, 0)
        ..lineTo(size.width, size.height)
        ..lineTo(0, size.height)
        ..close(),
      Paint()..color = AppColors.puzzlePink,
    );
  }

  @override
  bool shouldRepaint(_TrianglePainter oldDelegate) => false;
}

class _ValueRow extends StatelessWidget {
  const _ValueRow();

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Row(
      children: [
        _ValueTile(
          icon: AppIcons.shapes,
          label: l10n.valueSolve,
          tint: AppColors.tintBlue,
          color: AppColors.brandBlue,
        ),
        const SizedBox(width: 10),
        _ValueTile(
          icon: AppIcons.trophy,
          label: l10n.valueWin,
          tint: AppColors.tintBlue,
          color: AppColors.brandBlue,
        ),
        const SizedBox(width: 10),
        _ValueTile(
          icon: AppIcons.wallet,
          label: l10n.valueCashOut,
          tint: AppColors.tintOrange,
          color: AppColors.cashOutOrange,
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

  final IconDraw icon;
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
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: tint,
              borderRadius: BorderRadius.circular(AppRadius.lg),
            ),
            child: StrokeIcon(icon, size: 30, color: color),
          ),
          const SizedBox(height: AppSpace.s2),
          Text(label, style: AppText.label, textAlign: TextAlign.center),
        ],
      ),
    );
  }
}
