import 'dart:async';

import 'package:google_mobile_ads/google_mobile_ads.dart';

import '../ad_provider.dart';

/// Ad unit ids come from `config/ads.json` (git-ignored) through
/// `--dart-define-from-file`. Empty means no ads in this build.
const _rewardedUnit = String.fromEnvironment('ADMOB_REWARDED_UNIT');
const _interstitialUnit = String.fromEnvironment('ADMOB_INTERSTITIAL_UNIT');
const _loadTimeout = Duration(seconds: 5);

class AdmobAdProvider implements AdProvider {
  bool _started = false;
  bool _adult = false;
  RewardedAd? _rewarded;
  InterstitialAd? _interstitial;
  Completer<void>? _rewardedLoading;

  AdRequest get _request => AdRequest(nonPersonalizedAds: !_adult);

  Future<void> _start() async {
    if (_started) return;
    _started = true;
    await MobileAds.instance.initialize();
  }

  @override
  Future<void> configure(AdAudience audience) async {
    await _start();
    _adult = audience.adult;
    await MobileAds.instance.updateRequestConfiguration(
      RequestConfiguration(
        maxAdContentRating: audience.adult ? MaxAdContentRating.unspecified : MaxAdContentRating.pg,
        ageRestrictedTreatment: audience.adult ? AgeRestrictedTreatment.unspecified : AgeRestrictedTreatment.teen,
      ),
    );
  }

  @override
  bool get rewardedReady => _rewarded != null;

  @override
  Future<void> loadRewarded() async {
    if (_rewardedUnit.isEmpty || _rewarded != null) return;
    final loading = _rewardedLoading;
    if (loading != null) return loading.future;
    final completer = _rewardedLoading = Completer<void>();
    await _start();
    await RewardedAd.load(
      adUnitId: _rewardedUnit,
      request: _request,
      rewardedAdLoadCallback: RewardedAdLoadCallback(
        onAdLoaded: (ad) {
          _rewarded = ad;
          _rewardedLoading = null;
          completer.complete();
        },
        onAdFailedToLoad: (_) {
          _rewardedLoading = null;
          completer.complete();
        },
      ),
    );
    return completer.future;
  }

  @override
  Future<AdResult> showRewarded({
    required String userId,
    required String customData,
    required void Function() onOpened,
    required void Function() onClosed,
  }) async {
    if (_rewarded == null) await loadRewarded().timeout(_loadTimeout, onTimeout: () {});
    final ad = _rewarded;
    if (ad == null) return AdResult.noFill;
    _rewarded = null;
    final done = Completer<AdResult>();
    var earned = false;
    await ad.setServerSideOptions(ServerSideVerificationOptions(userId: userId, customData: customData));
    ad.fullScreenContentCallback = FullScreenContentCallback<RewardedAd>(
      onAdShowedFullScreenContent: (_) => onOpened(),
      onAdDismissedFullScreenContent: (shown) {
        shown.dispose();
        onClosed();
        if (!done.isCompleted) done.complete(earned ? AdResult.completed : AdResult.closedEarly);
      },
      onAdFailedToShowFullScreenContent: (shown, _) {
        shown.dispose();
        onClosed();
        if (!done.isCompleted) done.complete(AdResult.noFill);
      },
    );
    await ad.show(onUserEarnedReward: (_, _) => earned = true);
    return done.future;
  }

  @override
  Future<void> loadInterstitial() async {
    if (_interstitialUnit.isEmpty || _interstitial != null) return;
    await _start();
    await InterstitialAd.load(
      adUnitId: _interstitialUnit,
      request: _request,
      adLoadCallback: InterstitialAdLoadCallback(
        onAdLoaded: (ad) => _interstitial = ad,
        onAdFailedToLoad: (_) {},
      ),
    );
  }

  @override
  Future<bool> showInterstitial({required void Function() onOpened, required void Function() onClosed}) async {
    final ad = _interstitial;
    if (ad == null) return false;
    _interstitial = null;
    final done = Completer<bool>();
    ad.fullScreenContentCallback = FullScreenContentCallback<InterstitialAd>(
      onAdShowedFullScreenContent: (_) => onOpened(),
      onAdDismissedFullScreenContent: (shown) {
        shown.dispose();
        onClosed();
        if (!done.isCompleted) done.complete(true);
      },
      onAdFailedToShowFullScreenContent: (shown, _) {
        shown.dispose();
        onClosed();
        if (!done.isCompleted) done.complete(false);
      },
    );
    await ad.show();
    return done.future;
  }
}
