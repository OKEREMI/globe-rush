/// Device integrity (Google Play Integrity), behind our own interface (M6).
/// Google's library is added once the app is in Play Console (setup
/// checklist); until then there is no token and the server records "not
/// available", which is never held against anyone.
abstract interface class IntegrityChecker {
  /// A token for the server to verify, or null when the check isn't available.
  Future<String?> token();
}

class NoIntegrity implements IntegrityChecker {
  const NoIntegrity();

  @override
  Future<String?> token() async => null;
}
