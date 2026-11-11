import 'package:app/features/help/help_screen.dart';
import 'package:app/features/help/privacy_screen.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../m7b_test.dart' show m7bServices;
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
  }
}
