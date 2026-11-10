/// Whether the phone is on Wi-Fi. Ads preload only on Wi-Fi (decision G8).
/// See `android/connectivity_network_type.dart`.
abstract interface class NetworkType {
  Future<bool> onWifi();
}

/// Linux preview and tests: never Wi-Fi, so nothing preloads.
class NoWifi implements NetworkType {
  @override
  Future<bool> onWifi() async => false;
}
