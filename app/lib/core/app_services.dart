import '../features/auth/auth_controller.dart';
import 'config/config_repository.dart';

/// The app's long-lived objects, built once in `main`.
class AppServices {
  const AppServices({required this.config, required this.auth});

  final ConfigRepository config;
  final AuthController auth;
}
