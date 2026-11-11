import 'dart:convert';

import 'package:app/core/analytics/analytics.dart';
import 'package:app/core/app_services.dart';
import 'package:app/core/audio/game_sounds.dart';
import 'package:app/core/config/config_repository.dart';
import 'package:app/core/platform/crash_reporter.dart';
import 'package:app/core/platform/link_opener.dart';
import 'package:app/core/network/api_client.dart';
import 'package:app/core/platform/game_audio.dart';
import 'package:app/core/platform/share_service.dart';
import 'package:app/core/platform/token_store.dart';
import 'package:app/core/settings/app_settings.dart';
import 'package:app/core/ads/ads_controller.dart';
import 'package:app/core/platform/ad_provider.dart';
import 'package:app/core/platform/network_type.dart';
import 'package:app/features/auth/auth_controller.dart';
import 'package:app/features/boosts/boost_store.dart';
import 'package:app/features/daily/daily_repository.dart';
import 'package:app/features/home/home_store.dart';
import 'package:app/features/home/notices_store.dart';
import 'package:app/features/prizes/prize_store.dart';
import 'package:app/features/referrals/referral_store.dart';
import 'package:app/features/wallet/wallet_store.dart';
import 'package:app/core/platform/install_referrer.dart';
import 'package:app/features/rounds/round_repository.dart';
import 'package:app/features/rounds/round_store.dart';
import 'package:app/features/rounds/round_sync.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

typedef Handler = http.Response Function(String path, Map<String, dynamic> body);

http.Response jsonResponse(
  Object? body, {
  int status = 200,
  Map<String, String> headers = const {},
}) {
  return http.Response(
    jsonEncode(body),
    status,
    headers: {'content-type': 'application/json', ...headers},
  );
}

http.Response errorResponse(String code, int status) {
  return jsonResponse({'error': code}, status: status);
}

const configBody = {
  'version': 1,
  'config': {'daily_rp_cap': 300},
};

Map<String, dynamic> session({bool ageSet = false, bool isAdult = false}) {
  return {
    'access_token': 'access',
    'refresh_token': 'refresh-new',
    'user': {'age_set': ageSet, 'is_adult': isAdult},
  };
}

/// Records every request and answers through [handler].
class FakeServer {
  FakeServer(this.handler);

  Handler handler;
  final requests = <String>[];
  final bodies = <String, Map<String, dynamic>>{};

  late final http.Client client = MockClient((request) async {
    final path = request.url.path;
    requests.add(path);
    final body = request.body.isEmpty
        ? <String, dynamic>{}
        : jsonDecode(request.body) as Map<String, dynamic>;
    bodies[path] = body;
    if (path == '/v1/config' && request.method == 'GET') {
      return handler(path, {'if-none-match': request.headers['if-none-match']});
    }
    return handler(path, body);
  });
}

Future<(AppServices, InMemoryTokenStore)> buildServices(
  FakeServer server, {
  AdProvider? ads,
  NetworkType? network,
  InstallReferrer? installReferrer,
  LinkOpener? links,
  CrashReporter? crash,
}) async {
  final prefs = await SharedPreferences.getInstance();
  final api = ApiClient(server.client, baseUrl: 'http://test');
  final store = InMemoryTokenStore();
  final config = ConfigRepository(api, prefs);
  final auth = AuthController(api, store);
  final settings = AppSettings(auth, prefs);
  final home = HomeStore(auth, prefs);
  final sounds = GameSounds(SilentAudio(), settings, home);
  final analytics = Analytics(auth, prefs);
  final rounds = RoundRepository(
    auth: auth,
    config: config,
    prefs: prefs,
    store: InMemoryRoundStore(),
  );
  return (
    AppServices(
      config: config,
      auth: auth,
      rounds: rounds,
      sync: RoundSync(rounds),
      daily: DailyRepository(auth, prefs),
      share: NoShareService(),
      settings: settings,
      home: home,
      analytics: analytics,
      sounds: sounds,
      ads: AdsController(
        auth: auth,
        provider: ads ?? NoAds(),
        network: network ?? NoWifi(),
        sounds: sounds,
        config: config,
        prefs: prefs,
        analytics: analytics,
        pollEvery: Duration.zero,
      ),
      boosts: BoostStore(auth),
      wallet: WalletStore(auth, prefs),
      referrals: ReferralStore(auth, prefs, installReferrer ?? NoInstallReferrer()),
      prizes: PrizeStore(auth),
      notices: NoticesStore(auth, prefs),
      links: links ?? const NoLinkOpener(),
      crash: crash ?? const NoCrashReporter(),
    ),
    store,
  );
}
