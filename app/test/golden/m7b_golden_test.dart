import 'dart:convert';

import 'package:app/features/help/help_screen.dart';
import 'package:app/features/help/privacy_screen.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:app/features/home/home_tab.dart';
import 'package:app/features/wallet/verify_identity_screen.dart';
import 'package:app/features/wallet/wallet_tab.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import '../m5_test.dart' show loaded, moneyServer, walletJson;
import '../m7b_test.dart' show idStatus, identityServer, m7bServices;
import '../support/test_app.dart';
import 'm7a_golden_test.dart' show expectGolden, loadFont, pumpScreen;

void main() {
  setUpAll(() async {
    await loadFont('Fredoka');
    await loadFont('Inter');
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final (suffix, scale) in const [('', 1.0), ('_large', 1.25)]) {
    testWidgets('Help and FAQ$suffix', (tester) async {
      final services = await m7bServices(tester);
      await pumpScreen(
        tester,
        HelpScreen(services: services, openFirst: true),
        scale,
        height: scale == 1 ? 1500 : 1800,
      );
      await expectGolden('m7b_help$suffix');
    });

    testWidgets('Help and FAQ, under 18$suffix', (tester) async {
      final services = await m7bServices(tester, adult: false);
      await pumpScreen(
        tester,
        HelpScreen(services: services, openFirst: true),
        scale,
        height: scale == 1 ? 1100 : 1300,
      );
      await expectGolden('m7b_help_under18$suffix');
    });

    testWidgets('Privacy and data$suffix', (tester) async {
      final services = await m7bServices(tester);
      await pumpScreen(tester, PrivacyScreen(services: services), scale, height: scale == 1 ? 1900 : 2300);
      await expectGolden('m7b_privacy$suffix');
    });

    testWidgets('Wallet offline, saved balance$suffix', (tester) async {
      var offline = false;
      final online = moneyServer();
      final services = await loaded(
        tester,
        FakeServer((path, body) => offline ? throw http.ClientException('offline') : online(path, body)),
      );
      await tester.runAsync(services.wallet.wallet);
      // A fixed saved time and clock, so the image is the same on every run.
      final prefs = await SharedPreferences.getInstance();
      final saved = jsonDecode(prefs.getString('wallet_cache')!) as Map<String, dynamic>;
      final savedAt = DateTime(2026, 11, 10, 9, 30);
      await prefs.setString('wallet_cache', jsonEncode({...saved, 'saved_ms': savedAt.millisecondsSinceEpoch}));
      offline = true;
      await pumpScreen(
        tester,
        Scaffold(body: WalletTab(services: services, now: () => DateTime(2026, 11, 10, 12))),
        scale,
        height: scale == 1 ? 1300 : 1500,
      );
      await settle(tester);
      await expectGolden('m7b_wallet_offline$suffix');
    });

    testWidgets('Wallet empty, limit reached$suffix', (tester) async {
      final empty = {
        ...walletJson(),
        'available': 0,
        'pending': 0,
        'available_kobo': 0,
        'today_rp': 300,
        'daily_rp_cap': 300,
      };
      final services = await loaded(tester, FakeServer(moneyServer(wallet: empty)));
      await pumpScreen(
        tester,
        Scaffold(body: WalletTab(services: services)),
        scale,
        height: scale == 1 ? 1300 : 1500,
      );
      await settle(tester);
      await expectGolden('m7b_wallet_empty$suffix');
    });

    testWidgets('Home offline$suffix', (tester) async {
      var offline = false;
      final online = moneyServer();
      final services = await loaded(
        tester,
        FakeServer((path, body) => offline ? throw http.ClientException('offline') : online(path, body)),
      );
      offline = true;
      await tester.runAsync(services.home.load);
      await pumpScreen(
        tester,
        Scaffold(
          body: HomeTab(services: services, onOpenWallet: () {}),
        ),
        scale,
        height: scale == 1 ? 1100 : 1300,
      );
      await settle(tester);
      await expectGolden('m7b_home_offline$suffix');
    });

    for (final (name, status) in [
      ('not_available', idStatus()),
      ('failed', idStatus(status: 'failed', available: true)),
      ('passed', idStatus(status: 'passed', available: true)),
    ]) {
      testWidgets('Verify identity, $name$suffix', (tester) async {
        final services = await loaded(tester, FakeServer(identityServer(status: status)));
        await pumpScreen(tester, VerifyIdentityScreen(services: services), scale, height: scale == 1 ? 1100 : 1300);
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
        await tester.pump();
        await expectGolden('m7b_identity_$name$suffix');
      });
    }
  }
}

Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 3; i += 1) {
    await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
    await tester.pump();
  }
}
