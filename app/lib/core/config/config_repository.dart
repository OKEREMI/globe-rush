import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../network/api_client.dart';

class RemoteConfig {
  const RemoteConfig(this.version, this.values);

  final int version;
  final Map<String, dynamic> values;
}

const _etagKey = 'config_etag';
const _bodyKey = 'config_body';

/// Fetches country config at launch and keeps the last copy for offline use.
class ConfigRepository {
  ConfigRepository(this._api, this._prefs);

  final ApiClient _api;
  final SharedPreferences _prefs;

  RemoteConfig? current;

  /// Throws [ApiException] only when there is no cached copy to fall back on.
  Future<RemoteConfig> load() async {
    try {
      final etag = _prefs.getString(_etagKey);
      final response = await _api.get(
        '/v1/config',
        headers: etag == null ? null : {'if-none-match': etag},
      );
      if (response.status != 304 && response.body != null) {
        await _save(response);
      }
    } on ApiException {
      if (_cached() == null) rethrow;
    }
    return current = _cached()!;
  }

  Future<void> _save(ApiResponse response) async {
    await _prefs.setString(_bodyKey, jsonEncode(response.body));
    final etag = response.etag;
    if (etag != null) await _prefs.setString(_etagKey, etag);
  }

  RemoteConfig? _cached() {
    final text = _prefs.getString(_bodyKey);
    if (text == null) return null;
    final body = jsonDecode(text) as Map<String, dynamic>;
    return RemoteConfig(
      body['version'] as int,
      body['config'] as Map<String, dynamic>,
    );
  }
}
