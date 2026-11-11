import 'dart:convert';
import 'dart:io';
import 'dart:ui' show CheckedState, Tristate;

import 'package:app/features/help/help_screen.dart';
import 'package:app/features/help/privacy_screen.dart';
import 'package:app/core/theme/app_theme.dart';
import 'package:app/features/home/home_tab.dart';
import 'package:app/features/profile/profile_screen.dart';
import 'package:app/features/rounds/engine/generators.dart';
import 'package:app/features/rounds/puzzle_palette.dart';
import 'package:app/features/wallet/verify_identity_screen.dart';
import 'package:app/features/wallet/wallet_store.dart';
import 'package:app/features/wallet/wallet_tab.dart';
import 'package:app/features/wallet/withdraw_screen.dart';
import 'package:app/features/wallet/withdrawal_status_screen.dart';
import 'package:app/l10n/generated/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'm5_test.dart' show loaded, moneyServer, walletJson, withdrawalJson;
import 'golden/m7a_golden_test.dart' show loadFont;
import 'm7b_test.dart' show idStatus, identityServer, m7bServices;
import 'support/test_app.dart';

// M7b step 5: localization and accessibility checks that keep holding as the
// app grows. CLAUDE.md: UI text goes through localization files; touch
// targets >= 44 px; colour-blind-safe puzzles; labels on icon-only buttons.

/// Widgets whose string argument is shown to the player.
final _shown = RegExp(
  r'''(?:\b(?:Text|SelectableText|Tooltip)\(\s*|\b(?:hintText|labelText|label|tooltip|semanticsLabel|semanticLabel|helperText|errorText|message|title):\s*)(['"])((?:\\.|(?!\1).)*)\1''',
);

/// What is left of a string once interpolations ($x, ${...}) are removed.
String _literalPart(String text) => text.replaceAll(RegExp(r'\$\{[^}]*\}'), '').replaceAll(RegExp(r'\$[A-Za-z_]\w*'), '');

/// A semantics check: anything announced as a button, switch or choice must
/// also be pressable with a screen reader (a tap action), not only look tappable.
Future<List<String>> _unpressable(WidgetTester tester) async {
  final problems = <String>[];
  void visit(SemanticsNode node) {
    final data = node.getSemanticsData();
    final flags = data.flagsCollection;
    final looksTappable = flags.isButton || flags.isToggled != Tristate.none || flags.isChecked != CheckedState.none;
    if (looksTappable && flags.isEnabled != Tristate.isFalse && !data.hasAction(SemanticsAction.tap)) {
      problems.add('"${data.label}"');
    }
    node.visitChildren((child) {
      visit(child);
      return true;
    });
  }

  visit(tester.getSemantics(find.byType(MaterialApp)));
  return problems;
}

/// A 390-point-wide phone drawn at 2x, like most Android phones: at 1x, thin
/// small letters never reach their real colour and the contrast check misreads them.
Future<void> _pumpAt2x(WidgetTester tester, Widget screen, double scale) async {
  tester.view.physicalSize = const Size(780, 5200);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MaterialApp(
      theme: buildAppTheme(),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
        child: child!,
      ),
      home: screen,
    ),
  );
}

void main() {
  // The real fonts, so large text is measured as players will see it.
  setUpAll(() async {
    await loadFont('Fredoka');
    await loadFont('Inter');
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('no player-facing text is written in the code: it all comes from app_en.arb', () {
    final offenders = <String>[];
    final files = Directory('lib').listSync(recursive: true).whereType<File>().where(
      (f) => f.path.endsWith('.dart') && !f.path.contains('/generated/'),
    );
    for (final file in files) {
      final source = file.readAsStringSync();
      for (final match in _shown.allMatches(source)) {
        if (RegExp('[A-Za-z]{2,}').hasMatch(_literalPart(match.group(2)!))) {
          final line = source.substring(0, match.start).split('\n').length;
          offenders.add('${file.path}:$line  ${match.group(0)}');
        }
      }
    }
    expect(offenders, isEmpty, reason: 'Move these into lib/l10n/app_en.arb:\n${offenders.join('\n')}');
  });

  test('every string in app_en.arb is used, and every placeholder is declared', () {
    final arb = jsonDecode(File('lib/l10n/app_en.arb').readAsStringSync()) as Map<String, dynamic>;
    final source = Directory('lib')
        .listSync(recursive: true)
        .whereType<File>()
        .where((f) => f.path.endsWith('.dart') && !f.path.contains('/generated/'))
        .map((f) => f.readAsStringSync())
        .join('\n');
    final unused = <String>[];
    final undeclared = <String>[];
    for (final entry in arb.entries.where((e) => !e.key.startsWith('@'))) {
      if (!RegExp('\\.${entry.key}\\b').hasMatch(source)) unused.add(entry.key);
      final placeholders = RegExp(r'\{(\w+)\}').allMatches(entry.value as String).map((m) => m.group(1)!).toSet();
      final meta = (arb['@${entry.key}'] as Map<String, dynamic>?)?['placeholders'] as Map<String, dynamic>?;
      for (final name in placeholders) {
        if (meta == null || !meta.containsKey(name)) undeclared.add('${entry.key}.$name');
      }
    }
    expect(undeclared, isEmpty);
    expect(unused, isEmpty, reason: 'Unused strings: ${unused.join(', ')}');
  });

  group('screens meet the accessibility checks (44 px targets, labels, contrast, pressable)', () {
    final screens = <String, Future<Widget> Function(WidgetTester)>{
      'Home': (t) async => Scaffold(body: HomeTab(services: await loaded(t, FakeServer(moneyServer())), onOpenWallet: () {})),
      'Wallet': (t) async => Scaffold(body: WalletTab(services: await loaded(t, FakeServer(moneyServer())))),
      'Withdraw': (t) async =>
          WithdrawScreen(services: await loaded(t, FakeServer(moneyServer())), wallet: WalletData.fromJson(walletJson())),
      'Withdrawal status': (t) async => WithdrawalStatusScreen(
        services: await loaded(t, FakeServer(moneyServer())),
        withdrawalId: withdrawalJson('failed')['id'] as String,
      ),
      'Verify identity': (t) async =>
          VerifyIdentityScreen(services: await loaded(t, FakeServer(identityServer(status: idStatus(available: true))))),
      'Profile': (t) async => ProfileScreen(services: await m7bServices(t)),
      'Help': (t) async => HelpScreen(services: await m7bServices(t)),
      'Privacy': (t) async => PrivacyScreen(services: await m7bServices(t)),
    };
    for (final (suffix, scale) in const [('', 1.0), (', large text', 1.25)]) {
      for (final entry in screens.entries) {
        testWidgets('${entry.key}$suffix', (tester) async {
          final handle = tester.ensureSemantics();
          await _pumpAt2x(tester, await entry.value(tester), scale);
          for (var i = 0; i < 3; i += 1) {
            await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));
            await tester.pump();
          }
          await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
          await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
          await expectLater(tester, meetsGuideline(textContrastGuideline));
          expect(await _unpressable(tester), isEmpty);
          handle.dispose();
        });
      }
    }
  });

  group('colour-blind safe', () {
    final rules = jsonDecode(File('../shared/puzzle-rules/v1.json').readAsStringSync()) as Json;

    test('What Comes Next never needs colour: options always differ in shape, turn, size or count', () {
      for (var level = 1; level <= 10; level += 1) {
        for (var index = 0; index < 40; index += 1) {
          final seed = (0xc0105e00 + level).toRadixString(16).padLeft(16, '0');
          final item = generate('what_comes_next', seed, index, level, rules);
          final keys = (item['options'] as List)
              .cast<Json>()
              .map((t) => '${t['shape']}/${t['rotation']}/${t['size']}/${t['count']}')
              .toList();
          expect(keys.toSet(), hasLength(keys.length), reason: 'level $level item $index');
        }
      }
    });

    test('puzzle colours stay readable on their tiles (contrast 3:1 or more)', () {
      for (final color in PuzzlePalette.onWhite) {
        expect(contrastRatio(color, Colors.white), greaterThanOrEqualTo(3.0));
      }
      for (final color in PuzzlePalette.onNavy) {
        expect(contrastRatio(color, const Color(0xFF141A4A)), greaterThanOrEqualTo(3.0));
      }
    });
  });
}
