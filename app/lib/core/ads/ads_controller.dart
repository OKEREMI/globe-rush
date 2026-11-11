import 'dart:async';

import 'package:shared_preferences/shared_preferences.dart';

import '../../features/auth/auth_controller.dart';
import '../analytics/analytics.dart';
import '../audio/game_sounds.dart';
import '../config/config_repository.dart';
import '../network/api_client.dart';
import '../platform/ad_provider.dart';
import '../platform/network_type.dart';

/// Google's test ad units never call our server. In development the app asks
/// the server to send itself a callback signed with a local test key; it goes
/// through exactly the same checks (the server refuses this in production).
const _simulateSsv = bool.fromEnvironment('ADS_SIMULATE_SSV');
const _defaultPollEvery = Duration(seconds: 1);
const _defaultPollFor = Duration(seconds: 10);
const _interstitialDayKey = 'interstitial_day';
const _interstitialCountKey = 'interstitial_count';
const _roundsSinceKey = 'interstitial_rounds_since';

/// How a rewarded video ended, from the player's point of view.
enum VideoOutcome {
  /// The server verified the video: the boost or continue is ready.
  ready,

  /// Watched, but the server hasn't confirmed yet ("on its way").
  onItsWay,

  /// Closed before the end, or the server refused: nothing granted, no penalty.
  notGranted,

  /// No video could be loaded right now.
  noVideo,

  /// Today's videos are used up.
  limit,

  /// Offline or the server couldn't be reached.
  offline,
}

/// A video the server agreed to: AdMob token, or a sponsor view (flag off for now).
class VideoOffer {
  const VideoOffer({required this.token, required this.userId});
  final String token;
  final String userId;
}

/// Rewarded videos and interstitials. Only the server grants rewards; the
/// app just shows the video and asks whether the server has verified it.
class AdsController {
  AdsController({
    required this._auth,
    required this._provider,
    required this._network,
    required this._sounds,
    required this._config,
    required this._prefs,
    required this._analytics,
    DateTime Function()? clock,
    this._pollEvery = _defaultPollEvery,
    this._pollFor = _defaultPollFor,
  }) : _clock = clock ?? DateTime.now;

  final AuthController _auth;
  final AdProvider _provider;
  final NetworkType _network;
  final GameSounds _sounds;
  final ConfigRepository _config;
  final SharedPreferences _prefs;
  final Analytics _analytics;
  final DateTime Function() _clock;
  final Duration _pollEvery;
  final Duration _pollFor;

  /// Set when a rewarded video or continue was watched: no interstitial next.
  bool _justWatched = false;
  bool _adult = false;

  Map<String, dynamic> get _values => _config.current?.values ?? const {};

  /// Under-18s, and anyone whose age isn't known yet, get non-personalised ads.
  Future<void> setAudience({required bool adult}) async {
    _adult = adult;
    await _provider.configure(AdAudience(adult: adult));
  }

  bool get adult => _adult;

  /// True right after a rewarded video: no interstitial and no invite pop-up next.
  bool get justWatchedVideo => _justWatched;

  /// Preloads only on Wi-Fi (decision G8). On mobile data a video loads when tapped.
  Future<void> preloadIfWifi() async {
    if (_values['preload_ads_on_wifi_only'] == false || await _network.onWifi()) {
      await _provider.loadRewarded();
      await _provider.loadInterstitial();
    }
  }

  /// The player opened an offer: start loading a video now, on any network,
  /// so it is ready by the time they tap Watch.
  Future<void> loadForOffer() => _provider.loadRewarded();

  /// Asks the server for a single-use token for a boost from the sheet.
  Future<VideoOffer?> requestBoostToken(String reward) async {
    final body = await _auth.authorizedPost('/v1/ads/reward-token', {'reward': reward});
    return VideoOffer(token: body!['token'] as String, userId: body['user_id'] as String);
  }

  /// Shows the video for [offer], then waits for the server's verdict.
  Future<VideoOutcome> watch(VideoOffer offer, {required String reward}) async {
    unawaited(_analytics.track('ad_started', type: reward));
    final result = await _provider.showRewarded(
      userId: offer.userId,
      customData: offer.token,
      onOpened: _sounds.pauseForAd,
      onClosed: _sounds.resumeAfterAd,
    );
    unawaited(preloadIfWifi());
    if (result == AdResult.noFill) return VideoOutcome.noVideo;
    if (result == AdResult.closedEarly) return VideoOutcome.notGranted;
    _justWatched = true;
    unawaited(_analytics.track('ad_completed', type: reward));
    if (_simulateSsv) await _simulateCallback(offer.token);
    return waitForServer(offer.token);
  }

  Future<void> _simulateCallback(String token) async {
    try {
      await _auth.authorizedPost('/dev/ads/simulate-ssv', {'token': token});
    } on ApiException {
      // The poll below reports what the server decided.
    }
  }

  /// Polls the token for up to 10 seconds. Never decides anything itself.
  Future<VideoOutcome> waitForServer(String token) async {
    final deadline = _clock().add(_pollFor);
    while (true) {
      try {
        final body = await _auth.authorizedGet('/v1/ads/reward-token/$token');
        switch (body!['status']) {
          case 'verified':
            unawaited(_analytics.track('boost_granted', type: body['reward'] as String?));
            return VideoOutcome.ready;
          case 'rejected' || 'expired':
            return VideoOutcome.notGranted;
        }
      } on ApiException catch (error) {
        if (error.status == 0) return VideoOutcome.onItsWay;
      }
      if (!_clock().isBefore(deadline)) return VideoOutcome.onItsWay;
      await Future<void>.delayed(_pollEvery);
    }
  }

  /// Maps a refused offer to what the sheet should say.
  static VideoOutcome refusal(ApiException error) {
    if (error.status == 0) return VideoOutcome.offline;
    return switch (error.code) {
      'daily_limit' => VideoOutcome.limit,
      _ => VideoOutcome.noVideo,
    };
  }

  // -------------------------------------------------------------------------
  // Interstitials (decision G26)

  String _lagosDay() {
    // Nigeria only in v1: caps reset at Lagos midnight (UTC+1, no daylight saving).
    return _clock().toUtc().add(const Duration(hours: 1)).toIso8601String().substring(0, 10);
  }

  int _shownToday() {
    if (_prefs.getString(_interstitialDayKey) != _lagosDay()) return 0;
    return _prefs.getInt(_interstitialCountKey) ?? 0;
  }

  /// Whether an interstitial may show as the player leaves a Quick Round result.
  bool interstitialAllowed({required int roundsPlayed, required bool calm}) {
    final cap = _values[calm ? 'calm_mode_interstitial_cap' : 'interstitial_cap'];
    final everyN = _values['interstitial_every_n_rounds'];
    final freeRounds = _values['interstitial_first_rounds_free'];
    if (cap is! int || everyN is! int) return false;
    if (_justWatched) return false;
    if (roundsPlayed < (freeRounds is int ? freeRounds : 0)) return false;
    if ((_prefs.getInt(_roundsSinceKey) ?? 0) < everyN) return false;
    return _shownToday() < cap;
  }

  /// Call after every finished Quick Round, before [maybeShowInterstitial].
  Future<void> countRound() async {
    await _prefs.setInt(_roundsSinceKey, (_prefs.getInt(_roundsSinceKey) ?? 0) + 1);
  }

  /// Shows one between rounds if the rules allow. Never during play, never
  /// after the Daily Puzzle, never right after a rewarded video.
  Future<void> maybeShowInterstitial({required int roundsPlayed, required bool calm}) async {
    final allowed = interstitialAllowed(roundsPlayed: roundsPlayed, calm: calm);
    _justWatched = false;
    if (!allowed) return;
    final shown = await _provider.showInterstitial(
      onOpened: _sounds.pauseForAd,
      onClosed: _sounds.resumeAfterAd,
    );
    unawaited(preloadIfWifi());
    if (!shown) return;
    final count = _shownToday() + 1;
    await _prefs.setString(_interstitialDayKey, _lagosDay());
    await _prefs.setInt(_interstitialCountKey, count);
    await _prefs.setInt(_roundsSinceKey, 0);
    unawaited(_analytics.track('interstitial_shown'));
  }
}
