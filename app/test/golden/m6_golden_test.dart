import 'package:app/core/app_services.dart';
import 'package:app/features/wallet/wallet_tab.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../support/test_app.dart';
import 'm5_golden_test.dart' show activity, wallet;
import 'm7a_golden_test.dart' show expectGolden, home, loadFont, pumpScreen;

Future<AppServices> servicesFor(WidgetTester tester, Map<String, dynamic> review) async {
  final server = FakeServer((path, body) {
    return switch (path) {
      '/v1/home' => jsonResponse({...home(), 'joined_at': '2026-09-01T00:00:00Z'}),
      '/v1/wallet' => jsonResponse({...wallet(), 'review': review}),
      '/v1/wallet/activity' => jsonResponse({'items': activity}),
      '/v1/referrals' => jsonResponse({'enabled': false, 'code': null, 'link': null, 'reward_kobo': 100000, 'play_days_needed': 3, 'monthly_cap': 10, 'this_month': 0, 'friends': <Object>[]}),
      _ => errorResponse('not_found', 404),
    };
  });
  final services = (await tester.runAsync(() => buildServices(server)))!.$1;
  await tester.runAsync(services.home.load);
  return services;
}

void main() {
  setUpAll(() async {
    await loadFont('Fredoka');
    await loadFont('Inter');
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final (suffix, scale) in const [('', 1.0), ('_large', 1.25)]) {
    testWidgets('Wallet with points on hold$suffix', (tester) async {
      final services = await servicesFor(tester, {'under_review': true, 'on_hold_rp': 120});
      await pumpScreen(tester, Scaffold(body: WalletTab(services: services)), scale, height: scale == 1 ? 1650 : 1950);
      for (var i = 0; i < 3; i += 1) {
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
        await tester.pump();
      }
      await expectGolden('m6_wallet_on_hold$suffix');
      await tester.pumpWidget(const SizedBox());
    });
  }
}
