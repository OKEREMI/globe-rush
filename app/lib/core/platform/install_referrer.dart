/// Reads the invite code a Play Store link carried (Google Play Install
/// Referrer). See `android/play_install_referrer_source.dart`.
abstract interface class InstallReferrer {
  /// The raw referrer string, e.g. `gr_code=ABC2345`, or null.
  Future<String?> read();
}

/// Linux preview and tests: there is no Play Store.
class NoInstallReferrer implements InstallReferrer {
  @override
  Future<String?> read() async => null;
}
