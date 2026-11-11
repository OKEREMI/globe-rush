import '../features/auth/auth_controller.dart';
import '../features/daily/daily_repository.dart';
import '../features/rounds/round_repository.dart';
import '../features/rounds/round_sync.dart';
import '../features/boosts/boost_store.dart';
import '../features/home/home_store.dart';
import '../features/home/notices_store.dart';
import '../features/prizes/prize_store.dart';
import '../features/referrals/referral_store.dart';
import '../features/wallet/wallet_store.dart';
import 'ads/ads_controller.dart';
import 'analytics/analytics.dart';
import 'audio/game_sounds.dart';
import 'config/config_repository.dart';
import 'settings/app_settings.dart';
import 'platform/crash_reporter.dart';
import 'platform/link_opener.dart';
import 'platform/share_service.dart';

/// The app's long-lived objects, built once in `main`.
class AppServices {
  const AppServices({
    required this.config,
    required this.auth,
    required this.rounds,
    required this.sync,
    required this.daily,
    required this.share,
    required this.settings,
    required this.home,
    required this.analytics,
    required this.sounds,
    required this.ads,
    required this.boosts,
    required this.wallet,
    required this.referrals,
    required this.prizes,
    required this.notices,
    this.links = const NoLinkOpener(),
    this.crash = const NoCrashReporter(),
  });

  final ConfigRepository config;
  final AuthController auth;
  final RoundRepository rounds;
  final RoundSync sync;
  final DailyRepository daily;
  final ShareService share;
  final AppSettings settings;
  final HomeStore home;
  final Analytics analytics;
  final GameSounds sounds;
  final AdsController ads;
  final BoostStore boosts;
  final WalletStore wallet;
  final ReferralStore referrals;
  final PrizeStore prizes;
  final NoticesStore notices;

  /// Opens the Play Store or a web page outside the app.
  final LinkOpener links;

  /// Crash reports; on only while a signed-in player is present.
  final CrashReporter crash;
}
