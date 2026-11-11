import 'package:flutter/material.dart';

/// Light values from docs/design/tokens.json.
abstract final class AppColors {
  static const brandBlue = Color(0xFF2B4BF2);
  static const brandBlueDeep = Color(0xFF1C35C2);
  static const playNavy = Color(0xFF141A4A);
  static const rewardOrange = Color(0xFFFF8A1F);
  static const rewardOrangeShadow = Color(0xFFD96E0A);
  static const starGold = Color(0xFFFFD166);
  static const onNavyMuted = Color(0xFFC9D3FF);
  static const surface = Color(0xFFF4F6FB);
  static const surfaceCard = Color(0xFFFFFFFF);
  static const ink = Color(0xFF14162B);
  static const inkMuted = Color(0xFF5A5F7A);
  static const line = Color(0xFFE3E6F0);
  static const tintBlue = Color(0xFFE8ECFF);
  static const tintOrange = Color(0xFFFFF1E3);
  static const success = Color(0xFF1E7F50);
  static const successTint = Color(0xFFE3F6EC);
  static const cashOutOrange = Color(0xFFE36A00);
  static const inputBorder = Color(0xFFDDE2F2);
  static const placeholder = Color(0xFF757575);
  static const switchOff = Color(0xFFC3C8DA);
  static const consentText = Color(0xFF3A3F5C);
  static const rewardOrangeDeep = Color(0xFFA34E00);
  static const gridFast = Color(0xFF2BB673);
  static const gridSlow = Color(0xFFFFB020);
  static const gridWrong = Color(0xFF8A8FA8);
  static const puzzleYellow = Color(0xFFFFB25C);
  static const puzzleMint = Color(0xFF7CE0B5);
  static const puzzlePink = Color(0xFFFF8AB3);
}

const cardShadow = [
  BoxShadow(color: Color(0x1414162B), offset: Offset(0, 1), blurRadius: 2),
];

abstract final class AppSpace {
  static const s2 = 8.0;
  static const s3 = 12.0;
  static const s4 = 16.0;
  static const s5 = 20.0;
  static const s6 = 24.0;
  static const s8 = 32.0;
}

abstract final class AppRadius {
  static const md = 14.0;
  static const button = 16.0;
  static const lg = 20.0;
  static const hero = 28.0;
}

/// The fonts are variable, so each weight needs a matching variation.
TextStyle _style(
  String family,
  double size,
  double lineHeight,
  double weight, {
  Color color = AppColors.ink,
}) {
  return TextStyle(
    fontFamily: family,
    fontSize: size,
    height: lineHeight / size,
    fontWeight: FontWeight.values[(weight / 100).round() - 1],
    fontVariations: [
      FontVariation('wght', weight),
      if (family == 'Inter') FontVariation('opsz', size.clamp(14, 32)),
    ],
    color: color,
    // Fredoka has no ₦ sign, so it comes from Inter.
    fontFamilyFallback: family == 'Inter' ? null : const ['Inter'],
  );
}

abstract final class AppText {
  static final title = _style('Fredoka', 28, 32.2, 600);
  static final heading = _style('Fredoka', 22, 28, 600);
  static final logo = _style(
    'Fredoka',
    40,
    46,
    700,
    color: Colors.white,
  ).copyWith(letterSpacing: -0.4);
  static final body = _style('Inter', 15, 22, 400);
  static final rowTitle = _style('Inter', 15, 18, 700);
  static final bodyStrong = _style('Inter', 15, 22, 700);
  static final label = _style('Inter', 13, 16, 600);
  static final mutedLabel = _style(
    'Inter',
    13,
    16,
    600,
    color: AppColors.inkMuted,
  );
  static final mutedBody = _style(
    'Inter',
    15,
    22,
    400,
    color: AppColors.inkMuted,
  );
  static final consent = _style(
    'Inter',
    13,
    18.2,
    400,
    color: AppColors.consentText,
  );
  static final consentLink = _style(
    'Inter',
    13,
    18.2,
    600,
    color: AppColors.brandBlue,
  ).copyWith(
    decoration: TextDecoration.underline,
    decorationColor: AppColors.brandBlue,
  );
  static final fine = _style('Inter', 11, 15.4, 400, color: AppColors.inkMuted);
  static final field = _style('Inter', 17, 22, 600);
  static final fieldHint = _style(
    'Inter',
    17,
    22,
    400,
    color: AppColors.inkMuted,
  );
  static final bodyNote = _style(
    'Inter',
    13,
    18,
    400,
    color: AppColors.inkMuted,
  );
  static final playChip = _style('Fredoka', 18, 22, 600);
  static final screenTitleOnLight = _style('Fredoka', 20, 24, 600);
  static final navLabel = _style('Inter', 12, 15, 600);
  static final settingTitle = _style('Inter', 15, 18, 600);
  static final screenTitleOnBlue = _style('Fredoka', 20, 24, 600, color: Colors.white);
  static final shareTitle = _style('Fredoka', 18, 22, 600);
  static final shareStat = _style('Inter', 14, 17, 600);
  static final shareLabel = _style('Inter', 16, 20, 700);
  static final tabActive = _style('Inter', 14, 17, 700);
  static final tabIdle = _style('Inter', 14, 17, 600, color: AppColors.inkMuted);
  static final rowName = _style('Inter', 14, 17, 600);
  static final rowNameStrong = _style('Inter', 14, 17, 700);
  static final rankNumber = _style('Fredoka', 16, 20, 600);
  static final overlineOnBlue = _style(
    'Inter',
    12,
    15,
    600,
    color: AppColors.onNavyMuted,
  ).copyWith(letterSpacing: 0.96);
  static final cardTitleOnBlue = _style('Fredoka', 24, 29, 600, color: Colors.white);
  static final cardButton = _style('Inter', 16, 20, 700, color: AppColors.brandBlue);
  static final cardNote = _style('Inter', 12, 15, 400, color: AppColors.onNavyMuted);
  static final countdown = _style('Inter', 12, 15, 600, color: Colors.white);
  static final pill = _style('Inter', 15, 20, 700);
  static final score = _style('Fredoka', 64, 64, 700);
  static final rewardButton = _style('Fredoka', 22, 28, 600);
  static final overlineOnNavy = _style(
    'Inter',
    13,
    16,
    600,
    color: AppColors.onNavyMuted,
  ).copyWith(letterSpacing: 1.04);
  static final noteOnNavy = _style(
    'Inter',
    14,
    17,
    400,
    color: AppColors.onNavyMuted,
  );
  static final xpLabel = _style(
    'Inter',
    12,
    16,
    600,
    color: AppColors.brandBlue,
  );
  static final xpValue = _style(
    'Fredoka',
    24,
    30,
    600,
    color: AppColors.brandBlueDeep,
  );
  static final caption = _style(
    'Inter',
    12,
    16,
    400,
    color: AppColors.inkMuted,
  );
  static final button = _style('Inter', 17, 22, 700, color: Colors.white);
  static final secondaryButton = _style(
    'Inter',
    15,
    22,
    700,
    color: AppColors.brandBlue,
  );
  static final input = _style('Inter', 16, 22, 400);
  static final prefix = _style('Inter', 16, 22, 600);
}

OutlineInputBorder _inputBorder(Color color) {
  return OutlineInputBorder(
    borderRadius: BorderRadius.circular(AppRadius.md),
    borderSide: BorderSide(color: color, width: 2),
  );
}

/// Calm mode swaps sliding page changes for a gentle fade.
class _FadeTransitionBuilder extends PageTransitionsBuilder {
  const _FadeTransitionBuilder();

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    return FadeTransition(opacity: animation, child: child);
  }
}

ThemeData buildAppTheme({bool calm = false}) {
  return ThemeData(
    pageTransitionsTheme: calm
        ? const PageTransitionsTheme(
            builders: {
              TargetPlatform.android: _FadeTransitionBuilder(),
              TargetPlatform.linux: _FadeTransitionBuilder(),
            },
          )
        : null,
    useMaterial3: true,
    fontFamily: 'Inter',
    scaffoldBackgroundColor: AppColors.surface,
    colorScheme: ColorScheme.fromSeed(
      seedColor: AppColors.brandBlue,
      primary: AppColors.brandBlue,
      surface: AppColors.surfaceCard,
      onSurface: AppColors.ink,
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: AppColors.brandBlue,
        foregroundColor: Colors.white,
        minimumSize: const Size.fromHeight(56),
        textStyle: AppText.button,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.button),
        ),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: AppColors.brandBlue,
        minimumSize: const Size.fromHeight(48),
        textStyle: AppText.secondaryButton,
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: AppColors.surfaceCard,
      labelStyle: AppText.mutedLabel,
      hintStyle: AppText.input.copyWith(color: AppColors.placeholder),
      enabledBorder: _inputBorder(AppColors.inputBorder),
      focusedBorder: _inputBorder(AppColors.brandBlue),
      border: _inputBorder(AppColors.inputBorder),
    ),
  );
}
