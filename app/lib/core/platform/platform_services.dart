import 'android/secure_token_store.dart';
import 'app_platform.dart';
import 'token_store.dart';

TokenStore createTokenStore() {
  return isPhone ? const SecureTokenStore() : InMemoryTokenStore();
}
