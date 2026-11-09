import 'android/secure_token_store.dart';
import 'android/share_plus_service.dart';
import 'app_platform.dart';
import 'share_service.dart';
import 'token_store.dart';

ShareService createShareService() {
  return isPhone ? const SharePlusService() : NoShareService();
}

TokenStore createTokenStore() {
  return isPhone ? const SecureTokenStore() : InMemoryTokenStore();
}
