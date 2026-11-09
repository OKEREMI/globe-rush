import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'core/app_services.dart';
import 'core/config/config_repository.dart';
import 'core/network/api_client.dart';
import 'core/platform/platform_services.dart';
import 'core/theme/app_theme.dart';
import 'features/auth/auth_controller.dart';
import 'features/auth/splash_screen.dart';
import 'l10n/generated/app_localizations.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  final api = ApiClient(http.Client());
  runApp(
    GlobeRushApp(
      services: AppServices(
        config: ConfigRepository(api, prefs),
        auth: AuthController(api, createTokenStore()),
      ),
    ),
  );
}

class GlobeRushApp extends StatelessWidget {
  const GlobeRushApp({required this.services, super.key});

  final AppServices services;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      onGenerateTitle: (context) => AppLocalizations.of(context).appName,
      theme: buildAppTheme(),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: SplashScreen(services: services),
    );
  }
}
