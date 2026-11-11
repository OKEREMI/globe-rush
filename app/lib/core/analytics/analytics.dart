import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../../features/auth/auth_controller.dart';
import '../network/api_client.dart';

const _queueKey = 'analytics_queue';
const _maxQueued = 100;
const _batchSize = 50;

/// Sends a few product events to our own server. Money events never come from
/// here; the server records those itself.
class Analytics {
  Analytics(this._auth, this._prefs);

  final AuthController _auth;
  final SharedPreferences _prefs;

  List<Map<String, dynamic>> _queue() {
    final text = _prefs.getString(_queueKey);
    return text == null ? [] : (jsonDecode(text) as List).cast<Map<String, dynamic>>();
  }

  Future<void> track(String name, {String? type, int? value}) async {
    final queue = _queue()
      ..add({
        'name': name,
        'at_ms': DateTime.now().millisecondsSinceEpoch,
        if (type != null || value != null)
          'props': {'type': ?type, 'value': ?value},
      });
    final kept = queue.length > _maxQueued ? queue.sublist(queue.length - _maxQueued) : queue;
    await _prefs.setString(_queueKey, jsonEncode(kept));
  }

  Future<void> flush() async {
    final queue = _queue();
    if (queue.isEmpty) return;
    final batch = queue.take(_batchSize).toList();
    try {
      await _auth.authorizedPost('/v1/events', {'events': batch});
      await _prefs.setString(_queueKey, jsonEncode(queue.skip(batch.length).toList()));
    } on ApiException catch (error) {
      // A batch the server refuses as invalid can never be accepted: drop it
      // so it doesn't block every later event. Anything else is kept.
      if (error.status == 400) {
        await _prefs.setString(_queueKey, jsonEncode(queue.skip(batch.length).toList()));
      }
    }
  }
}
