import 'dart:async';
import 'dart:convert';
import 'dart:io' show SocketException;

import 'package:http/http.dart' as http;

/// `flutter build apk --dart-define=API_BASE_URL=https://...` sets this.
const apiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'http://localhost:3000',
);

const _requestTimeout = Duration(seconds: 15);

class ApiException implements Exception {
  const ApiException(this.code, this.status);

  /// Status 0 means the request never reached the server.
  static const network = ApiException('network', 0);

  final String code;
  final int status;

  @override
  String toString() => 'ApiException($code, $status)';
}

class ApiResponse {
  const ApiResponse(this.status, this.body, this.etag);

  final int status;
  final Map<String, dynamic>? body;
  final String? etag;
}

class ApiClient {
  ApiClient(this._http, {this.baseUrl = apiBaseUrl});

  final http.Client _http;
  final String baseUrl;

  Future<ApiResponse> get(String path, {Map<String, String>? headers}) {
    return _send(() => _http.get(_url(path), headers: headers));
  }

  Future<Map<String, dynamic>?> post(
    String path,
    Map<String, dynamic> body, {
    String? token,
  }) async {
    final headers = {
      'content-type': 'application/json',
      if (token != null) 'authorization': 'Bearer $token',
    };
    final response = await _send(
      () => _http.post(_url(path), headers: headers, body: jsonEncode(body)),
    );
    return response.body;
  }

  Future<Map<String, dynamic>?> put(
    String path,
    Map<String, dynamic> body, {
    String? token,
  }) async {
    final headers = {
      'content-type': 'application/json',
      if (token != null) 'authorization': 'Bearer $token',
    };
    final response = await _send(
      () => _http.put(_url(path), headers: headers, body: jsonEncode(body)),
    );
    return response.body;
  }

  Future<Map<String, dynamic>?> delete(
    String path,
    Map<String, dynamic> body, {
    String? token,
  }) async {
    final headers = {
      'content-type': 'application/json',
      if (token != null) 'authorization': 'Bearer $token',
    };
    final response = await _send(
      () => _http.delete(_url(path), headers: headers, body: jsonEncode(body)),
    );
    return response.body;
  }

  Uri _url(String path) => Uri.parse('$baseUrl$path');

  Future<ApiResponse> _send(Future<http.Response> Function() request) async {
    final http.Response response;
    try {
      response = await request().timeout(_requestTimeout);
    } on SocketException {
      throw ApiException.network;
    } on TimeoutException {
      throw ApiException.network;
    } on http.ClientException {
      throw ApiException.network;
    }
    final body = _decode(response.body);
    if (response.statusCode >= 400) {
      final code = body?['error'];
      throw ApiException(
        code is String ? code : 'server_error',
        response.statusCode,
      );
    }
    return ApiResponse(response.statusCode, body, response.headers['etag']);
  }

  Map<String, dynamic>? _decode(String text) {
    if (text.isEmpty) return null;
    try {
      final decoded = jsonDecode(text);
      return decoded is Map<String, dynamic> ? decoded : null;
    } on FormatException {
      return null;
    }
  }
}
