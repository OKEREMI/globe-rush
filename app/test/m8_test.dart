import 'package:app/core/platform/link_opener.dart';
import 'package:app/features/auth/splash_screen.dart';
import 'package:app/l10n/generated/app_localizations_en.dart';
import 'package:app/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/test_app.dart';

/// Remembers the links the app asked to open.
class RecordingLinks implements LinkOpener {
  RecordingLinks({this.result = true});

  final bool result;
  final opened = <String>[];

  @override
  Future<bool> open(String url) async {
    opened.add(url);
    return result;
  }
}

void main() {
  final l10n = AppLocalizationsEn();
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('Forced update (M8 step 2)', () {
    Future<void> start(WidgetTester tester, RecordingLinks links, {String? storeUrl}) async {
      final server = FakeServer((path, body) {
        if (path == '/v1/config') {
          return jsonResponse({
            'version': 9,
            'config': {'min_generator_version': 999, 'store_url': ?storeUrl},
          });
        }
        return errorResponse('not_found', 404);
      });
      final (services, _) = await buildServices(server, links: links);
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(GlobeRushApp(services: services));
      await tester.pumpAndSettle();
    }

    testWidgets('an app that is too old says so and opens the Play Store listing', (tester) async {
      final links = RecordingLinks();
      await start(tester, links);
      expect(find.text(l10n.updateRequired), findsOneWidget);
      await tester.tap(find.byKey(const Key('update-app')));
      await tester.pumpAndSettle();
      expect(links.opened, [fallbackStoreUrl]);
      expect(fallbackStoreUrl, contains('id=com.globerush.app'));
    });

    testWidgets('config can point to another https listing; a failure says what to do', (tester) async {
      final links = RecordingLinks(result: false);
      await start(tester, links, storeUrl: 'https://play.google.com/store/apps/details?id=com.globerush.app&hl=en');
      await tester.tap(find.byKey(const Key('update-app')));
      await tester.pumpAndSettle();
      expect(links.opened.single, endsWith('&hl=en'));
      expect(find.text(l10n.storeNotOpened), findsOneWidget);
    });
  });
}
