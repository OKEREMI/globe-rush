import 'package:app/core/app_services.dart';
import 'package:app/core/theme/app_theme.dart';
import 'package:app/features/home/home_screen.dart';
import 'package:app/features/rounds/engine/generators.dart' show Json;
import 'package:app/l10n/generated/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'support/test_app.dart';

const submitPath = '/v1/rounds/submit';

http.Response offline(String path, Map<String, dynamic> body) {
  throw http.ClientException('down');
}

http.Response online(String path, Map<String, dynamic> body) {
  if (path != submitPath) return errorResponse('not_found', 404);
  return jsonResponse({
    'results': [
      for (final round in (body['rounds'] as List).cast<Json>())
        {'seed': round['seed'], 'status': 'verified'},
    ],
  });
}

Future<void> saveRound(WidgetTester tester, AppServices services, String seed) async {
  await tester.runAsync(
    () => services.rounds.finishRound({
      'seed': seed,
      'device_ended_ms': seed.hashCode,
      'moves': <Object>[],
    }),
  );
}

Future<void> openHome(WidgetTester tester, AppServices services) async {
  await tester.pumpWidget(
    MaterialApp(
      theme: buildAppTheme(),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: HomeScreen(services: services),
    ),
  );
  await tester.pump();
  await tester.pump();
}

int uploads(FakeServer server) => server.requests.where((p) => p == submitPath).length;

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<(AppServices, FakeServer)> withSavedRounds(WidgetTester tester, int count) async {
    final server = FakeServer(offline);
    final services = (await tester.runAsync(() => buildServices(server)))!.$1;
    for (var i = 0; i < count; i += 1) {
      await saveRound(tester, services, 'seed-$i');
    }
    server.requests.clear();
    return (services, server);
  }

  testWidgets('syncs saved rounds when the app starts', (tester) async {
    final (services, server) = await withSavedRounds(tester, 1);
    server.handler = online;
    await openHome(tester, services);
    expect(uploads(server), 1);
    expect(services.sync.waiting, 0);
    await tester.pump(services.sync.syncedShown);
    services.sync.stop();
  });

  testWidgets('syncs when the app comes back to the foreground', (tester) async {
    final (services, server) = await withSavedRounds(tester, 1);
    await openHome(tester, services);
    expect(services.sync.waiting, 1);

    server.handler = online;
    server.requests.clear();
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    await tester.pump();
    expect(uploads(server), 0);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    await tester.pump();
    expect(uploads(server), 1);
    expect(services.sync.waiting, 0);
    await tester.pump(services.sync.syncedShown);
    services.sync.stop();
  });

  testWidgets('syncs when the connection returns, with the app left open', (tester) async {
    final (services, server) = await withSavedRounds(tester, 1);
    await openHome(tester, services);
    await tester.pump(services.sync.retry);
    await tester.pump();
    expect(services.sync.waiting, 1);

    server.handler = online;
    server.requests.clear();
    await tester.pump(services.sync.retry);
    await tester.pump();
    expect(uploads(server), 1);
    expect(services.sync.waiting, 0);
    await tester.pump(services.sync.syncedShown);
    services.sync.stop();
  });

  testWidgets('keeps a round saved while offline, and retrying uses no extra round', (tester) async {
    final (services, server) = await withSavedRounds(tester, 2);
    await openHome(tester, services);
    for (var i = 0; i < 3; i += 1) {
      await tester.pump(services.sync.retry);
      await tester.pump();
    }
    expect(services.sync.waiting, 2);
    services.sync.stop();
    expect(server.requests, isNotEmpty);
  });

  testWidgets('does not retry when nothing is waiting', (tester) async {
    final server = FakeServer(online);
    final services = (await tester.runAsync(() => buildServices(server)))!.$1;
    await openHome(tester, services);
    final afterStart = server.requests.length;
    await tester.pump(services.sync.retry * 3);
    expect(server.requests.length, afterStart);
    services.sync.stop();
  });

  group('indicator', () {
    testWidgets('says how many rounds are waiting', (tester) async {
      final (one, _) = await withSavedRounds(tester, 1);
      await openHome(tester, one);
      expect(find.text('1 round waiting to sync'), findsOneWidget);
      one.sync.stop();
    });

    testWidgets('uses the plural for several', (tester) async {
      final (services, _) = await withSavedRounds(tester, 3);
      await openHome(tester, services);
      expect(find.text('3 rounds waiting to sync'), findsOneWidget);
      services.sync.stop();
    });

    testWidgets('shows Synced briefly after an upload, then nothing', (tester) async {
      final (services, server) = await withSavedRounds(tester, 1);
      server.handler = online;
      await openHome(tester, services);
      expect(find.text('Synced'), findsOneWidget);
      await tester.pump(services.sync.syncedShown);
      await tester.pump();
      expect(find.text('Synced'), findsNothing);
      services.sync.stop();
    });

    testWidgets('shows nothing when no round was waiting', (tester) async {
      final server = FakeServer(online);
      final services = (await tester.runAsync(() => buildServices(server)))!.$1;
      await openHome(tester, services);
      expect(find.text('Synced'), findsNothing);
      expect(find.textContaining('waiting'), findsNothing);
      services.sync.stop();
    });
  });
}
