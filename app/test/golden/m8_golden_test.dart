import 'package:app/features/auth/age_screen.dart';
import 'package:app/features/auth/splash_screen.dart';

import '../support/test_app.dart';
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

    testWidgets('Update required$suffix', (tester) async {
      final server = FakeServer(
        (path, body) => path == '/v1/config'
            ? jsonResponse({'version': 9, 'config': {'min_generator_version': 999}})
            : errorResponse('not_found', 404),
      );
      final services = (await tester.runAsync(() => buildServices(server)))!.$1;
      await pumpScreen(tester, SplashScreen(services: services), scale);
      for (var i = 0; i < 3; i += 1) {
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
        await tester.pump();
      }
      await expectGolden('m8_update_required$suffix');
    });

    testWidgets('Adults only$suffix', (tester) async {
      final services = await m7bServices(tester);
      await pumpScreen(tester, AdultsOnlyScreen(services: services), scale);
      await expectGolden('m8_adults_only$suffix');
    });
  }
}
