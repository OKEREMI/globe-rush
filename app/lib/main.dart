import 'dart:async';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'core/analytics/analytics.dart';
import 'core/app_services.dart';
import 'core/perf/frame_stats.dart';
import 'core/audio/game_sounds.dart';
import 'core/config/config_repository.dart';
import 'core/network/api_client.dart';
import 'core/platform/platform_services.dart';
import 'core/settings/app_settings.dart';
import 'core/theme/app_theme.dart';
import 'features/auth/auth_controller.dart';
import 'features/auth/splash_screen.dart';
import 'features/boosts/boost_store.dart';
import 'core/ads/ads_controller.dart';
import 'features/daily/daily_repository.dart';
import 'features/home/home_store.dart';
import 'features/home/notices_store.dart';
import 'features/prizes/prize_store.dart';
import 'features/referrals/referral_store.dart';
import 'features/wallet/wallet_store.dart';
import 'features/rounds/round_repository.dart';
import 'features/rounds/round_store.dart';
import 'features/rounds/round_sync.dart';
import 'l10n/generated/app_localizations.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final crash = createCrashReporter();
  await crash.start();
  final prefs = await SharedPreferences.getInstance();
  final api = ApiClient(http.Client());
  final config = ConfigRepository(api, prefs);
  final auth = AuthController(api, createTokenStore(), integrity: createIntegrityChecker());
  final settings = AppSettings(auth, prefs);
  final home = HomeStore(auth, prefs);
  final gameAudio = createGameAudio();
  final sounds = GameSounds(gameAudio, settings, home);
  unawaited(gameAudio.preload());
  final analytics = Analytics(auth, prefs);
  FrameStats.start(analytics);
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
        links: createLinkOpener(),
        crash: crash,
        settings: settings,
        home: home,
        analytics: analytics,
        sounds: sounds,
        ads: AdsController(
          auth: auth,
          provider: createAdProvider(),
          network: createNetworkType(),
          sounds: sounds,
          config: config,
          prefs: prefs,
          analytics: analytics,
        ),
        boosts: BoostStore(auth),
        wallet: WalletStore(auth, prefs),
        referrals: ReferralStore(auth, prefs, createInstallReferrer()),
        prizes: PrizeStore(auth),
        notices: NoticesStore(auth, prefs),
      ),
    ),
  );
}

class GlobeRushApp extends StatelessWidget {
  const GlobeRushApp({required this.services, super.key});

  final AppServices services;

  @override
  Widget build(BuildContext context) {
    final settings = services.settings;
    return ListenableBuilder(
      listenable: settings,
      builder: (context, _) => MaterialApp(
        debugShowCheckedModeBanner: false,
        onGenerateTitle: (context) => AppLocalizations.of(context).appName,
        theme: buildAppTheme(calm: settings.calmMode),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        builder: (context, child) => SettingsScope(
          settings: settings,
          child: SoundLifecycle(
            sounds: services.sounds,
            child: MediaQuery(
            data: MediaQuery.of(context).copyWith(
                textScaler: TextScaler.linear(settings.textScale),
              ),
              child: child!,
            ),
          ),
        ),
        home: SplashScreen(services: services),
      ),
    );
  }
}
