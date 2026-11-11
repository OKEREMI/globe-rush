import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/app_services.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import 'round_repository.dart';
import 'round_screen.dart';

String _message(AppLocalizations l10n, String reason) {
  return switch (reason) {
    'no_puzzle_types' => l10n.noPuzzleTypes,
    'update_required' => l10n.updateRequired,
    'no_rounds_cached' => l10n.noRoundsCached,
    'no_boost' => l10n.boostGone,
    'rate_limited' => l10n.waitAMoment,
    _ => l10n.genericError,
  };
}

/// Calm mode's untimed practice. No XP, RP, rating or rank, and no upload.
Future<void> startPractice(BuildContext context, AppServices services) async {
  final navigator = Navigator.of(context);
  services.analytics.track('practice_start');
  final plan = await services.rounds.practicePlan();
  await navigator.push(
    MaterialPageRoute<void>(builder: (_) => RoundScreen(services: services, plan: plan)),
  );
}

/// Gets a round from the server, or from the cache when offline, and opens it.
Future<void> startQuickRound(
  BuildContext context,
  AppServices services, {
  bool replace = false,
  String? type,
  List<String>? boosts,
}) async {
  final l10n = AppLocalizations.of(context);
  final messenger = ScaffoldMessenger.of(context);
  final navigator = Navigator.of(context);
  try {
    final chosen = boosts ?? services.boosts.takeSelected();
    final plan = await services.rounds.startRound(type: type, boosts: chosen);
    if (chosen.isNotEmpty) {
      for (final boost in chosen) {
        services.analytics.track('boost_used', type: boost);
      }
      unawaited(services.boosts.load(force: true));
    }
    final route = MaterialPageRoute<void>(
      builder: (_) => RoundScreen(services: services, plan: plan),
    );
    replace ? await navigator.pushReplacement(route) : await navigator.push(route);
  } on NoRoundAvailable catch (error) {
    messenger.showSnackBar(
      SnackBar(
        backgroundColor: AppColors.ink,
        content: Text(
          _message(l10n, error.reason),
          style: AppText.body.copyWith(color: Colors.white),
        ),
      ),
    );
  }
}
