import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../core/app_services.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../home/home_screen.dart';
import 'auth_messages.dart';

const _earliestBirthYear = 1900;

/// Asks for birth month and year. The server decides what the answer means.
class AgeScreen extends StatefulWidget {
  const AgeScreen({required this.services, super.key});

  final AppServices services;

  @override
  State<AgeScreen> createState() => _AgeScreenState();
}

class _AgeScreenState extends State<AgeScreen> {
  int? _month;
  int? _year;
  bool _busy = false;
  String? _error;

  Future<void> _submit() async {
    final l10n = AppLocalizations.of(context);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.services.auth.submitAge(year: _year!, month: _month!);
      _openHome();
    } on ApiException catch (error) {
      if (error.code == 'age_already_set') {
        _openHome();
      } else if (mounted) {
        setState(() => _error = authErrorMessage(l10n, error));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _openHome() {
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute<void>(builder: (_) => const HomeScreen()),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final error = _error;
    final canSubmit = _month != null && _year != null && !_busy;
    return Scaffold(
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(AppSpace.s5),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: AppSpace.s6),
              Text(l10n.ageTitle, style: AppText.title),
              const SizedBox(height: AppSpace.s2),
              Text(l10n.ageBody, style: AppText.body),
              const SizedBox(height: AppSpace.s5),
              _monthField(l10n),
              const SizedBox(height: AppSpace.s3),
              _yearField(l10n),
              const SizedBox(height: AppSpace.s3),
              Text(l10n.ageUnder18, style: AppText.label),
              if (error != null) ...[
                const SizedBox(height: AppSpace.s3),
                Text(error, style: AppText.bodyStrong),
              ],
              const SizedBox(height: AppSpace.s6),
              FilledButton(
                onPressed: canSubmit ? _submit : null,
                child: Text(l10n.continueButton),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _monthField(AppLocalizations l10n) {
    final formatter = DateFormat.MMMM();
    return DropdownButtonFormField<int>(
      initialValue: _month,
      decoration: InputDecoration(labelText: l10n.ageMonth),
      items: [
        for (var month = 1; month <= 12; month += 1)
          DropdownMenuItem(
            value: month,
            child: Text(
              formatter.format(DateTime(2000, month)),
              style: AppText.input,
            ),
          ),
      ],
      onChanged: (value) => setState(() => _month = value),
    );
  }

  Widget _yearField(AppLocalizations l10n) {
    return DropdownButtonFormField<int>(
      initialValue: _year,
      decoration: InputDecoration(labelText: l10n.ageYear),
      menuMaxHeight: 320,
      items: [
        for (var year = DateTime.now().year; year >= _earliestBirthYear; year -= 1)
          DropdownMenuItem(
            value: year,
            child: Text('$year', style: AppText.input),
          ),
      ],
      onChanged: (value) => setState(() => _year = value),
    );
  }
}
