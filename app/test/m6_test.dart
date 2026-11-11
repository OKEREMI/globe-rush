import 'package:app/core/network/api_client.dart';
import 'package:app/core/platform/integrity.dart';
import 'package:app/core/platform/token_store.dart';
import 'package:app/features/auth/auth_controller.dart';
import 'package:app/features/wallet/money_widgets.dart';
import 'package:app/features/wallet/wallet_tab.dart';
import 'package:app/l10n/generated/app_localizations_en.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'm5_test.dart' show loaded, moneyServer, walletJson;
import 'm7a_test.dart' show pumpApp;
import 'support/test_app.dart';

class FakeIntegrity implements IntegrityChecker {
  @override
  Future<String?> token() async => 'integrity-token-1';
}

void main() {
  final l10n = AppLocalizationsEn();
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('rate limits (M6 step 4)', () {
    test('a refused request asks the player to wait, calmly', () {
      expect(moneyError(l10n, const ApiException('rate_limited', 429)), 'Please wait a moment, then try again.');
    });
  });

  group('review note (M6 step 5)', () {
    Future<void> wallet(WidgetTester tester, Map<String, dynamic> review) async {
      final services = await loaded(tester, FakeServer(moneyServer(wallet: {...walletJson(), 'review': review})));
      await pumpApp(tester, Scaffold(body: WalletTab(services: services)), height: 2200);
    }

    testWidgets('points on hold: a calm note with the amount, never the reasons', (tester) async {
      await wallet(tester, {'under_review': true, 'on_hold_rp': 120});
      final note = find.byKey(const Key('review-note'));
      expect(note, findsOneWidget);
      expect(find.text('120 RP are on hold while we check your account. This usually takes a day or two.'), findsOneWidget);
    });

    testWidgets('being checked without points on hold', (tester) async {
      await wallet(tester, {'under_review': true, 'on_hold_rp': 0});
      expect(find.text("We're checking your account. Withdrawals and prizes may take a little longer than usual."), findsOneWidget);
    });

    testWidgets('nothing to review: no note', (tester) async {
      await wallet(tester, {'under_review': false, 'on_hold_rp': 0});
      expect(find.byKey(const Key('review-note')), findsNothing);
    });

    test('the wording never says "cheat", "fraud" or "ban"', () {
      for (final text in [l10n.walletOnHold('120'), l10n.walletUnderReview, l10n.waitAMoment]) {
        expect(text.toLowerCase(), isNot(matches(RegExp('cheat|fraud|ban|suspicious|risk'))));
      }
    });
  });

  group('device integrity (M6)', () {
    Future<Map<String, dynamic>> verifyBody(IntegrityChecker? integrity) async {
      final server = FakeServer((path, body) => jsonResponse(session()));
      final api = ApiClient(server.client, baseUrl: 'http://test');
      final auth = integrity == null ? AuthController(api, InMemoryTokenStore()) : AuthController(api, InMemoryTokenStore(), integrity: integrity);
      await auth.verifyCode('+2348012345678', '123456');
      return server.bodies['/v1/auth/otp/verify']!;
    }

    test('with no Google library yet, sign-in sends no integrity token', () async {
      expect((await verifyBody(null)).containsKey('integrity_token'), isFalse);
    });

    test('once a checker gives a token, sign-in sends it for the server to verify', () async {
      expect((await verifyBody(FakeIntegrity()))['integrity_token'], 'integrity-token-1');
    });
  });
}
