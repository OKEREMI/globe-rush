import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/network/api_client.dart';
import '../auth/auth_controller.dart';
import '../rounds/engine/generators.dart' show Json;

const _seenKey = 'notices_seen_at';

/// A prize won or a withdrawal finished (decision C8: no push in v1, so
/// these show on Home until dismissed).
class Notice {
  Notice.fromJson(Json json)
    : kind = json['kind'] as String,
      at = DateTime.parse(json['at'] as String),
      title = json['title'] as String?,
      rank = json['rank'] as int?,
      rp = json['rp'] as int,
      status = json['status'] as String?;

  final String kind;
  final DateTime at;
  final String? title;
  final int? rank;
  final int rp;
  final String? status;

  bool get isPayoutPaid => kind == 'withdrawal' && status == 'paid';
}

class NoticesStore extends ChangeNotifier {
  NoticesStore(this._auth, this._prefs);

  final AuthController _auth;
  final SharedPreferences _prefs;

  List<Notice> notices = const [];

  /// The first look starts from "now", so old history doesn't flood Home.
  DateTime get _seenAt {
    final stored = _prefs.getString(_seenKey);
    return stored == null ? DateTime.now().toUtc().subtract(const Duration(days: 7)) : DateTime.parse(stored);
  }

  Future<void> load() async {
    try {
      final since = Uri.encodeQueryComponent(_seenAt.toUtc().toIso8601String());
      final body = await _auth.authorizedGet('/v1/notices?since=$since');
      notices = (body!['notices'] as List).cast<Json>().map(Notice.fromJson).toList();
      notifyListeners();
    } on ApiException {
      // Offline: show them next time.
    }
  }

  Future<void> dismissAll() async {
    if (notices.isEmpty) return;
    await _prefs.setString(_seenKey, notices.first.at.toUtc().toIso8601String());
    notices = const [];
    notifyListeners();
  }

  void clear() {
    notices = const [];
    notifyListeners();
  }
}
