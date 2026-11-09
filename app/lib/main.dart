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
import 'features/daily/daily_repository.dart';
import 'features/rounds/round_repository.dart';
import 'features/rounds/round_store.dart';
import 'features/rounds/round_sync.dart';
import 'l10n/generated/app_localizations.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  final api = ApiClient(http.Client());
  final config = ConfigRepository(api, prefs);
  final auth = AuthController(api, createTokenStore());
  final rounds = RoundRepository(
    auth: auth,
    config: config,
    prefs: prefs,
    store: FileRoundStore.inAppSupport(),
  );
  runApp(
    GlobeRushApp(
      services: AppServices(
        config: config,
        auth: auth,
        rounds: rounds,
        sync: RoundSync(rounds),
        daily: DailyRepository(auth, prefs),
        share: createShareService(),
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
