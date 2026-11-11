import 'package:flutter/material.dart';
import '../../core/audio/game_sounds.dart';
import 'package:intl/intl.dart';

import '../../core/app_services.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../home/home_screen.dart';
import '../tutorial/tutorial_screen.dart';
import 'auth_messages.dart';
import 'auth_widgets.dart';
import 'welcome_screen.dart';

const ageMonthKey = Key('age-month');
const ageYearKey = Key('age-year');

const _earliestBirthYear = 1900;

/// Asks for birth month and year. The server decides what the answer means.
class AgeScreen extends StatefulWidget {
  const AgeScreen({
    required this.services,
    this.initialMonth,
    this.initialYear,
    super.key,
  });

  final AppServices services;
  final int? initialMonth;
  final int? initialYear;

  @override
  State<AgeScreen> createState() => _AgeScreenState();
}

class _AgeScreenState extends State<AgeScreen> {
  late int? _month = widget.initialMonth;
  late int? _year = widget.initialYear;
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
      _replaceWith(_nextScreen());
    } on ApiException catch (error) {
      if (error.code == 'age_already_set') {
        _replaceWith(HomeScreen(services: widget.services));
      } else if (error.code == 'below_min_age') {
        // The server has already closed the new account and kept no phone number.
        await widget.services.auth.forget();
        await widget.services.crash.setEnabled(false);
        _replaceWith(AdultsOnlyScreen(services: widget.services));
      } else if (mounted) {
        setState(() => _error = authErrorMessage(l10n, error));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// A new player sees the tutorial once, then Home.
  Widget _nextScreen() {
    final services = widget.services;
    if (services.settings.tutorialSeen) return HomeScreen(services: services);
    return Builder(
      builder: (context) => TutorialScreen(
        services: services,
        onDone: () => Navigator.of(context).pushReplacement(
          MaterialPageRoute<void>(builder: (_) => HomeScreen(services: services)),
        ),
      ),
    );
  }

  void _replaceWith(Widget screen) {
    if (!mounted) return;
    Navigator.of(
      context,
    ).pushReplacement(MaterialPageRoute<void>(builder: (_) => screen));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final error = _error;
    final canSubmit = _month != null && _year != null && !_busy;
    return SignUpPage(
      children: [
        SignUpTopBar(
          step: 3,
          onBack: () => _replaceWith(WelcomeScreen(services: widget.services)),
        ),
        const SizedBox(height: 32),
        const Center(child: StepIconTile(AppIcons.calendar)),
        const SizedBox(height: 14),
        Text(l10n.ageTitle, style: AppText.title, textAlign: TextAlign.center),
        const SizedBox(height: 14),
        Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 300),
            child: Text(
              _adultsOnly(widget.services) ? l10n.ageBodyAdultsOnly : l10n.ageBody,
              style: AppText.mutedBody,
              textAlign: TextAlign.center,
            ),
          ),
        ),
        const SizedBox(height: AppSpace.s5),
        Row(
          children: [
            Expanded(child: _monthField(l10n)),
            const SizedBox(width: AppSpace.s3),
            Expanded(child: _yearField(l10n)),
          ],
        ),
        const SizedBox(height: AppSpace.s5),
        _AgeExplainer(adultsOnly: _adultsOnly(widget.services)),
        if (error != null) ...[
          const SizedBox(height: AppSpace.s3),
          Text(error, style: AppText.bodyStrong),
        ],
        const Spacer(),
        const SizedBox(height: AppSpace.s5),
        FilledButton(
          onPressed: withTap(canSubmit ? _submit : null),
          child: Text(l10n.continueButton),
        ),
        const SizedBox(height: AppSpace.s5),
        Text(l10n.ageFooter, textAlign: TextAlign.center, style: AppText.fine),
      ],
    );
  }

  Widget _monthField(AppLocalizations l10n) {
    final formatter = DateFormat.MMMM();
    return _DateField(
      fieldKey: ageMonthKey,
      label: l10n.ageMonth,
      hint: l10n.ageSelect,
      value: _month,
      autofocus: true,
      options: {
        for (var month = 1; month <= 12; month += 1)
          month: formatter.format(DateTime(2000, month)),
      },
      onChanged: (value) => setState(() => _month = value),
    );
  }

  Widget _yearField(AppLocalizations l10n) {
    return _DateField(
      fieldKey: ageYearKey,
      label: l10n.ageYear,
      hint: l10n.ageSelect,
      value: _year,
      options: {
        for (var year = DateTime.now().year; year >= _earliestBirthYear; year -= 1)
          year: '$year',
      },
      onChanged: (value) => setState(() => _year = value),
    );
  }
}

class _DateField extends StatefulWidget {
  const _DateField({
    required this.fieldKey,
    required this.label,
    required this.hint,
    required this.value,
    required this.options,
    required this.onChanged,
    this.autofocus = false,
  });

  final Key fieldKey;
  final String label;
  final String hint;
  final int? value;
  final Map<int, String> options;
  final ValueChanged<int?> onChanged;
  final bool autofocus;

  @override
  State<_DateField> createState() => _DateFieldState();
}

class _DateFieldState extends State<_DateField> {
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(widget.label, style: AppText.mutedLabel),
        const SizedBox(height: AppSpace.s2),
        Focus(
          canRequestFocus: false,
          onFocusChange: (focused) => setState(() => _focused = focused),
          child: Container(
            height: 56,
            padding: const EdgeInsets.symmetric(horizontal: 14),
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: AppColors.surfaceCard,
              border: Border.all(
                color: _focused ? AppColors.brandBlue : AppColors.line,
                width: 2,
              ),
              borderRadius: BorderRadius.circular(AppRadius.md),
            ),
            child: DropdownButtonHideUnderline(child: _dropdown()),
          ),
        ),
      ],
    );
  }

  Widget _dropdown() {
    return DropdownButton<int>(
      key: widget.fieldKey,
      value: widget.value,
      isExpanded: true,
      autofocus: widget.autofocus,
      focusColor: Colors.transparent,
      dropdownColor: AppColors.surfaceCard,
      menuMaxHeight: 320,
      hint: Text(widget.hint, style: AppText.fieldHint),
      style: AppText.field,
      icon: const StrokeIcon(
        AppIcons.chevronDown,
        size: 20,
        color: AppColors.inkMuted,
      ),
      items: [
        for (final option in widget.options.entries)
          DropdownMenuItem(
            value: option.key,
            child: Text(option.value, style: AppText.field),
          ),
      ],
      onChanged: widget.onChanged,
    );
  }
}

/// True when the country's `min_age` is 18 or more (Nigeria in v1): under-18s
/// can't create an account. Lower it in config to bring back XP-only play.
bool _adultsOnly(AppServices services) {
  final minAge = services.config.current?.values['min_age'];
  return minAge is int && minAge >= 18;
}

class _AgeExplainer extends StatelessWidget {
  const _AgeExplainer({required this.adultsOnly});

  final bool adultsOnly;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Container(
      padding: const EdgeInsets.all(AppSpace.s4),
      decoration: BoxDecoration(
        color: AppColors.surfaceCard,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        boxShadow: cardShadow,
      ),
      child: Column(
        children: [
          _ExplainerRow(
            icon: AppIcons.check,
            iconColor: AppColors.success,
            strokeWidth: 2.4,
            tint: AppColors.successTint,
            title: l10n.ageAdultTitle,
            body: l10n.ageAdultBody,
          ),
          const SizedBox(height: AppSpace.s3),
          const Divider(height: 1, thickness: 1, color: AppColors.line),
          const SizedBox(height: AppSpace.s3),
          _ExplainerRow(
            icon: AppIcons.star,
            iconColor: AppColors.brandBlue,
            strokeWidth: 2,
            tint: AppColors.tintBlue,
            title: l10n.ageMinorTitle,
            body: adultsOnly ? l10n.ageMinorBodyAdultsOnly : l10n.ageMinorBody,
          ),
        ],
      ),
    );
  }
}

class _ExplainerRow extends StatelessWidget {
  const _ExplainerRow({
    required this.icon,
    required this.iconColor,
    required this.strokeWidth,
    required this.tint,
    required this.title,
    required this.body,
  });

  final IconDraw icon;
  final Color iconColor;
  final double strokeWidth;
  final Color tint;
  final String title;
  final String body;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: 36,
          height: 36,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: tint,
            borderRadius: BorderRadius.circular(12),
          ),
          child: StrokeIcon(
            icon,
            size: 18,
            color: iconColor,
            strokeWidth: strokeWidth,
          ),
        ),
        const SizedBox(width: AppSpace.s3),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: AppText.rowTitle),
              const SizedBox(height: 2),
              Text(body, style: AppText.bodyNote),
            ],
          ),
        ),
      ],
    );
  }
}

/// Shown when a player is under the minimum age (18 in v1). Calm, with no
/// blame: the account was closed and the phone number not kept.
class AdultsOnlyScreen extends StatelessWidget {
  const AdultsOnlyScreen({required this.services, super.key});

  final AppServices services;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    void done() => Navigator.of(context).pushReplacement(
      MaterialPageRoute<void>(builder: (_) => WelcomeScreen(services: services)),
    );
    return SignUpPage(
      children: [
        const SizedBox(height: 56),
        const Center(child: StepIconTile(AppIcons.heart)),
        const SizedBox(height: 14),
        Text(l10n.adultsOnlyTitle, key: const Key('adults-only'), style: AppText.title, textAlign: TextAlign.center),
        const SizedBox(height: 14),
        Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 320),
            child: Text(l10n.adultsOnlyBody, style: AppText.mutedBody, textAlign: TextAlign.center),
          ),
        ),
        const Spacer(),
        const SizedBox(height: AppSpace.s5),
        FilledButton(key: const Key('adults-only-ok'), onPressed: withTap(done), child: Text(l10n.adultsOnlyOk)),
        const SizedBox(height: AppSpace.s5),
      ],
    );
  }
}
