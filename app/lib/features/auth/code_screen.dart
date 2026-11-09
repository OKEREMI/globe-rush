import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/app_services.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../home/home_screen.dart';
import 'age_screen.dart';
import 'auth_messages.dart';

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
      _error = authErrorMessage(AppLocalizations.of(context), error);
    });
  }

  void _continue() {
    if (!mounted) return;
    final services = widget.services;
    final ageSet = services.auth.user!.ageSet;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute<void>(
        builder: (_) =>
            ageSet ? const HomeScreen() : AgeScreen(services: services),
      ),
      (_) => false,
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final error = _error;
    return Scaffold(
      appBar: AppBar(
        backgroundColor: AppColors.surface,
        surfaceTintColor: AppColors.surface,
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(AppSpace.s5),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(l10n.codeTitle, style: AppText.title),
              const SizedBox(height: AppSpace.s2),
              Text(l10n.codeSentTo(widget.phone), style: AppText.body),
              const SizedBox(height: AppSpace.s5),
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
                decoration: InputDecoration(labelText: l10n.codeLabel),
                onChanged: (_) => _verify(),
              ),
              if (error != null) ...[
                const SizedBox(height: AppSpace.s2),
                Text(error, style: AppText.label),
              ],
              const SizedBox(height: AppSpace.s6),
              FilledButton(
                onPressed: _busy ? null : _verify,
                child: Text(l10n.continueButton),
              ),
              const SizedBox(height: AppSpace.s2),
              TextButton(
                onPressed: _secondsLeft == 0 && !_busy ? _resend : null,
                child: Text(
                  _secondsLeft == 0
                      ? l10n.resendCode
                      : l10n.resendIn(_secondsLeft),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
