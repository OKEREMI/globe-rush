import 'package:app/core/platform/app_platform.dart';
import 'package:app/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('app opens a blank home screen on the surface colour', (
    tester,
  ) async {
    await tester.pumpWidget(const GlobeRushApp());

    final scaffold = tester.widget<Scaffold>(find.byType(Scaffold));
    expect(scaffold.backgroundColor, const Color(0xFFF4F6FB));
    expect(find.byType(Text), findsNothing);
  });

  test('tests run on a desktop host, so isPhone is false', () {
    expect(isPhone, isFalse);
  });
}
