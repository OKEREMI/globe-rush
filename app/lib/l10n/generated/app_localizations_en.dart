// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get appName => 'Globe Rush';

  @override
  String get tagline => 'Play. Win. Earn.';

  @override
  String get valueSolve => 'Solve puzzles';

  @override
  String get valueWin => 'Win prizes';

  @override
  String get valueCashOut => 'Cash out';

  @override
  String get phoneLabel => 'Phone number';

  @override
  String get phoneHint => '801 234 5678';

  @override
  String get consentText => 'I agree to the Terms and Privacy Policy.';

  @override
  String get consentRead => 'Read the Terms and Privacy Policy';

  @override
  String get consentPlaceholder =>
      'Draft text. The final Terms and Privacy Policy will be added here before launch.';

  @override
  String get close => 'Close';

  @override
  String get sendCode => 'Send code';

  @override
  String get welcomeFooter =>
      'Skill game. Free to enter. Cash prizes are small, sponsor-funded and for adults only.';

  @override
  String get codeTitle => 'Enter your code';

  @override
  String codeSentTo(String phone) {
    return 'We sent a 6-digit code to $phone.';
  }

  @override
  String get codeLabel => '6-digit code';

  @override
  String get continueButton => 'Continue';

  @override
  String get resendCode => 'Send a new code';

  @override
  String resendIn(int seconds) {
    return 'Send a new code in $seconds s';
  }

  @override
  String get ageTitle => 'When were you born?';

  @override
  String get ageBody => 'We use this to keep cash rewards for adults only.';

  @override
  String get ageMonth => 'Month';

  @override
  String get ageYear => 'Year';

  @override
  String get ageUnder18 =>
      'Under 18? You can still play, but cash rewards are turned off.';

  @override
  String get homeSignedIn => 'You\'re signed in.';

  @override
  String get retry => 'Try again';

  @override
  String get startupFailed =>
      'We couldn\'t start the game. Check your connection and try again.';

  @override
  String get accountBanned =>
      'This account can\'t be used. Please contact support.';

  @override
  String get phoneInvalid =>
      'Enter a Nigerian mobile number, like 801 234 5678.';

  @override
  String get otpWrong =>
      'That code didn\'t match. Check the SMS and try again.';

  @override
  String get otpExpired => 'That code has expired. We\'ve sent a new one.';

  @override
  String get otpTooMany => 'Too many tries. Ask for a new code.';

  @override
  String get otpCooldown =>
      'Please wait a moment before asking for another code.';

  @override
  String get rateLimited => 'Too many tries. Please wait and try again later.';

  @override
  String get smsUnavailable => 'We couldn\'t send your code. Please try again.';

  @override
  String get networkError =>
      'You\'re offline. Check your connection and try again.';

  @override
  String get genericError => 'Something went wrong. Please try again.';

  @override
  String get belowMinAge => 'Sorry, you\'re too young to use Globe Rush.';
}
