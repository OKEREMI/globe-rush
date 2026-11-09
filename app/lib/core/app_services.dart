import '../features/auth/auth_controller.dart';
import '../features/daily/daily_repository.dart';
import '../features/rounds/round_repository.dart';
import '../features/rounds/round_sync.dart';
import 'config/config_repository.dart';
import 'platform/share_service.dart';

/// The app's long-lived objects, built once in `main`.
class AppServices {
  const AppServices({
    required this.config,
    required this.auth,
    required this.rounds,
    required this.sync,
    required this.daily,
    required this.share,
  });

  final ConfigRepository config;
  final AuthController auth;
  final RoundRepository rounds;
  final RoundSync sync;
  final DailyRepository daily;
  final ShareService share;
}
