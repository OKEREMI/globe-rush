import '../../core/network/api_client.dart';
import '../../l10n/generated/app_localizations.dart';

/// Turns a server error code into a message the player can act on.
String authErrorMessage(AppLocalizations l10n, ApiException error) {
  return switch (error.code) {
    'network' => l10n.networkError,
    'invalid_phone' => l10n.phoneInvalid,
    'otp_wrong' => l10n.otpWrong,
    'otp_expired' => l10n.otpExpired,
    'otp_too_many' => l10n.otpTooMany,
    'otp_cooldown' => l10n.otpCooldown,
    'rate_limited' => l10n.rateLimited,
    'sms_unavailable' => l10n.smsUnavailable,
    'banned' => l10n.accountBanned,
    'below_min_age' => l10n.belowMinAge,
    _ => l10n.genericError,
  };
}
