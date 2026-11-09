import '../features/auth/auth_controller.dart';
import '../features/rounds/round_repository.dart';
import '../features/rounds/round_sync.dart';
import 'config/config_repository.dart';

/// The app's long-lived objects, built once in `main`.
class AppServices {
  const AppServices({
    required this.config,
    required this.auth,
    required this.rounds,
    required this.sync,
  });

  final ConfigRepository config;
  final AuthController auth;
  final RoundRepository rounds;
  final RoundSync sync;
}
