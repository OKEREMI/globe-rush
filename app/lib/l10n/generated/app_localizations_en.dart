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
  String get ageBody =>
      'Only your month and year. It keeps cash rewards for adults and is never shown to other players.';

  @override
  String get ageMonth => 'Month';

  @override
  String get ageYear => 'Year';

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

  @override
  String get consentPrefix => 'I agree to the ';

  @override
  String get consentTerms => 'Terms';

  @override
  String get consentAnd => ' and ';

  @override
  String get consentPrivacy => 'Privacy Policy';

  @override
  String get consentSuffix => '. We ask your age after the code.';

  @override
  String get consentNeeded =>
      'Please agree to the Terms and Privacy Policy to continue.';

  @override
  String get consentCheckboxLabel => 'I agree to the Terms and Privacy Policy';

  @override
  String get back => 'Back';

  @override
  String get ageSelect => 'Select';

  @override
  String get ageAdultTitle => '18 or older';

  @override
  String get ageAdultBody => 'Play, win prizes and cash out Reward Points.';

  @override
  String get ageMinorTitle => 'Under 18';

  @override
  String get ageMinorBody =>
      'Play for XP, boosts and cosmetics. Cash rewards switch on when you turn 18.';

  @override
  String get ageFooter => 'You can\'t change this later, so please be honest.';

  @override
  String get quickRound => 'Quick Round';

  @override
  String get quitRound => 'Quit round';

  @override
  String answerOption(int number) {
    return 'Answer option $number';
  }

  @override
  String get roundComplete => 'ROUND COMPLETE';

  @override
  String get newPersonalBest => 'New personal best';

  @override
  String get statAccuracy => 'Accuracy';

  @override
  String get statSolved => 'Solved';

  @override
  String get statBestCombo => 'Best combo';

  @override
  String get xpEarned => 'XP earned';

  @override
  String xpValue(int amount) {
    return '+$amount XP';
  }

  @override
  String get playAgain => 'Play again';

  @override
  String get backToHome => 'Back to home';

  @override
  String get roundPending =>
      'Saved. Your score will update when you\'re back online.';

  @override
  String get roundRejected =>
      'This round couldn\'t be counted. Play again — it won\'t affect your rank.';

  @override
  String get noRoundsCached => 'Connect to get more rounds';

  @override
  String get noPuzzleTypes =>
      'Puzzles are resting right now. Please try again later.';

  @override
  String get updateRequired =>
      'A new version is ready. Update to keep playing.';

  @override
  String roundsWaiting(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count rounds waiting to sync',
      one: '1 round waiting to sync',
    );
    return '$_temp0';
  }

  @override
  String get synced => 'Synced';
}
