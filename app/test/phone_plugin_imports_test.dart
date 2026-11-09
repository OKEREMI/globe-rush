import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Packages that are safe to import anywhere because they work on Linux too.
/// Add a package here only after confirming it has a Linux implementation or
/// is pure Dart.
const safeEverywhere = {
  'app',
  'flutter',
  'flutter_localizations',
  'http',
  'intl',
  'path_provider',
  'shared_preferences',
};

const androidOnlyFolder = 'lib/core/platform/android/';

final packageImport = RegExp(
  r'''^\s*(?:import|export)\s+['"]package:([a-zA-Z0-9_]+)/''',
  multiLine: true,
);

void main() {
  test('phone-only plugins are imported only in the android folder', () {
    final dartFiles = Directory('lib')
        .listSync(recursive: true)
        .whereType<File>()
        .where((file) => file.path.endsWith('.dart'))
        .where((file) => !file.path.startsWith(androidOnlyFolder));

    final violations = <String>[
      for (final file in dartFiles)
        for (final match in packageImport.allMatches(file.readAsStringSync()))
          if (!safeEverywhere.contains(match.group(1)))
            '${file.path} imports ${match.group(1)}',
    ];

    expect(
      violations,
      isEmpty,
      reason:
          'Move these imports into $androidOnlyFolder behind an interface, '
          'or add the package to safeEverywhere if it works on Linux.',
    );
  });
}
