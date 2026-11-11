import 'dart:async';

import '../../core/audio/game_sounds.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/app_services.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../help/support_contact.dart';
import '../home/home_screen.dart';
import 'age_screen.dart';
import 'auth_messages.dart';
import 'auth_widgets.dart';

const _resendSeconds = 60;
const _codeLength = 6;

class CodeScreen extends StatefulWidget {
  const CodeScreen({required this.services, required this.phone, super.key});

  final AppServices services;
  final String phone;

  @override
  State<CodeScreen> createState() => _CodeScreenState();
}

class _CodeScreenState extends State<CodeScreen> {
  final _code = TextEditingController();
  Timer? _timer;
  int _secondsLeft = _resendSeconds;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _startResendTimer();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _code.dispose();
    super.dispose();
  }

  void _startResendTimer() {
    _timer?.cancel();
    _secondsLeft = _resendSeconds;
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      setState(() => _secondsLeft -= 1);
      if (_secondsLeft == 0) timer.cancel();
    });
  }

  Future<void> _verify() async {
    if (_busy || _code.text.length != _codeLength) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.services.auth.verifyCode(widget.phone, _code.text);
      // Signed in, with the Terms and Privacy Policy accepted: crash reports may be sent.
      unawaited(widget.services.crash.setEnabled(true));
      _continue();
    } on ApiException catch (error) {
      await _showVerifyError(error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _showVerifyError(ApiException error) async {
    if (error.code == 'otp_expired') {
      await _resend(thenShow: error);
    } else {
      _showError(error);
    }
  }

  Future<void> _resend({ApiException? thenShow}) async {
    try {
      await widget.services.auth.requestCode(widget.phone);
      _code.clear();
      if (!mounted) return;
      setState(_startResendTimer);
      if (thenShow != null) _showError(thenShow);
    } on ApiException catch (error) {
      _showError(error);
    }
  }

  void _showError(ApiException error) {
    if (!mounted) return;
    setState(() {
      _error = authErrorMessage(
        AppLocalizations.of(context),
        error,
        supportEmail: SupportContact.fromConfig(widget.services.config.current?.values).email,
      );
    });
  }

  void _continue() {
    if (!mounted) return;
    final services = widget.services;
    final ageSet = services.auth.user!.ageSet;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute<void>(
        builder: (_) =>
            ageSet ? HomeScreen(services: services) : AgeScreen(services: services),
      ),
      (_) => false,
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final error = _error;
    return SignUpPage(
      children: [
        SignUpTopBar(step: 2, onBack: () => Navigator.of(context).pop()),
        const SizedBox(height: 32),
        const Center(child: StepIconTile(AppIcons.envelope)),
        const SizedBox(height: 14),
        Text(l10n.codeTitle, style: AppText.title, textAlign: TextAlign.center),
        const SizedBox(height: 14),
        Text(
          l10n.codeSentTo(widget.phone),
          style: AppText.mutedBody,
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: AppSpace.s5),
        Text(l10n.codeLabel, style: AppText.mutedLabel),
        const SizedBox(height: AppSpace.s2),
        TextField(
          controller: _code,
          autofocus: true,
          keyboardType: TextInputType.number,
          style: AppText.title,
          textAlign: TextAlign.center,
          inputFormatters: [
            FilteringTextInputFormatter.digitsOnly,
            LengthLimitingTextInputFormatter(_codeLength),
          ],
          onChanged: (_) => _verify(),
        ),
        if (error != null) ...[
          const SizedBox(height: AppSpace.s3),
          Text(error, style: AppText.label),
        ],
        const Spacer(),
        const SizedBox(height: AppSpace.s5),
        FilledButton(
          onPressed: withTap(_busy ? null : _verify),
          child: Text(l10n.continueButton),
        ),
        const SizedBox(height: AppSpace.s2),
        TextButton(
          onPressed: withTap(_secondsLeft == 0 && !_busy ? _resend : null),
          child: Text(
            _secondsLeft == 0 ? l10n.resendCode : l10n.resendIn(_secondsLeft),
          ),
        ),
      ],
    );
  }
}
