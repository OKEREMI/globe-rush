import 'package:app/core/network/api_client.dart';
import 'package:app/features/wallet/money_widgets.dart';
import 'package:app/l10n/generated/app_localizations_en.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final l10n = AppLocalizationsEn();

  group('rate limits (M6 step 4)', () {
    test('a refused request asks the player to wait, calmly', () {
      expect(moneyError(l10n, const ApiException('rate_limited', 429)), 'Please wait a moment, then try again.');
      expect(l10n.waitAMoment, isNot(contains('cheat')));
    });
  });
}
