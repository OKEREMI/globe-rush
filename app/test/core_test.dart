import 'package:app/core/config/config_repository.dart';
import 'package:app/core/network/api_client.dart';
import 'package:app/core/platform/app_platform.dart';
import 'package:app/features/auth/auth_controller.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/test_app.dart';

final server0Token = ValueNotifier<int>(1);

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('tests run on a desktop host, so isPhone is false', () {
    expect(isPhone, isFalse);
  });

  group('internationalPhone', () {
    test('accepts local forms', () {
      expect(internationalPhone('801 234 5678'), '+2348012345678');
      expect(internationalPhone('08012345678'), '+2348012345678');
    });

    test('rejects the wrong length', () {
      expect(internationalPhone('12345'), isNull);
    });
  });

  group('ApiClient', () {
    ApiClient clientFor(http.Response response) {
      return ApiClient(
        MockClient((_) async => response),
        baseUrl: 'http://test',
      );
    }

    test('surfaces the server error code', () {
      expect(
        clientFor(errorResponse('otp_wrong', 400)).post('/x', {}),
        throwsA(
          isA<ApiException>()
              .having((e) => e.code, 'code', 'otp_wrong')
              .having((e) => e.status, 'status', 400),
        ),
      );
    });

    test('copes with a non-JSON error page', () {
      expect(
        clientFor(http.Response('<html>Bad gateway</html>', 502)).post('/x', {}),
        throwsA(isA<ApiException>().having((e) => e.code, 'code', 'server_error')),
      );
    });

    test('reports a connection failure as network', () {
      final api = ApiClient(
        MockClient((_) async => throw http.ClientException('down')),
        baseUrl: 'http://test',
      );
      expect(
        api.post('/x', {}),
        throwsA(isA<ApiException>().having((e) => e.status, 'status', 0)),
      );
    });
  });

  group('ConfigRepository', () {
    Future<ConfigRepository> repository(FakeServer server) async {
      final prefs = await SharedPreferences.getInstance();
      return ConfigRepository(
        ApiClient(server.client, baseUrl: 'http://test'),
        prefs,
      );
    }

    http.Response freshConfig(String path, Map<String, dynamic> body) {
      return jsonResponse(configBody, headers: {'etag': '"NG-1"'});
    }

    test('loads and exposes config', () async {
      final config = await (await repository(FakeServer(freshConfig))).load();
      expect(config.version, 1);
      expect(config.values['daily_rp_cap'], 300);
    });

    test('sends the cached version and keeps it on 304', () async {
      final repo = await repository(FakeServer(freshConfig));
      await repo.load();

      String? sent;
      final server = FakeServer((path, body) {
        sent = body['if-none-match'] as String?;
        return http.Response('', 304);
      });
      final config = await (await repository(server)).load();
      expect(sent, '"NG-1"');
      expect(config.version, 1);
    });

    test('picks up a new version with no app update', () async {
      await (await repository(FakeServer(freshConfig))).load();
      final updated = FakeServer((_, _) {
        return jsonResponse({
          'version': 2,
          'config': {'daily_rp_cap': 250},
        });
      });
      final config = await (await repository(updated)).load();
      expect(config.values['daily_rp_cap'], 250);
    });

    test('falls back to the cached copy when offline', () async {
      await (await repository(FakeServer(freshConfig))).load();
      final offline = FakeServer((_, _) => throw http.ClientException('down'));
      expect((await (await repository(offline)).load()).version, 1);
    });

    test('fails when offline with nothing cached', () async {
      final offline = FakeServer((_, _) => throw http.ClientException('down'));
      expect((await repository(offline)).load(), throwsA(isA<ApiException>()));
    });
  });

  group('AuthController', () {
    test('keeps the same device id between sign-ins', () async {
      final server = FakeServer((path, body) => jsonResponse(session()));
      final (services, _) = await buildServices(server);
      await services.auth.verifyCode('+2348012345678', '123456');
      final first = server.bodies['/v1/auth/otp/verify']!['device_id'];
      await services.auth.verifyCode('+2348012345678', '123456');
      expect(server.bodies['/v1/auth/otp/verify']!['device_id'], first);
    });

    test('a failed consent does not fail sign-in, and the age step retries', () async {
      var consentCalls = 0;
      final server = FakeServer((path, body) {
        if (path == '/v1/consents') {
          consentCalls += 1;
          return consentCalls == 1
              ? errorResponse('server_error', 500)
              : http.Response('', 204);
        }
        return jsonResponse(
          path == '/v1/profile/age' ? session(ageSet: true)['user'] : session(),
        );
      });
      final (services, _) = await buildServices(server);
      await services.auth.verifyCode('+2348012345678', '123456');
      expect(services.auth.user, isNotNull);
      await services.auth.submitAge(year: 1990, month: 5);
      expect(consentCalls, 2);
    });

    test('two calls that both find the token expired refresh only once', () async {
      var refreshes = 0;
      final server = FakeServer((path, body) {
        if (path == '/v1/auth/refresh') {
          refreshes += 1;
          return jsonResponse({...session(), 'access_token': 'fresh'});
        }
        if (path == '/v1/auth/otp/verify') return jsonResponse(session());
        if (path == '/v1/consents') return http.Response('', 204);
        return server0Token.value == 0
            ? errorResponse('unauthorized', 401)
            : jsonResponse({});
      });
      final (services, _) = await buildServices(server);
      await services.auth.verifyCode('+2348012345678', '123456');
      server0Token.value = 0;
      final first = services.auth.authorizedPost('/x', {});
      final second = services.auth.authorizedPost('/y', {});
      await expectLater(first, throwsA(isA<ApiException>()));
      await expectLater(second, throwsA(isA<ApiException>()));
      expect(refreshes, 1);
    });

    test('refreshes an expired access token once, then retries', () async {
      var ageCalls = 0;
      final server = FakeServer((path, body) {
        if (path == '/v1/profile/age') {
          ageCalls += 1;
          return ageCalls == 1
              ? errorResponse('unauthorized', 401)
              : jsonResponse(session(ageSet: true)['user']);
        }
        if (path == '/v1/consents') return http.Response('', 204);
        return jsonResponse(session());
      });
      final (services, _) = await buildServices(server);
      await services.auth.verifyCode('+2348012345678', '123456');
      await services.auth.submitAge(year: 1990, month: 5);
      expect(ageCalls, 2);
      expect(server.requests, contains('/v1/auth/refresh'));
    });

    group('restoreSession', () {
      const refreshTokenKey = 'refresh_token';

      test('is signed out with no saved token', () async {
        final (services, _) = await buildServices(
          FakeServer((_, _) => jsonResponse({})),
        );
        expect(await services.auth.restoreSession(), StartupState.signedOut);
      });

      Future<StartupState> restoreWith(Handler handler) async {
        final (services, store) = await buildServices(FakeServer(handler));
        await store.write(refreshTokenKey, 'saved');
        return services.auth.restoreSession();
      }

      test('asks for age if it was never set', () async {
        expect(
          await restoreWith((_, _) => jsonResponse(session())),
          StartupState.needsAge,
        );
      });

      test('goes home when age is set', () async {
        expect(
          await restoreWith((_, _) => jsonResponse(session(ageSet: true))),
          StartupState.signedIn,
        );
      });

      test('stays signed in when offline', () async {
        expect(
          await restoreWith((_, _) => throw http.ClientException('down')),
          StartupState.signedIn,
        );
      });

      test('signs out and forgets the token when it is rejected', () async {
        final (services, store) = await buildServices(
          FakeServer((_, _) => errorResponse('invalid_refresh_token', 401)),
        );
        await store.write(refreshTokenKey, 'saved');
        expect(await services.auth.restoreSession(), StartupState.signedOut);
        expect(await store.read(refreshTokenKey), isNull);
      });

      test('reports a banned account', () async {
        expect(
          await restoreWith((_, _) => errorResponse('banned', 403)),
          StartupState.banned,
        );
      });
    });
  });
}
