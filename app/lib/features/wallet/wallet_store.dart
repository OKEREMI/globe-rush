import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../../core/network/api_client.dart';
import '../auth/auth_controller.dart';
import '../rounds/engine/generators.dart' show Json;

class PayoutMethod {
  PayoutMethod.fromJson(Json json)
    : minKobo = json['min_kobo'] as int?,
      feeKobo = (json['fee_kobo'] as int?) ?? 0;

  final int? minKobo;
  final int feeKobo;
}

class Withdrawal {
  Withdrawal.fromJson(Json json)
    : id = json['id'] as String,
      method = json['method'] as String,
      amountRp = json['amount_rp'] as int,
      amountKobo = json['amount_kobo'] as int,
      feeKobo = (json['fee_kobo'] as int?) ?? 0,
      status = json['status'] as String,
      holdUntil = _date(json['hold_until']),
      createdAt = DateTime.parse(json['created_at'] as String);

  final String id;
  final String method;
  final int amountRp;
  final int amountKobo;
  final int feeKobo;
  final String status;
  final DateTime? holdUntil;
  final DateTime createdAt;

  bool get returned => const {'failed', 'rejected', 'cancelled'}.contains(status);
}

class PrizePoolLine {
  PrizePoolLine.fromJson(Json json)
    : id = json['id'] as String,
      sponsor = json['sponsor'] as String,
      title = json['title'] as String,
      totalRp = json['total_rp'] as int,
      periodStart = json['period_start'] == null ? null : DateTime.parse(json['period_start'] as String),
      periodEnd = DateTime.parse(json['period_end'] as String);

  final String id;
  final String sponsor;
  final String title;
  final int totalRp;
  final DateTime? periodStart;
  final DateTime periodEnd;
}

class WalletData {
  WalletData.fromJson(Json json)
    : available = json['available'] as int,
      pending = json['pending'] as int,
      nextReleaseAt = _date(json['next_release_at']),
      frozen = json['frozen'] as bool,
      availableKobo = json['available_kobo'] as int?,
      todayRp = (json['today_rp'] as int?) ?? 0,
      dailyRpCap = (json['daily_rp_cap'] as int?) ?? 0,
      nextPayoutAt = _date(json['next_payout_at']),
      openWithdrawals = ((json['open_withdrawals'] as List?) ?? const [])
          .cast<Json>()
          .map(Withdrawal.fromJson)
          .toList(),
      methods = {
        for (final entry in ((json['payout_methods'] as Json?) ?? const {}).entries)
          entry.key: PayoutMethod.fromJson(entry.value as Json),
      },
      rate = json['rate'] as Json?,
      underReview = (json['review'] as Json?)?['under_review'] == true,
      onHoldRp = ((json['review'] as Json?)?['on_hold_rp'] as int?) ?? 0,
      prizePools = ((json['prize_pools'] as List?) ?? const [])
          .cast<Json>()
          .map(PrizePoolLine.fromJson)
          .toList();

  final int available;
  final int pending;
  final DateTime? nextReleaseAt;
  final bool frozen;
  final int? availableKobo;
  final int todayRp;
  final int dailyRpCap;
  final DateTime? nextPayoutAt;
  final List<Withdrawal> openWithdrawals;
  final Map<String, PayoutMethod> methods;

  /// Null while the country's RP rate is still to be decided.
  final Json? rate;

  /// Only that the account is being checked and how much RP waits, never why (M6).
  final bool underReview;
  final int onHoldRp;
  final List<PrizePoolLine> prizePools;

  bool get payoutsOpen => rate != null && !frozen;
}

class ActivityItem {
  ActivityItem.fromJson(Json json)
    : amount = json['amount'] as int,
      reason = json['reason'] as String,
      refType = json['ref_type'] as String?,
      createdAt = DateTime.parse(json['created_at'] as String),
      availableAt = DateTime.parse(json['available_at'] as String),
      withdrawalStatus = json['withdrawal_status'] as String?,
      withdrawalMethod = json['withdrawal_method'] as String?;

  final int amount;
  final String reason;
  final String? refType;
  final DateTime createdAt;
  final DateTime availableAt;
  final String? withdrawalStatus;
  final String? withdrawalMethod;

  bool pendingAt(DateTime now) => amount > 0 && availableAt.isAfter(now);
}

class Destination {
  Destination.fromJson(Json json)
    : id = json['id'] as String,
      method = json['method'] as String,
      bankName = json['bank_name'] as String?,
      last4 = json['account_last4'] as String?,
      resolvedName = json['resolved_name'] as String?;

  final String id;
  final String method;
  final String? bankName;
  final String? last4;
  final String? resolvedName;
}

class Bank {
  const Bank(this.code, this.name, {this.pinned});
  final String code;
  final String name;

  /// 1 to 9 for the most-used banks, in the order shown first; null for the rest.
  final int? pinned;
}

/// The banks players can choose, and whether logos may be shown (flag
/// `bank_logos`, off until the lawyer approves).
class BankList {
  const BankList(this.banks, {this.logos = false});
  final List<Bank> banks;
  final bool logos;
}

DateTime? _date(Object? value) => value == null ? null : DateTime.parse(value as String);

/// Talks to the wallet and payout endpoints. The server decides everything;
/// this only carries requests (rule 2).
/// Verify identity (screen 18): the check status and whether checks exist yet.
class IdentityStatus {
  IdentityStatus.fromJson(Json json)
    : status = json['status'] as String,
      requiredAboveKobo = json['required_above_kobo'] as int?,
      available = json['available'] as bool;

  /// none, pending, passed or failed.
  final String status;

  /// Withdrawals at or above this need a passed check; null means never.
  final int? requiredAboveKobo;

  /// False until a checking service is set up (decision S2).
  final bool available;
}

class WalletStore {
  WalletStore(this._auth, [this._prefs]);

  final AuthController _auth;

  /// Keeps the last balance so the wallet can show it offline (never acted on:
  /// Withdraw stays disabled until the server answers again).
  final SharedPreferences? _prefs;
  static const _cacheKey = 'wallet_cache';

  Future<WalletData> wallet() async {
    final body = (await _auth.authorizedGet('/v1/wallet'))!;
    await _prefs?.setString(_cacheKey, jsonEncode({'saved_ms': DateTime.now().millisecondsSinceEpoch, 'body': body}));
    return WalletData.fromJson(body);
  }

  /// The last balance kept on the phone, with when it was saved.
  (WalletData, DateTime)? cachedWallet() {
    final text = _prefs?.getString(_cacheKey);
    if (text == null) return null;
    final saved = jsonDecode(text) as Json;
    return (
      WalletData.fromJson(saved['body'] as Json),
      DateTime.fromMillisecondsSinceEpoch(saved['saved_ms'] as int),
    );
  }

  /// Forgets the kept balance (sign-out and account deletion).
  Future<void> clear() async => _prefs?.remove(_cacheKey);

  Future<List<ActivityItem>> activity() async {
    final body = await _auth.authorizedGet('/v1/wallet/activity');
    return (body!['items'] as List).cast<Json>().map(ActivityItem.fromJson).toList();
  }

  Future<(List<Destination>, bool)> destinations() async {
    final body = (await _auth.authorizedGet('/v1/payout-destinations'))!;
    final list = (body['destinations'] as List).cast<Json>().map(Destination.fromJson).toList();
    return (list, body['has_legal_name'] as bool);
  }

  Future<BankList> banks() async {
    final body = (await _auth.authorizedGet('/v1/banks'))!;
    return BankList(
      (body['banks'] as List)
          .cast<Json>()
          .map((b) => Bank(b['code'] as String, b['name'] as String, pinned: b['pinned'] as int?))
          .toList(),
      logos: body['logos'] == true,
    );
  }

  /// Airtime goes only to the verified sign-up phone, so no number is sent.
  Future<String> airtimeDestination() async =>
      (await _auth.authorizedPost('/v1/payout-destinations', {'method': 'airtime'}))!['id'] as String;

  Future<Destination> addBank({required String bankCode, required String accountNumber, String? legalName}) async {
    final body = await _auth.authorizedPost('/v1/payout-destinations', {
      'method': 'bank',
      'bank_code': bankCode,
      'account_number': accountNumber,
      'legal_name': ?legalName,
    });
    return Destination.fromJson({'method': 'bank', ...body!});
  }

  Future<Withdrawal> withdraw({required String key, required String destinationId, required int amountRp}) async {
    final body = await _auth.authorizedPost('/v1/withdrawals', {
      'idempotency_key': key,
      'destination_id': destinationId,
      'amount_rp': amountRp,
    });
    return Withdrawal.fromJson(body!);
  }

  Future<IdentityStatus> identity() async => IdentityStatus.fromJson((await _auth.authorizedGet('/v1/identity'))!);

  /// Sends the BVN or NIN for one check. The number is never kept on the phone.
  Future<IdentityStatus> checkIdentity({required String idType, required String idNumber}) async =>
      IdentityStatus.fromJson((await _auth.authorizedPost('/v1/identity/check', {'id_type': idType, 'id_number': idNumber}))!);

  Future<Withdrawal> withdrawal(String id) async =>
      Withdrawal.fromJson((await _auth.authorizedGet('/v1/withdrawals/$id'))!);
}

/// Server error codes the money screens explain in words.
bool isOffline(Object error) => error is ApiException && error.status == 0;
