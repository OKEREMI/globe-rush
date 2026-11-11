import 'package:flutter/material.dart';

import '../../core/audio/game_sounds.dart';
import '../../core/app_services.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../help/support_contact.dart';
import '../home/home_screen.dart';
import '../rounds/engine/generators.dart' show generatorVersion;
import 'age_screen.dart';
import 'auth_controller.dart';
import 'welcome_screen.dart';

/// Loads config, checks the session, then opens the right first screen.
class SplashScreen extends StatefulWidget {
  const SplashScreen({required this.services, super.key});

  final AppServices services;

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  String? _message;

  @override
  void initState() {
    super.initState();
    _start();
  }

  Future<void> _start() async {
    setState(() => _message = null);
    final StartupState state;
    try {
      final config = await widget.services.config.load();
      final minimum = config.values['min_generator_version'];
      if (minimum is int && minimum > generatorVersion) {
        if (mounted) {
          setState(() => _message = AppLocalizations.of(context).updateRequired);
        }
        return;
      }
      state = await widget.services.auth.restoreSession();
    } on ApiException {
      if (mounted) {
        setState(() => _message = AppLocalizations.of(context).startupFailed);
      }
      return;
    }
    if (!mounted) return;
    if (state == StartupState.banned) {
      final email = SupportContact.fromConfig(widget.services.config.current?.values).email;
      setState(() => _message = AppLocalizations.of(context).accountBanned(email));
      return;
    }
    _open(state);
  }

  void _open(StartupState state) {
    final services = widget.services;
    final Widget next = switch (state) {
      StartupState.needsAge => AgeScreen(services: services),
      StartupState.signedIn => HomeScreen(services: services),
      _ => WelcomeScreen(services: services),
    };
    Navigator.of(
      context,
    ).pushReplacement(MaterialPageRoute<void>(builder: (_) => next));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final message = _message;
    return Scaffold(
      backgroundColor: AppColors.brandBlue,
      body: Padding(
        padding: const EdgeInsets.all(AppSpace.s5),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Center(
              child: StrokeIcon(
                AppIcons.globe,
                size: 112,
                color: Colors.white,
                strokeWidth: 1.5,
              ),
            ),
            const SizedBox(height: AppSpace.s2),
            Text(l10n.appName, style: AppText.logo, textAlign: TextAlign.center),
            if (message != null) ...[
              const SizedBox(height: AppSpace.s6),
              Text(
                message,
                textAlign: TextAlign.center,
                style: AppText.bodyStrong.copyWith(color: Colors.white),
              ),
              const SizedBox(height: AppSpace.s4),
              TextButton(
                onPressed: withTap(_start),
                style: TextButton.styleFrom(foregroundColor: Colors.white),
                child: Text(
                  l10n.retry,
                  style: AppText.secondaryButton.copyWith(color: Colors.white),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
