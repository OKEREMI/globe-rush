/// Crash reports (Firebase Crashlytics on the phone). See
/// `android/firebase_crash_reporter.dart`. Reports carry no name, phone number
/// or player id; collection is on only while a signed-in player is present.
abstract interface class CrashReporter {
  /// Starts catching crashes; collection stays off until [setEnabled].
  Future<void> start();

  /// On after sign-in (the player accepted the Privacy Policy), off after sign-out.
  Future<void> setEnabled(bool enabled);
}

/// Linux preview and tests: nothing is sent.
class NoCrashReporter implements CrashReporter {
  const NoCrashReporter();

  @override
  Future<void> start() async {}

  @override
  Future<void> setEnabled(bool enabled) async {}
}
