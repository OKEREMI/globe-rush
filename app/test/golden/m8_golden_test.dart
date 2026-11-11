import 'package:app/features/auth/age_screen.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../m7b_test.dart' show m7bServices, publicConfig;
import 'm7a_golden_test.dart' show expectGolden, loadFont, pumpScreen;

void main() {
  setUpAll(() async {
    await loadFont('Fredoka');
    await loadFont('Inter');
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final (suffix, scale) in const [('', 1.0), ('_large', 1.25)]) {
    testWidgets('Age, adults only$suffix', (tester) async {
      final services = await m7bServices(tester, config: {...publicConfig(), 'min_age': 18});
      await pumpScreen(tester, AgeScreen(services: services), scale, height: scale == 1 ? 844 : 1000);
      await expectGolden('m8_age_adults_only$suffix');
    });

    testWidgets('Adults only$suffix', (tester) async {
      final services = await m7bServices(tester);
      await pumpScreen(tester, AdultsOnlyScreen(services: services), scale);
      await expectGolden('m8_adults_only$suffix');
    });
  }
}
