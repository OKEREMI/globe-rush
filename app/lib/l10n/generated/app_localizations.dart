import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_en.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'generated/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[Locale('en')];

  /// No description provided for @appName.
  ///
  /// In en, this message translates to:
  /// **'Globe Rush'**
  String get appName;

  /// No description provided for @tagline.
  ///
  /// In en, this message translates to:
  /// **'Play. Win. Earn.'**
  String get tagline;

  /// No description provided for @valueSolve.
  ///
  /// In en, this message translates to:
  /// **'Solve puzzles'**
  String get valueSolve;

  /// No description provided for @valueWin.
  ///
  /// In en, this message translates to:
  /// **'Win prizes'**
  String get valueWin;

  /// No description provided for @valueCashOut.
  ///
  /// In en, this message translates to:
  /// **'Cash out'**
  String get valueCashOut;

  /// No description provided for @phoneLabel.
  ///
  /// In en, this message translates to:
  /// **'Phone number'**
  String get phoneLabel;

  /// No description provided for @phoneHint.
  ///
  /// In en, this message translates to:
  /// **'801 234 5678'**
  String get phoneHint;

  /// No description provided for @consentPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Draft text. The final Terms and Privacy Policy will be added here before launch.'**
  String get consentPlaceholder;

  /// No description provided for @close.
  ///
  /// In en, this message translates to:
  /// **'Close'**
  String get close;

  /// No description provided for @sendCode.
  ///
  /// In en, this message translates to:
  /// **'Send code'**
  String get sendCode;

  /// No description provided for @welcomeFooter.
  ///
  /// In en, this message translates to:
  /// **'Skill game. Free to enter. Cash prizes are small, sponsor-funded and for adults only.'**
  String get welcomeFooter;

  /// No description provided for @codeTitle.
  ///
  /// In en, this message translates to:
  /// **'Enter your code'**
  String get codeTitle;

  /// No description provided for @codeSentTo.
  ///
  /// In en, this message translates to:
  /// **'We sent a 6-digit code to {phone}.'**
  String codeSentTo(String phone);

  /// No description provided for @codeLabel.
  ///
  /// In en, this message translates to:
  /// **'6-digit code'**
  String get codeLabel;

  /// No description provided for @continueButton.
  ///
  /// In en, this message translates to:
  /// **'Continue'**
  String get continueButton;

  /// No description provided for @resendCode.
  ///
  /// In en, this message translates to:
  /// **'Send a new code'**
  String get resendCode;

  /// No description provided for @resendIn.
  ///
  /// In en, this message translates to:
  /// **'Send a new code in {seconds} s'**
  String resendIn(int seconds);

  /// No description provided for @ageTitle.
  ///
  /// In en, this message translates to:
  /// **'When were you born?'**
  String get ageTitle;

  /// No description provided for @ageBody.
  ///
  /// In en, this message translates to:
  /// **'Only your month and year. It keeps cash rewards for adults and is never shown to other players.'**
  String get ageBody;

  /// No description provided for @ageMonth.
  ///
  /// In en, this message translates to:
  /// **'Month'**
  String get ageMonth;

  /// No description provided for @ageYear.
  ///
  /// In en, this message translates to:
  /// **'Year'**
  String get ageYear;

  /// No description provided for @retry.
  ///
  /// In en, this message translates to:
  /// **'Try again'**
  String get retry;

  /// No description provided for @startupFailed.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t start the game. Check your connection and try again.'**
  String get startupFailed;

  /// No description provided for @accountBanned.
  ///
  /// In en, this message translates to:
  /// **'This account can\'t be used. Please contact support.'**
  String get accountBanned;

  /// No description provided for @phoneInvalid.
  ///
  /// In en, this message translates to:
  /// **'Enter a Nigerian mobile number, like 801 234 5678.'**
  String get phoneInvalid;

  /// No description provided for @otpWrong.
  ///
  /// In en, this message translates to:
  /// **'That code didn\'t match. Check the SMS and try again.'**
  String get otpWrong;

  /// No description provided for @otpExpired.
  ///
  /// In en, this message translates to:
  /// **'That code has expired. We\'ve sent a new one.'**
  String get otpExpired;

  /// No description provided for @otpTooMany.
  ///
  /// In en, this message translates to:
  /// **'Too many tries. Ask for a new code.'**
  String get otpTooMany;

  /// No description provided for @otpCooldown.
  ///
  /// In en, this message translates to:
  /// **'Please wait a moment before asking for another code.'**
  String get otpCooldown;

  /// No description provided for @rateLimited.
  ///
  /// In en, this message translates to:
  /// **'Too many tries. Please wait and try again later.'**
  String get rateLimited;

  /// No description provided for @smsUnavailable.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t send your code. Please try again.'**
  String get smsUnavailable;

  /// No description provided for @networkError.
  ///
  /// In en, this message translates to:
  /// **'You\'re offline. Check your connection and try again.'**
  String get networkError;

  /// No description provided for @genericError.
  ///
  /// In en, this message translates to:
  /// **'Something went wrong. Please try again.'**
  String get genericError;

  /// No description provided for @belowMinAge.
  ///
  /// In en, this message translates to:
  /// **'Sorry, you\'re too young to use Globe Rush.'**
  String get belowMinAge;

  /// No description provided for @consentPrefix.
  ///
  /// In en, this message translates to:
  /// **'I agree to the '**
  String get consentPrefix;

  /// No description provided for @consentTerms.
  ///
  /// In en, this message translates to:
  /// **'Terms'**
  String get consentTerms;

  /// No description provided for @consentAnd.
  ///
  /// In en, this message translates to:
  /// **' and '**
  String get consentAnd;

  /// No description provided for @consentPrivacy.
  ///
  /// In en, this message translates to:
  /// **'Privacy Policy'**
  String get consentPrivacy;

  /// No description provided for @consentSuffix.
  ///
  /// In en, this message translates to:
  /// **'. We ask your age after the code.'**
  String get consentSuffix;

  /// No description provided for @consentNeeded.
  ///
  /// In en, this message translates to:
  /// **'Please agree to the Terms and Privacy Policy to continue.'**
  String get consentNeeded;

  /// No description provided for @consentCheckboxLabel.
  ///
  /// In en, this message translates to:
  /// **'I agree to the Terms and Privacy Policy'**
  String get consentCheckboxLabel;

  /// No description provided for @back.
  ///
  /// In en, this message translates to:
  /// **'Back'**
  String get back;

  /// No description provided for @ageSelect.
  ///
  /// In en, this message translates to:
  /// **'Select'**
  String get ageSelect;

  /// No description provided for @ageAdultTitle.
  ///
  /// In en, this message translates to:
  /// **'18 or older'**
  String get ageAdultTitle;

  /// No description provided for @ageAdultBody.
  ///
  /// In en, this message translates to:
  /// **'Play, win prizes and cash out Reward Points.'**
  String get ageAdultBody;

  /// No description provided for @ageMinorTitle.
  ///
  /// In en, this message translates to:
  /// **'Under 18'**
  String get ageMinorTitle;

  /// No description provided for @ageMinorBody.
  ///
  /// In en, this message translates to:
  /// **'Play for XP, boosts and cosmetics. Cash rewards switch on when you turn 18.'**
  String get ageMinorBody;

  /// No description provided for @ageFooter.
  ///
  /// In en, this message translates to:
  /// **'You can\'t change this later, so please be honest.'**
  String get ageFooter;

  /// No description provided for @quickRound.
  ///
  /// In en, this message translates to:
  /// **'Quick Round · 60s'**
  String get quickRound;

  /// No description provided for @quitRound.
  ///
  /// In en, this message translates to:
  /// **'Quit round'**
  String get quitRound;

  /// No description provided for @answerOption.
  ///
  /// In en, this message translates to:
  /// **'Answer option {number}'**
  String answerOption(int number);

  /// No description provided for @roundComplete.
  ///
  /// In en, this message translates to:
  /// **'ROUND COMPLETE'**
  String get roundComplete;

  /// No description provided for @newPersonalBest.
  ///
  /// In en, this message translates to:
  /// **'New personal best'**
  String get newPersonalBest;

  /// No description provided for @statAccuracy.
  ///
  /// In en, this message translates to:
  /// **'Accuracy'**
  String get statAccuracy;

  /// No description provided for @statSolved.
  ///
  /// In en, this message translates to:
  /// **'Solved'**
  String get statSolved;

  /// No description provided for @statBestCombo.
  ///
  /// In en, this message translates to:
  /// **'Best combo'**
  String get statBestCombo;

  /// No description provided for @xpEarned.
  ///
  /// In en, this message translates to:
  /// **'XP earned'**
  String get xpEarned;

  /// No description provided for @xpValue.
  ///
  /// In en, this message translates to:
  /// **'+{amount} XP'**
  String xpValue(int amount);

  /// No description provided for @playAgain.
  ///
  /// In en, this message translates to:
  /// **'Play again'**
  String get playAgain;

  /// No description provided for @backToHome.
  ///
  /// In en, this message translates to:
  /// **'Back to home'**
  String get backToHome;

  /// No description provided for @roundPending.
  ///
  /// In en, this message translates to:
  /// **'Saved. Your score will update when you\'re back online.'**
  String get roundPending;

  /// No description provided for @roundRejected.
  ///
  /// In en, this message translates to:
  /// **'This round couldn\'t be counted. Play again — it won\'t affect your rank.'**
  String get roundRejected;

  /// No description provided for @noRoundsCached.
  ///
  /// In en, this message translates to:
  /// **'Connect to get more rounds'**
  String get noRoundsCached;

  /// No description provided for @noPuzzleTypes.
  ///
  /// In en, this message translates to:
  /// **'Puzzles are resting right now. Please try again later.'**
  String get noPuzzleTypes;

  /// No description provided for @updateRequired.
  ///
  /// In en, this message translates to:
  /// **'A new version is ready. Update to keep playing.'**
  String get updateRequired;

  /// No description provided for @roundsWaiting.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 round waiting to sync} other{{count} rounds waiting to sync}}'**
  String roundsWaiting(int count);

  /// No description provided for @synced.
  ///
  /// In en, this message translates to:
  /// **'Synced'**
  String get synced;

  /// No description provided for @dailyOverline.
  ///
  /// In en, this message translates to:
  /// **'DAILY GLOBAL PUZZLE'**
  String get dailyOverline;

  /// No description provided for @dailyTitle.
  ///
  /// In en, this message translates to:
  /// **'Daily Puzzle'**
  String get dailyTitle;

  /// No description provided for @puzzleNumber.
  ///
  /// In en, this message translates to:
  /// **'Puzzle #{number}'**
  String puzzleNumber(int number);

  /// No description provided for @dailyPuzzleNumber.
  ///
  /// In en, this message translates to:
  /// **'Daily Puzzle #{number}'**
  String dailyPuzzleNumber(int number);

  /// No description provided for @dailyPlay.
  ///
  /// In en, this message translates to:
  /// **'Play today\'s puzzle'**
  String get dailyPlay;

  /// No description provided for @dailyContinue.
  ///
  /// In en, this message translates to:
  /// **'Continue today\'s puzzle'**
  String get dailyContinue;

  /// No description provided for @dailySeeResult.
  ///
  /// In en, this message translates to:
  /// **'See your result'**
  String get dailySeeResult;

  /// No description provided for @dailySamePuzzle.
  ///
  /// In en, this message translates to:
  /// **'Same puzzle worldwide'**
  String get dailySamePuzzle;

  /// No description provided for @dailyDone.
  ///
  /// In en, this message translates to:
  /// **'You\'ve played today\'s puzzle. A new one starts soon.'**
  String get dailyDone;

  /// No description provided for @dailyNotCounted.
  ///
  /// In en, this message translates to:
  /// **'This attempt couldn\'t be counted. A new puzzle starts tomorrow.'**
  String get dailyNotCounted;

  /// No description provided for @dayStreak.
  ///
  /// In en, this message translates to:
  /// **'{count} day streak'**
  String dayStreak(int count);

  /// No description provided for @safeToShare.
  ///
  /// In en, this message translates to:
  /// **'No answers shown. Safe to share.'**
  String get safeToShare;

  /// No description provided for @share.
  ///
  /// In en, this message translates to:
  /// **'Share'**
  String get share;

  /// No description provided for @copyResult.
  ///
  /// In en, this message translates to:
  /// **'Copy result text'**
  String get copyResult;

  /// No description provided for @shareImage.
  ///
  /// In en, this message translates to:
  /// **'Share as image'**
  String get shareImage;

  /// No description provided for @copied.
  ///
  /// In en, this message translates to:
  /// **'Copied'**
  String get copied;

  /// No description provided for @regionNigeria.
  ///
  /// In en, this message translates to:
  /// **'Nigeria'**
  String get regionNigeria;

  /// No description provided for @regionGlobal.
  ///
  /// In en, this message translates to:
  /// **'Global'**
  String get regionGlobal;

  /// No description provided for @leaderboards.
  ///
  /// In en, this message translates to:
  /// **'Leaderboards'**
  String get leaderboards;

  /// No description provided for @boardToday.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get boardToday;

  /// No description provided for @boardWeek.
  ///
  /// In en, this message translates to:
  /// **'This week'**
  String get boardWeek;

  /// No description provided for @boardEmpty.
  ///
  /// In en, this message translates to:
  /// **'Be the first today'**
  String get boardEmpty;

  /// No description provided for @boardNotRanked.
  ///
  /// In en, this message translates to:
  /// **'Play to get on the board'**
  String get boardNotRanked;

  /// No description provided for @you.
  ///
  /// In en, this message translates to:
  /// **'You'**
  String get you;

  /// No description provided for @weeklyRank.
  ///
  /// In en, this message translates to:
  /// **'Weekly rank'**
  String get weeklyRank;

  /// No description provided for @challengesTitle.
  ///
  /// In en, this message translates to:
  /// **'Today\'s challenges'**
  String get challengesTitle;

  /// No description provided for @challengePlayRounds.
  ///
  /// In en, this message translates to:
  /// **'Play {target} rounds'**
  String challengePlayRounds(int target);

  /// No description provided for @challengeCorrect.
  ///
  /// In en, this message translates to:
  /// **'Get {target} answers right'**
  String challengeCorrect(int target);

  /// No description provided for @challengeCombo.
  ///
  /// In en, this message translates to:
  /// **'Reach a {target} combo'**
  String challengeCombo(int target);

  /// No description provided for @challengeStars.
  ///
  /// In en, this message translates to:
  /// **'Earn a {target}-star round'**
  String challengeStars(int target);

  /// No description provided for @challengeFinishDaily.
  ///
  /// In en, this message translates to:
  /// **'Finish the Daily Puzzle'**
  String get challengeFinishDaily;

  /// No description provided for @challengeReward.
  ///
  /// In en, this message translates to:
  /// **'+{xp} XP'**
  String challengeReward(int xp);

  /// No description provided for @challengeRewardWithRp.
  ///
  /// In en, this message translates to:
  /// **'+{xp} XP · +{rp} RP'**
  String challengeRewardWithRp(int xp, int rp);
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['en'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'en':
      return AppLocalizationsEn();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
