import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';
import 'wallet_store.dart';

/// Bank logos bundled in the app, by bank code. Empty until official square
/// marks are obtained (see assets/banks/README.md); each is shown only while
/// the `bank_logos` flag is on (off until the lawyer approves).
abstract final class BankLogos {
  static const Map<String, String> files = {};

  static String? assetFor(String code) => files[code];
}

/// Colours from docs/design/tokens.json that keep white initials readable
/// (contrast 4.5:1 or more).
const _circleColours = [
  AppColors.brandBlue,
  AppColors.rewardOrangeDeep,
  AppColors.success,
  AppColors.playNavy,
  AppColors.brandBlueDeep,
];

/// Words that don't help tell banks apart.
const _generic = {'bank', 'microfinance', 'mfb', 'mfbank', 'plc', 'limited', 'ltd', 'of', 'for', 'and', 'the', 'nigeria', 'mortgage'};

/// One or two letters for a bank: "OPay" → OP, "PalmPay" → PP, "UBA" → UBA,
/// "Zenith Bank" → Z, "Kuda" → K, "First City Monument Bank" → FC.
String bankInitials(String name) {
  final words = name.split(RegExp(r'[\s\-]+')).where((w) => w.isNotEmpty).toList();
  final significant = words.where((w) => !_generic.contains(w.toLowerCase())).toList();
  final pick = significant.isEmpty ? words : significant;
  if (pick.isEmpty) return '?';
  if (pick.length == 1) {
    final word = pick.first;
    if (word.length <= 3 && word == word.toUpperCase()) return word;
    final capitals = word.characters.where((c) => c != c.toLowerCase()).toList();
    if (capitals.length >= 2) return '${capitals[0]}${capitals[1]}';
    return word.characters.first.toUpperCase();
  }
  return '${pick[0].characters.first}${pick[1].characters.first}'.toUpperCase();
}

/// The same bank always gets the same colour.
Color bankColour(String code) {
  var hash = 0;
  for (final unit in code.codeUnits) {
    hash = (hash * 31 + unit) & 0x7fffffff;
  }
  return _circleColours[hash % _circleColours.length];
}

/// A bank's logo when allowed and bundled; otherwise a neat coloured circle
/// with its initials, never a blank.
class BankAvatar extends StatelessWidget {
  const BankAvatar({required this.bank, required this.showLogo, this.size = 40, super.key});

  final Bank bank;
  final bool showLogo;
  final double size;

  @override
  Widget build(BuildContext context) {
    final asset = showLogo ? BankLogos.assetFor(bank.code) : null;
    if (asset != null) {
      return ClipOval(
        child: Image.asset(
          asset,
          width: size,
          height: size,
          fit: BoxFit.cover,
          excludeFromSemantics: true,
          errorBuilder: (context, error, stack) => _initials(),
        ),
      );
    }
    return _initials();
  }

  Widget _initials() {
    final initials = bankInitials(bank.name);
    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: bankColour(bank.code), shape: BoxShape.circle),
        child: Text(
          initials,
          // Fixed size inside the circle, so large text can't overflow it.
          textScaler: TextScaler.noScaling,
          style: AppText.rowNameStrong.copyWith(color: Colors.white, fontSize: initials.length > 2 ? size * 0.3 : size * 0.36),
        ),
      ),
    );
  }
}
