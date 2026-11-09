import 'dart:io';

import 'package:app/core/app_services.dart';
import 'package:app/core/theme/app_theme.dart';
import 'package:app/features/auth/age_screen.dart';
import 'package:app/features/auth/code_screen.dart';
import 'package:app/features/auth/splash_screen.dart';
import 'package:app/features/auth/welcome_screen.dart';
import 'package:app/features/home/home_screen.dart';
import 'package:app/l10n/generated/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../support/test_app.dart';

/// Renders screens at the mockups' size: 390x844 points, 2x pixels.
Future<void> loadFont(String family) async {
  final bytes = File('assets/fonts/$family.ttf').readAsBytesSync();
  final loader = FontLoader(family)
    ..addFont(Future.value(ByteData.sublistView(Uint8List.fromList(bytes))));
  await loader.load();
}

Future<AppServices> services() async {
  final server = FakeServer((path, body) => errorResponse('not_found', 404));
  return (await buildServices(server)).$1;
}

Future<void> expectScreen(
  WidgetTester tester,
  Widget screen,
  String name,
) async {
  debugDisableShadows = false;
  tester.view.physicalSize = const Size(780, 1688);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: buildAppTheme(),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: screen,
    ),
  );
  await tester.pump();
  await expectLater(
    find.byType(MaterialApp),
    matchesGoldenFile('goldens/$name.png'),
  );
  debugDisableShadows = true;
}

void main() {
  setUpAll(() async {
    await loadFont('Fredoka');
    await loadFont('Inter');
  });

  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('Onboarding', (tester) async {
    final app = await tester.runAsync(services);
    await expectScreen(tester, WelcomeScreen(services: app!), 'onboarding');
  });

  testWidgets('Age', (tester) async {
    final app = await tester.runAsync(services);
    await expectScreen(
      tester,
      AgeScreen(services: app!, initialMonth: 3, initialYear: 1998),
      'age',
    );
  });

  testWidgets('Enter code', (tester) async {
    final app = await tester.runAsync(services);
    await expectScreen(
      tester,
      CodeScreen(services: app!, phone: '+2348012345678'),
      'code',
    );
  });

  testWidgets('Splash', (tester) async {
    final app = await tester.runAsync(services);
    await expectScreen(tester, SplashScreen(services: app!), 'splash');
    await tester.pumpAndSettle();
  });

  testWidgets('Home', (tester) async {
    final app = await tester.runAsync(services);
    await expectScreen(tester, HomeScreen(services: app!), 'home');
    await tester.pumpAndSettle();
  });
}
