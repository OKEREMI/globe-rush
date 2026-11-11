import '../../core/platform/integrity.dart';
import 'dart:math';

import '../../core/network/api_client.dart';
import '../../core/platform/token_store.dart';

/// Placeholder until the lawyer's final text exists (required before Gate 2).
const consentVersion = 'TBD_TERMS_V0';

const _refreshTokenKey = 'refresh_token';
const _deviceIdKey = 'device_id';

class UserSummary {
  const UserSummary({required this.ageSet, required this.isAdult});

  factory UserSummary.fromJson(Map<String, dynamic> json) {
    return UserSummary(
      ageSet: json['age_set'] as bool,
      isAdult: json['is_adult'] as bool,
    );
  }

  final bool ageSet;
  final bool isAdult;
}

enum StartupState { signedOut, needsAge, signedIn, banned }

/// Returns the +234 form the server expects, or null if it can't be a number.
String? internationalPhone(String input) {
  final digits = input.replaceAll(RegExp(r'\D'), '').replaceFirst(RegExp('^0'), '');
  return digits.length == 10 ? '+234$digits' : null;
}

class AuthController {
  AuthController(this._api, this._store, {this.integrity = const NoIntegrity()});

  final ApiClient _api;
  final TokenStore _store;
  /// Play Integrity (M6): no token until Google's library is added.
  final IntegrityChecker integrity;

  String? _accessToken;
  bool _consentsPending = false;
  Future<void>? _refreshing;
  UserSummary? user;

  /// Decides the first screen. Being offline keeps a signed-in player signed in.
  Future<StartupState> restoreSession() async {
    final token = await _store.read(_refreshTokenKey);
    if (token == null) return StartupState.signedOut;
    try {
      await _refresh(token);
    } on ApiException catch (error) {
      if (error.status == 0) return StartupState.signedIn;
      await _store.delete(_refreshTokenKey);
      return error.code == 'banned'
          ? StartupState.banned
          : StartupState.signedOut;
    }
    return user!.ageSet ? StartupState.signedIn : StartupState.needsAge;
  }

  Future<void> requestCode(String phone) async {
    await _api.post('/v1/auth/otp/request', {'phone': phone});
  }

  /// Signs in, and records the consent given on the Welcome screen.
  Future<void> verifyCode(String phone, String code) async {
    final integrityToken = await integrity.token();
    final body = await _api.post('/v1/auth/otp/verify', {
      'phone': phone,
      'code': code,
      'device_id': await _deviceId(),
      'integrity_token': ?integrityToken,
    });
    await _acceptTokens(body!);
    _consentsPending = true;
    await _trySendConsents();
  }

  Future<void> submitAge({required int year, required int month}) async {
    await _trySendConsents();
    final body = await _withFreshToken(
      (token) => _api.post('/v1/profile/age', {
        'birth_year': year,
        'birth_month': month,
      }, token: token),
    );
    user = UserSummary.fromJson(body!);
  }

  Future<Map<String, dynamic>?> authorizedPost(
    String path,
    Map<String, dynamic> body,
  ) {
    return _withFreshToken((token) => _api.post(path, body, token: token));
  }

  Future<Map<String, dynamic>?> authorizedPut(
    String path,
    Map<String, dynamic> body,
  ) {
    return _withFreshToken((token) => _api.put(path, body, token: token));
  }

  Future<Map<String, dynamic>?> authorizedDelete(
    String path,
    Map<String, dynamic> body,
  ) {
    return _withFreshToken((token) => _api.delete(path, body, token: token));
  }

  /// After account deletion: the server has already ended every session.
  Future<void> forget() async {
    await _store.delete(_refreshTokenKey);
    _accessToken = null;
    user = null;
  }

  /// Ends the session on the server if it can be reached, and forgets it here.
  Future<void> signOut() async {
    final token = await _store.read(_refreshTokenKey);
    if (token != null) {
      try {
        await _api.post('/v1/auth/logout', {'refresh_token': token});
      } on ApiException {
        // Offline: the phone still forgets the session below.
      }
    }
    await _store.delete(_refreshTokenKey);
    _accessToken = null;
    user = null;
  }

  Future<Map<String, dynamic>?> authorizedGet(String path) {
    return _withFreshToken((token) async {
      final response = await _api.get(path, headers: {'authorization': 'Bearer $token'});
      return response.body;
    });
  }

  Future<void> _refresh(String token) async {
    final body = await _api.post('/v1/auth/refresh', {'refresh_token': token});
    await _acceptTokens(body!);
  }

  Future<void> _acceptTokens(Map<String, dynamic> body) async {
    _accessToken = body['access_token'] as String;
    await _store.write(_refreshTokenKey, body['refresh_token'] as String);
    user = UserSummary.fromJson(body['user'] as Map<String, dynamic>);
  }

  /// The code is single-use, so a consent failure must not fail the sign-in.
  Future<void> _trySendConsents() async {
    if (!_consentsPending) return;
    try {
      await _withFreshToken(
        (token) => _api.post('/v1/consents', {
          'consents': [
            {'document': 'terms', 'version': consentVersion},
            {'document': 'privacy', 'version': consentVersion},
          ],
        }, token: token),
      );
      _consentsPending = false;
    } on ApiException {
      // Stays pending; the age step tries again.
    }
  }

  Future<T> _withFreshToken<T>(Future<T> Function(String token) call) async {
    try {
      return await call(_accessToken ?? '');
    } on ApiException catch (error) {
      final refreshToken = await _store.read(_refreshTokenKey);
      if (error.status != 401 || refreshToken == null) rethrow;
      await (_refreshing ??= _refresh(refreshToken).whenComplete(() => _refreshing = null));
      return call(_accessToken!);
    }
  }

  Future<String> _deviceId() async {
    final existing = await _store.read(_deviceIdKey);
    if (existing != null) return existing;
    final random = Random.secure();
    final id = List.generate(
      32,
      (_) => random.nextInt(16).toRadixString(16),
    ).join();
    await _store.write(_deviceIdKey, id);
    return id;
  }
}
