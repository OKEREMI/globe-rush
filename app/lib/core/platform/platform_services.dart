import 'integrity.dart';
import 'android/admob_ad_provider.dart';
import 'android/firebase_crash_reporter.dart';
import 'android/audioplayers_game_audio.dart';
import 'android/connectivity_network_type.dart';
import 'android/play_install_referrer_source.dart';
import 'android/secure_token_store.dart';
import 'android/share_plus_service.dart';
import 'android/url_launcher_link_opener.dart';
import 'ad_provider.dart';
import 'app_platform.dart';
import 'crash_reporter.dart';
import 'game_audio.dart';
import 'install_referrer.dart';
import 'link_opener.dart';
import 'network_type.dart';
import 'share_service.dart';
import 'token_store.dart';

ShareService createShareService() {
  return isPhone ? const SharePlusService() : NoShareService();
}

CrashReporter createCrashReporter() {
  return isPhone ? FirebaseCrashReporter() : const NoCrashReporter();
}

LinkOpener createLinkOpener() {
  return isPhone ? const UrlLauncherLinkOpener() : const NoLinkOpener();
}

TokenStore createTokenStore() {
  return isPhone ? const SecureTokenStore() : InMemoryTokenStore();
}

GameAudio createGameAudio() {
  return isPhone ? AudioplayersGameAudio() : SilentAudio();
}

AdProvider createAdProvider() {
  return isPhone ? AdmobAdProvider() : NoAds();
}

NetworkType createNetworkType() {
  return isPhone ? ConnectivityNetworkType() : NoWifi();
}

/// No Google Play Integrity library yet (added once the app is in Play Console).
IntegrityChecker createIntegrityChecker() => const NoIntegrity();

InstallReferrer createInstallReferrer() {
  return isPhone ? PlayInstallReferrerSource() : NoInstallReferrer();
}
