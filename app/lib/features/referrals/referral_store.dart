import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/network/api_client.dart';
import '../../core/platform/install_referrer.dart';
import '../auth/auth_controller.dart';

const _pendingCodeKey = 'pending_invite_code';
const _pendingSourceKey = 'pending_invite_source';
const _referrerReadKey = 'install_referrer_read';
const _shownAtKey = 'invite_shown_at';

class ReferralFriend {
  const ReferralFriend({required this.status, required this.playDays});
  final String status;
  final int playDays;
}

class ReferralSummary {
  ReferralSummary.fromJson(Map<String, dynamic> json)
    : enabled = json['enabled'] as bool,
      code = json['code'] as String?,
      link = json['link'] as String?,
      rewardKobo = json['reward_kobo'] as int,
      playDaysNeeded = json['play_days_needed'] as int,
      monthlyCap = json['monthly_cap'] as int,
      thisMonth = json['this_month'] as int,
      friends = (json['friends'] as List)
          .cast<Map<String, dynamic>>()
          .map((f) => ReferralFriend(status: f['status'] as String, playDays: f['play_days'] as int))
          .toList();

  final bool enabled;
  final String? code;
  final String? link;
  final int rewardKobo;
  final int playDaysNeeded;
  final int monthlyCap;
  final int thisMonth;
  final List<ReferralFriend> friends;
}

/// Why the invite pop-up may appear (decision E10). Never during play.
enum InviteMoment { greatResult, dailyFinished, payoutArrived }

/// Invites (prompt 15), behind the `referrals` flag. The server decides who
/// counts and pays; the app only shares, claims, and picks quiet moments.
class ReferralStore extends ChangeNotifier {
  ReferralStore(this._auth, this._prefs, this._installReferrer);

  final AuthController _auth;
  final SharedPreferences _prefs;
  final InstallReferrer _installReferrer;

  ReferralSummary? summary;

  Future<void> load() async {
    try {
      summary = ReferralSummary.fromJson((await _auth.authorizedGet('/v1/referrals'))!);
    } on ApiException {
      // Offline: keep what we had.
    }
    notifyListeners();
  }

  /// Once, on first launch: a Play Store link may have carried a code.
  Future<void> readInstallReferrer() async {
    if (_prefs.getBool(_referrerReadKey) == true) return;
    final raw = await _installReferrer.read();
    await _prefs.setBool(_referrerReadKey, true);
    final code = raw == null ? null : Uri.splitQueryString(raw)['gr_code'];
    if (code != null && code.isNotEmpty && _prefs.getString(_pendingCodeKey) == null) {
      await _prefs.setString(_pendingCodeKey, code);
      await _prefs.setString(_pendingSourceKey, 'link');
    }
  }

  String? get pendingCode => _prefs.getString(_pendingCodeKey);

  /// The code typed at sign-up (a fallback to the link).
  Future<void> setTypedCode(String code) async {
    final clean = code.trim().toUpperCase();
    if (clean.isEmpty) return;
    await _prefs.setString(_pendingCodeKey, clean);
    await _prefs.setString(_pendingSourceKey, 'code');
  }

  /// After sign-up: tells the server who invited this player, once.
  Future<void> claimPending({required bool enabled}) async {
    final code = pendingCode;
    if (code == null || !enabled) return;
    try {
      await _auth.authorizedPost('/v1/referrals/claim', {
        'code': code,
        'source': _prefs.getString(_pendingSourceKey) ?? 'code',
      });
    } on ApiException catch (error) {
      if (error.status == 0) return; // offline: try again next time
    }
    await _prefs.remove(_pendingCodeKey);
    await _prefs.remove(_pendingSourceKey);
  }

  /// The pop-up's rules: flag on, not in the first days, not right after a
  /// video, and at most once every few days. "Not now" counts as shown.
  bool shouldOffer({
    required InviteMoment moment,
    required DateTime? joinedAt,
    required bool justWatchedVideo,
    required int minAccountDays,
    required int everyDays,
    DateTime? now,
  }) {
    final summary = this.summary;
    if (summary == null || !summary.enabled || summary.code == null) return false;
    if (justWatchedVideo || joinedAt == null) return false;
    final today = now ?? DateTime.now();
    if (today.difference(joinedAt).inHours < minAccountDays * 24) return false;
    final shownAt = _prefs.getInt(_shownAtKey);
    if (shownAt != null && today.millisecondsSinceEpoch - shownAt < everyDays * 86400000) return false;
    return true;
  }

  Future<void> markShown([DateTime? now]) =>
      _prefs.setInt(_shownAtKey, (now ?? DateTime.now()).millisecondsSinceEpoch);

  void clear() {
    summary = null;
    notifyListeners();
  }
}
