/// What happened when a full-screen ad was shown.
enum AdResult {
  /// The player watched to the end: the network will call our server.
  completed,

  /// The player closed it before the reward.
  closedEarly,

  /// No ad could be loaded in time ("No video right now").
  noFill,
}

/// Who the ads are for. Under-18s (or anyone whose age isn't known yet) get
/// non-personalised, PG-rated ads with teen treatment (Google Play rules).
class AdAudience {
  const AdAudience({required this.adult});
  final bool adult;
}

/// Shows ad-network videos. See `android/admob_ad_provider.dart`. The app
/// never decides a reward: only the server's verified callback does.
abstract interface class AdProvider {
  Future<void> configure(AdAudience audience);

  bool get rewardedReady;
  Future<void> loadRewarded();

  /// [userId] and [customData] travel to the network's server callback.
  Future<AdResult> showRewarded({
    required String userId,
    required String customData,
    required void Function() onOpened,
    required void Function() onClosed,
  });

  Future<void> loadInterstitial();
  Future<bool> showInterstitial({required void Function() onOpened, required void Function() onClosed});
}

/// Linux preview: no ad network, so there is never a video.
class NoAds implements AdProvider {
  @override
  Future<void> configure(AdAudience audience) async {}

  @override
  bool get rewardedReady => false;

  @override
  Future<void> loadRewarded() async {}

  @override
  Future<AdResult> showRewarded({
    required String userId,
    required String customData,
    required void Function() onOpened,
    required void Function() onClosed,
  }) async => AdResult.noFill;

  @override
  Future<void> loadInterstitial() async {}

  @override
  Future<bool> showInterstitial({required void Function() onOpened, required void Function() onClosed}) async =>
      false;
}
