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
  /// **'This account can\'t be used. For help, email {email}.'**
  String accountBanned(String email);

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

  /// No description provided for @waitAMoment.
  ///
  /// In en, this message translates to:
  /// **'Please wait a moment, then try again.'**
  String get waitAMoment;

  /// No description provided for @walletOnHold.
  ///
  /// In en, this message translates to:
  /// **'{rp} RP are on hold while we check your account. This usually takes a day or two.'**
  String walletOnHold(String rp);

  /// No description provided for @walletUnderReview.
  ///
  /// In en, this message translates to:
  /// **'We\'re checking your account. Withdrawals and prizes may take a little longer than usual.'**
  String get walletUnderReview;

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

  /// No description provided for @ageBodyAdultsOnly.
  ///
  /// In en, this message translates to:
  /// **'Only your month and year. Globe Rush is for adults 18+ for now, and your age is never shown to other players.'**
  String get ageBodyAdultsOnly;

  /// No description provided for @ageMinorBodyAdultsOnly.
  ///
  /// In en, this message translates to:
  /// **'Globe Rush is for adults 18+ for now.'**
  String get ageMinorBodyAdultsOnly;

  /// No description provided for @adultsOnlyTitle.
  ///
  /// In en, this message translates to:
  /// **'Globe Rush is for adults 18+ for now'**
  String get adultsOnlyTitle;

  /// No description provided for @adultsOnlyBody.
  ///
  /// In en, this message translates to:
  /// **'Thanks for wanting to play. We hope to welcome younger players later, with a parent\'s or guardian\'s permission. We haven\'t kept your phone number.'**
  String get adultsOnlyBody;

  /// No description provided for @adultsOnlyOk.
  ///
  /// In en, this message translates to:
  /// **'OK'**
  String get adultsOnlyOk;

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

  /// No description provided for @updateOnPlay.
  ///
  /// In en, this message translates to:
  /// **'Update on Google Play'**
  String get updateOnPlay;

  /// No description provided for @storeNotOpened.
  ///
  /// In en, this message translates to:
  /// **'Couldn\'t open Google Play. Please update Globe Rush from the Play Store.'**
  String get storeNotOpened;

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

  /// No description provided for @tabHome.
  ///
  /// In en, this message translates to:
  /// **'Home'**
  String get tabHome;

  /// No description provided for @tabPlay.
  ///
  /// In en, this message translates to:
  /// **'Play'**
  String get tabPlay;

  /// No description provided for @tabRanks.
  ///
  /// In en, this message translates to:
  /// **'Ranks'**
  String get tabRanks;

  /// No description provided for @tabWallet.
  ///
  /// In en, this message translates to:
  /// **'Wallet'**
  String get tabWallet;

  /// No description provided for @profileTitle.
  ///
  /// In en, this message translates to:
  /// **'Profile'**
  String get profileTitle;

  /// No description provided for @greetingMorning.
  ///
  /// In en, this message translates to:
  /// **'Good morning'**
  String get greetingMorning;

  /// No description provided for @greetingAfternoon.
  ///
  /// In en, this message translates to:
  /// **'Good afternoon'**
  String get greetingAfternoon;

  /// No description provided for @greetingEvening.
  ///
  /// In en, this message translates to:
  /// **'Good evening'**
  String get greetingEvening;

  /// No description provided for @levelNumber.
  ///
  /// In en, this message translates to:
  /// **'Level {level}'**
  String levelNumber(int level);

  /// No description provided for @xpToLevel.
  ///
  /// In en, this message translates to:
  /// **'XP to Level {level}'**
  String xpToLevel(int level);

  /// No description provided for @topLevel.
  ///
  /// In en, this message translates to:
  /// **'Top level'**
  String get topLevel;

  /// No description provided for @playFirstRound.
  ///
  /// In en, this message translates to:
  /// **'Play your first round'**
  String get playFirstRound;

  /// No description provided for @rewardPoints.
  ///
  /// In en, this message translates to:
  /// **'Reward Points'**
  String get rewardPoints;

  /// No description provided for @rpAmount.
  ///
  /// In en, this message translates to:
  /// **'{amount} RP'**
  String rpAmount(String amount);

  /// No description provided for @walletLink.
  ///
  /// In en, this message translates to:
  /// **'Wallet ›'**
  String get walletLink;

  /// No description provided for @nigeriaRank.
  ///
  /// In en, this message translates to:
  /// **'Nigeria rank'**
  String get nigeriaRank;

  /// No description provided for @rankToday.
  ///
  /// In en, this message translates to:
  /// **'#{rank} today'**
  String rankToday(String rank);

  /// No description provided for @notRankedYet.
  ///
  /// In en, this message translates to:
  /// **'Not ranked yet'**
  String get notRankedYet;

  /// No description provided for @offlineBanner.
  ///
  /// In en, this message translates to:
  /// **'You\'re offline. Quick Rounds still work and will sync later.'**
  String get offlineBanner;

  /// No description provided for @accountFrozen.
  ///
  /// In en, this message translates to:
  /// **'Your account is under review, so you can\'t earn or withdraw points right now. You can still play.'**
  String get accountFrozen;

  /// No description provided for @pickerIntro.
  ///
  /// In en, this message translates to:
  /// **'60 seconds. Pick a puzzle or let us mix them.'**
  String get pickerIntro;

  /// No description provided for @randomMix.
  ///
  /// In en, this message translates to:
  /// **'Random mix · 60s'**
  String get randomMix;

  /// No description provided for @choosePuzzle.
  ///
  /// In en, this message translates to:
  /// **'Choose a puzzle'**
  String get choosePuzzle;

  /// No description provided for @difficultyAdapts.
  ///
  /// In en, this message translates to:
  /// **'Difficulty adapts to you. Levels rise as you get faster.'**
  String get difficultyAdapts;

  /// No description provided for @roundsCached.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 round saved for offline play} other{{count} rounds saved for offline play}}'**
  String roundsCached(int count);

  /// No description provided for @typeWhatComesNext.
  ///
  /// In en, this message translates to:
  /// **'What Comes Next'**
  String get typeWhatComesNext;

  /// No description provided for @typeWhatComesNextBody.
  ///
  /// In en, this message translates to:
  /// **'Spot the pattern'**
  String get typeWhatComesNextBody;

  /// No description provided for @typeNumberBalance.
  ///
  /// In en, this message translates to:
  /// **'Number Balance'**
  String get typeNumberBalance;

  /// No description provided for @typeNumberBalanceBody.
  ///
  /// In en, this message translates to:
  /// **'Make both sides equal'**
  String get typeNumberBalanceBody;

  /// No description provided for @typeRotateFit.
  ///
  /// In en, this message translates to:
  /// **'Rotate & Fit'**
  String get typeRotateFit;

  /// No description provided for @typeRotateFitBody.
  ///
  /// In en, this message translates to:
  /// **'Turn the shape to fit'**
  String get typeRotateFitBody;

  /// No description provided for @bestScore.
  ///
  /// In en, this message translates to:
  /// **'Best {score}'**
  String bestScore(String score);

  /// No description provided for @practiceTitle.
  ///
  /// In en, this message translates to:
  /// **'Practice'**
  String get practiceTitle;

  /// No description provided for @practiceBody.
  ///
  /// In en, this message translates to:
  /// **'No timer and no scores. Nothing is counted.'**
  String get practiceBody;

  /// No description provided for @pendingReady.
  ///
  /// In en, this message translates to:
  /// **'{amount} RP pending · ready in {hours} h'**
  String pendingReady(String amount, int hours);

  /// No description provided for @walletInfo.
  ///
  /// In en, this message translates to:
  /// **'Points come from play, streaks, sponsored prizes and optional offers, never from watching ads. Rates differ by country; minimum payout and daily caps apply.'**
  String get walletInfo;

  /// No description provided for @tutorialStep.
  ///
  /// In en, this message translates to:
  /// **'HOW TO PLAY · {step} OF {total}'**
  String tutorialStep(int step, int total);

  /// No description provided for @tutorialTitle1.
  ///
  /// In en, this message translates to:
  /// **'Find what comes next'**
  String get tutorialTitle1;

  /// No description provided for @tutorialBody1.
  ///
  /// In en, this message translates to:
  /// **'Every puzzle is shapes and numbers. No reading needed.'**
  String get tutorialBody1;

  /// No description provided for @tutorialNote1.
  ///
  /// In en, this message translates to:
  /// **'Tap the piece that continues the pattern'**
  String get tutorialNote1;

  /// No description provided for @tutorialTitle2.
  ///
  /// In en, this message translates to:
  /// **'Make both sides equal'**
  String get tutorialTitle2;

  /// No description provided for @tutorialBody2.
  ///
  /// In en, this message translates to:
  /// **'Fill the empty space so the two sides balance.'**
  String get tutorialBody2;

  /// No description provided for @tutorialNote2.
  ///
  /// In en, this message translates to:
  /// **'Tap the number that balances the sides'**
  String get tutorialNote2;

  /// No description provided for @tutorialTitle3.
  ///
  /// In en, this message translates to:
  /// **'Turn the shape to fit'**
  String get tutorialTitle3;

  /// No description provided for @tutorialBody3.
  ///
  /// In en, this message translates to:
  /// **'Find the piece that fills the gap. Turn it if you need to.'**
  String get tutorialBody3;

  /// No description provided for @tutorialNote3.
  ///
  /// In en, this message translates to:
  /// **'Tap the piece that fits the gap'**
  String get tutorialNote3;

  /// No description provided for @next.
  ///
  /// In en, this message translates to:
  /// **'Next'**
  String get next;

  /// No description provided for @skip.
  ///
  /// In en, this message translates to:
  /// **'Skip'**
  String get skip;

  /// No description provided for @startPlaying.
  ///
  /// In en, this message translates to:
  /// **'Start playing'**
  String get startPlaying;

  /// No description provided for @comfort.
  ///
  /// In en, this message translates to:
  /// **'Comfort'**
  String get comfort;

  /// No description provided for @account.
  ///
  /// In en, this message translates to:
  /// **'Account'**
  String get account;

  /// No description provided for @largeText.
  ///
  /// In en, this message translates to:
  /// **'Large text'**
  String get largeText;

  /// No description provided for @largeTextBody.
  ///
  /// In en, this message translates to:
  /// **'Bigger words and buttons'**
  String get largeTextBody;

  /// No description provided for @calmMode.
  ///
  /// In en, this message translates to:
  /// **'Calm mode'**
  String get calmMode;

  /// No description provided for @calmModeBody.
  ///
  /// In en, this message translates to:
  /// **'Practice without a timer, fewer ads'**
  String get calmModeBody;

  /// No description provided for @soundEffects.
  ///
  /// In en, this message translates to:
  /// **'Sound effects'**
  String get soundEffects;

  /// No description provided for @music.
  ///
  /// In en, this message translates to:
  /// **'Music'**
  String get music;

  /// No description provided for @vibration.
  ///
  /// In en, this message translates to:
  /// **'Vibration'**
  String get vibration;

  /// No description provided for @replayTutorial.
  ///
  /// In en, this message translates to:
  /// **'Replay tutorial'**
  String get replayTutorial;

  /// No description provided for @language.
  ///
  /// In en, this message translates to:
  /// **'Language'**
  String get language;

  /// No description provided for @languageEnglish.
  ///
  /// In en, this message translates to:
  /// **'English (more languages later)'**
  String get languageEnglish;

  /// No description provided for @avatarsBadges.
  ///
  /// In en, this message translates to:
  /// **'Avatars and badges'**
  String get avatarsBadges;

  /// No description provided for @privacyData.
  ///
  /// In en, this message translates to:
  /// **'Privacy and data'**
  String get privacyData;

  /// No description provided for @helpFaq.
  ///
  /// In en, this message translates to:
  /// **'Help and FAQ'**
  String get helpFaq;

  /// No description provided for @comingSoon.
  ///
  /// In en, this message translates to:
  /// **'Coming soon'**
  String get comingSoon;

  /// No description provided for @helpIntro.
  ///
  /// In en, this message translates to:
  /// **'Quick answers to common questions. Tap a question to see the answer.'**
  String get helpIntro;

  /// No description provided for @helpSectionMoney.
  ///
  /// In en, this message translates to:
  /// **'Points and cash'**
  String get helpSectionMoney;

  /// No description provided for @helpSectionPlay.
  ///
  /// In en, this message translates to:
  /// **'Playing'**
  String get helpSectionPlay;

  /// No description provided for @helpSectionContact.
  ///
  /// In en, this message translates to:
  /// **'Still need help?'**
  String get helpSectionContact;

  /// No description provided for @faqEarnQ.
  ///
  /// In en, this message translates to:
  /// **'How do I earn Reward Points?'**
  String get faqEarnQ;

  /// No description provided for @faqEarnA.
  ///
  /// In en, this message translates to:
  /// **'You earn a few RP from rounds, streaks and challenges, up to {cap} RP a day. Prize pool wins are extra and don\'t count toward this limit.'**
  String faqEarnA(int cap);

  /// No description provided for @faqEarnANoCap.
  ///
  /// In en, this message translates to:
  /// **'You earn a few RP from rounds, streaks and challenges, up to a daily limit. Prize pool wins are extra and don\'t count toward this limit.'**
  String get faqEarnANoCap;

  /// No description provided for @faqPendingQ.
  ///
  /// In en, this message translates to:
  /// **'Why are my points pending?'**
  String get faqPendingQ;

  /// No description provided for @faqPendingA.
  ///
  /// In en, this message translates to:
  /// **'New RP waits {hours} hours while we check it, then you can withdraw it. Your very first withdrawal also waits {firstHours} hours. This keeps everyone\'s points safe.'**
  String faqPendingA(int hours, int firstHours);

  /// No description provided for @faqPendingANoHours.
  ///
  /// In en, this message translates to:
  /// **'New RP waits a short time while we check it, then you can withdraw it. Your very first withdrawal waits a little longer. This keeps everyone\'s points safe.'**
  String get faqPendingANoHours;

  /// No description provided for @faqVideosQ.
  ///
  /// In en, this message translates to:
  /// **'Do videos give me points?'**
  String get faqVideosQ;

  /// No description provided for @faqVideosA.
  ///
  /// In en, this message translates to:
  /// **'No. Watching a video gives you a boost, like +10 seconds or a hint, or a new look. A round where you use a boost earns XP, not RP, and doesn\'t count for prizes.'**
  String get faqVideosA;

  /// No description provided for @faqCashOutQ.
  ///
  /// In en, this message translates to:
  /// **'How do I cash out?'**
  String get faqCashOutQ;

  /// No description provided for @faqCashOutA.
  ///
  /// In en, this message translates to:
  /// **'Open Wallet and tap Cash out. You can get a bank transfer (OPay and PalmPay count as banks) or airtime. Airtime only goes to the phone number you signed up with. Bank transfer has a higher minimum.'**
  String get faqCashOutA;

  /// No description provided for @faqMinimumQ.
  ///
  /// In en, this message translates to:
  /// **'What is the smallest amount I can withdraw?'**
  String get faqMinimumQ;

  /// No description provided for @faqMinimumA.
  ///
  /// In en, this message translates to:
  /// **'₦{airtime} for airtime and ₦{bank} for a bank transfer. Bank transfers have a higher minimum because of the bank\'s charges; we pay the airtime charges for you.'**
  String faqMinimumA(String airtime, String bank);

  /// No description provided for @faqMinimumANotSet.
  ///
  /// In en, this message translates to:
  /// **'The minimum amounts will show here before withdrawals start. Bank transfers will have a higher minimum than airtime.'**
  String get faqMinimumANotSet;

  /// No description provided for @faqWithdrawTimeQ.
  ///
  /// In en, this message translates to:
  /// **'How long does a withdrawal take?'**
  String get faqWithdrawTimeQ;

  /// No description provided for @faqWithdrawTimeA.
  ///
  /// In en, this message translates to:
  /// **'Every withdrawal is checked for safety first, usually within 24 hours (your very first one waits a little longer). After that, airtime usually arrives within minutes and bank transfers within a day. You can follow each step in Wallet.'**
  String get faqWithdrawTimeA;

  /// No description provided for @faqReturnedQ.
  ///
  /// In en, this message translates to:
  /// **'My withdrawal was returned. What now?'**
  String get faqReturnedQ;

  /// No description provided for @faqReturnedA.
  ///
  /// In en, this message translates to:
  /// **'If a payment can\'t be completed, your RP goes back to your wallet by itself. Check your account details and try again.'**
  String get faqReturnedA;

  /// No description provided for @faqRatesQ.
  ///
  /// In en, this message translates to:
  /// **'Why is RP worth different amounts in other countries?'**
  String get faqRatesQ;

  /// No description provided for @faqRatesA.
  ///
  /// In en, this message translates to:
  /// **'What RP is worth follows what advertisers pay in each country, so it can be very different from place to place, sometimes ten times different. Your wallet always shows what your RP is worth in naira.'**
  String get faqRatesA;

  /// No description provided for @faqReviewQ.
  ///
  /// In en, this message translates to:
  /// **'My account is being reviewed. What does that mean?'**
  String get faqReviewQ;

  /// No description provided for @faqReviewA.
  ///
  /// In en, this message translates to:
  /// **'Sometimes we take a closer look at an account to keep things fair for everyone. You can keep playing and earning XP. A person checks, usually within a day or two, and then everything carries on as normal.'**
  String get faqReviewA;

  /// No description provided for @faqOfflineQ.
  ///
  /// In en, this message translates to:
  /// **'Can I play without internet?'**
  String get faqOfflineQ;

  /// No description provided for @faqOfflineA.
  ///
  /// In en, this message translates to:
  /// **'Yes. Quick Rounds work offline. Your XP shows straight away, and anything else is added once you\'re back online and your rounds are checked. Offline rounds don\'t count for prizes.'**
  String get faqOfflineA;

  /// No description provided for @faqDailyQ.
  ///
  /// In en, this message translates to:
  /// **'What is the Daily Puzzle?'**
  String get faqDailyQ;

  /// No description provided for @faqDailyA.
  ///
  /// In en, this message translates to:
  /// **'One puzzle for everyone in the world, new every day at 1:00 am Nigeria time. You get one scored try, and the fastest correct answers rank highest.'**
  String get faqDailyA;

  /// No description provided for @faqAgeQ.
  ///
  /// In en, this message translates to:
  /// **'Who can play?'**
  String get faqAgeQ;

  /// No description provided for @faqAgeA.
  ///
  /// In en, this message translates to:
  /// **'Globe Rush is for adults aged 18 and over for now. Cash rewards and prizes are for adults only.'**
  String get faqAgeA;

  /// No description provided for @faqComfortQ.
  ///
  /// In en, this message translates to:
  /// **'Can I make the game easier to read or calmer?'**
  String get faqComfortQ;

  /// No description provided for @faqComfortA.
  ///
  /// In en, this message translates to:
  /// **'Yes. In Profile, turn on Large text for bigger words and buttons, or Calm mode to practise without a timer, with softer effects and fewer ads.'**
  String get faqComfortA;

  /// No description provided for @faqReportQ.
  ///
  /// In en, this message translates to:
  /// **'How do I report a problem?'**
  String get faqReportQ;

  /// No description provided for @faqReportA.
  ///
  /// In en, this message translates to:
  /// **'Email us at the address below. Tell us the last 4 digits of your phone number and what happened; a screenshot helps. We will never ask for your PIN, password or SMS code.'**
  String get faqReportA;

  /// No description provided for @helpContactBody.
  ///
  /// In en, this message translates to:
  /// **'Email us and we\'ll reply as soon as we can. Tell us the last 4 digits of your phone number so we can find your account.'**
  String get helpContactBody;

  /// No description provided for @copyEmail.
  ///
  /// In en, this message translates to:
  /// **'Copy email address'**
  String get copyEmail;

  /// No description provided for @emailCopied.
  ///
  /// In en, this message translates to:
  /// **'Email address copied'**
  String get emailCopied;

  /// No description provided for @copyWhatsapp.
  ///
  /// In en, this message translates to:
  /// **'Copy WhatsApp number'**
  String get copyWhatsapp;

  /// No description provided for @numberCopied.
  ///
  /// In en, this message translates to:
  /// **'Number copied'**
  String get numberCopied;

  /// No description provided for @helpNeverAsk.
  ///
  /// In en, this message translates to:
  /// **'We will never ask for your PIN, password or SMS code. Never share them with anyone.'**
  String get helpNeverAsk;

  /// No description provided for @helpLink.
  ///
  /// In en, this message translates to:
  /// **'Questions? See Help and FAQ'**
  String get helpLink;

  /// No description provided for @privacyIntro.
  ///
  /// In en, this message translates to:
  /// **'A short, plain summary of what Globe Rush keeps about you, and why.'**
  String get privacyIntro;

  /// No description provided for @privacyKeepTitle.
  ///
  /// In en, this message translates to:
  /// **'What we keep'**
  String get privacyKeepTitle;

  /// No description provided for @privacyPhoneTitle.
  ///
  /// In en, this message translates to:
  /// **'Your phone number'**
  String get privacyPhoneTitle;

  /// No description provided for @privacyPhoneBody.
  ///
  /// In en, this message translates to:
  /// **'To sign you in with a code by SMS, and to send airtime only to you.'**
  String get privacyPhoneBody;

  /// No description provided for @privacyAgeTitle.
  ///
  /// In en, this message translates to:
  /// **'Your age'**
  String get privacyAgeTitle;

  /// No description provided for @privacyAgeBody.
  ///
  /// In en, this message translates to:
  /// **'Only your birth month and year, to check you are 18 or over. If you are under 18, we close the new account and don\'t keep your phone number.'**
  String get privacyAgeBody;

  /// No description provided for @privacyPlayTitle.
  ///
  /// In en, this message translates to:
  /// **'How you play'**
  String get privacyPlayTitle;

  /// No description provided for @privacyPlayBody.
  ///
  /// In en, this message translates to:
  /// **'Your rounds, answers and timings, so our server can score them and keep the game fair.'**
  String get privacyPlayBody;

  /// No description provided for @privacyChecksTitle.
  ///
  /// In en, this message translates to:
  /// **'Fair-play checks'**
  String get privacyChecksTitle;

  /// No description provided for @privacyChecksBody.
  ///
  /// In en, this message translates to:
  /// **'A scrambled code for your phone and for your internet address, so one person can\'t run many accounts. Address codes are deleted after {days} days.'**
  String privacyChecksBody(int days);

  /// No description provided for @privacyChecksBodyNoDays.
  ///
  /// In en, this message translates to:
  /// **'A scrambled code for your phone and for your internet address, so one person can\'t run many accounts. Address codes are deleted after a short time.'**
  String get privacyChecksBodyNoDays;

  /// No description provided for @privacyPayoutTitle.
  ///
  /// In en, this message translates to:
  /// **'Payout details'**
  String get privacyPayoutTitle;

  /// No description provided for @privacyPayoutBody.
  ///
  /// In en, this message translates to:
  /// **'Only when you add a bank account. We check the account name with your bank, and the app shows only the last 4 digits.'**
  String get privacyPayoutBody;

  /// No description provided for @privacyEventsTitle.
  ///
  /// In en, this message translates to:
  /// **'Simple counts'**
  String get privacyEventsTitle;

  /// No description provided for @privacyEventsBody.
  ///
  /// In en, this message translates to:
  /// **'A few events, like \"round finished\", sent only to our own server, with no names or phone numbers. We use no other analytics companies.'**
  String get privacyEventsBody;

  /// No description provided for @privacyCrashTitle.
  ///
  /// In en, this message translates to:
  /// **'Crash reports'**
  String get privacyCrashTitle;

  /// No description provided for @privacyCrashBody.
  ///
  /// In en, this message translates to:
  /// **'If the app crashes after you sign in, a report with your phone model and what went wrong goes to Google Firebase Crashlytics, with no name or phone number, so we can fix it.'**
  String get privacyCrashBody;

  /// No description provided for @privacyAdsTitle.
  ///
  /// In en, this message translates to:
  /// **'Ads'**
  String get privacyAdsTitle;

  /// No description provided for @privacyAdsBody.
  ///
  /// In en, this message translates to:
  /// **'Google AdMob shows the ads and may use your phone\'s advertising ID to choose them. Watching ads never earns points or cash.'**
  String get privacyAdsBody;

  /// No description provided for @privacyNeverTitle.
  ///
  /// In en, this message translates to:
  /// **'What we never do'**
  String get privacyNeverTitle;

  /// No description provided for @privacyNeverSell.
  ///
  /// In en, this message translates to:
  /// **'We never sell your data.'**
  String get privacyNeverSell;

  /// No description provided for @privacyNeverPermissions.
  ///
  /// In en, this message translates to:
  /// **'We never ask for your contacts, photos, camera, microphone or location.'**
  String get privacyNeverPermissions;

  /// No description provided for @privacyNeverShare.
  ///
  /// In en, this message translates to:
  /// **'We never show your phone number to other players. Leaderboards show only the name you choose.'**
  String get privacyNeverShare;

  /// No description provided for @privacyChoicesTitle.
  ///
  /// In en, this message translates to:
  /// **'Your choices'**
  String get privacyChoicesTitle;

  /// No description provided for @privacyCopyTitle.
  ///
  /// In en, this message translates to:
  /// **'A copy of your data'**
  String get privacyCopyTitle;

  /// No description provided for @privacyCopyBody.
  ///
  /// In en, this message translates to:
  /// **'Email us to ask for a copy of your data, or to correct it.'**
  String get privacyCopyBody;

  /// No description provided for @privacyDeleteTitle.
  ///
  /// In en, this message translates to:
  /// **'Delete your account'**
  String get privacyDeleteTitle;

  /// No description provided for @privacyDeleteBody.
  ///
  /// In en, this message translates to:
  /// **'This removes your name and phone number. Records of points and payments are kept without them, as the law requires.'**
  String get privacyDeleteBody;

  /// No description provided for @privacyDraftNote.
  ///
  /// In en, this message translates to:
  /// **'This is a short summary. The full Privacy Policy will be added here before launch.'**
  String get privacyDraftNote;

  /// No description provided for @verifyIdentityTitle.
  ///
  /// In en, this message translates to:
  /// **'Verify identity'**
  String get verifyIdentityTitle;

  /// No description provided for @idWhy.
  ///
  /// In en, this message translates to:
  /// **'Withdrawals of ₦{amount} or more need one extra check of your identity, to keep your money safe.'**
  String idWhy(String amount);

  /// No description provided for @idWhyNoAmount.
  ///
  /// In en, this message translates to:
  /// **'Larger withdrawals need one extra check of your identity, to keep your money safe.'**
  String get idWhyNoAmount;

  /// No description provided for @idNotReadyTitle.
  ///
  /// In en, this message translates to:
  /// **'This check isn\'t ready yet'**
  String get idNotReadyTitle;

  /// No description provided for @idNotReadyBody.
  ///
  /// In en, this message translates to:
  /// **'We\'re still setting it up. You can withdraw a smaller amount now.'**
  String get idNotReadyBody;

  /// No description provided for @idSmallerAmount.
  ///
  /// In en, this message translates to:
  /// **'Withdraw a smaller amount'**
  String get idSmallerAmount;

  /// No description provided for @idTypeLabel.
  ///
  /// In en, this message translates to:
  /// **'Check with'**
  String get idTypeLabel;

  /// No description provided for @idTypeBvn.
  ///
  /// In en, this message translates to:
  /// **'BVN'**
  String get idTypeBvn;

  /// No description provided for @idTypeNin.
  ///
  /// In en, this message translates to:
  /// **'NIN'**
  String get idTypeNin;

  /// No description provided for @idNumberBvn.
  ///
  /// In en, this message translates to:
  /// **'Your 11-digit BVN'**
  String get idNumberBvn;

  /// No description provided for @idNumberNin.
  ///
  /// In en, this message translates to:
  /// **'Your 11-digit NIN'**
  String get idNumberNin;

  /// No description provided for @idPrivacyNote.
  ///
  /// In en, this message translates to:
  /// **'We send this number only to the checking service, once. We never keep it.'**
  String get idPrivacyNote;

  /// No description provided for @idCheckButton.
  ///
  /// In en, this message translates to:
  /// **'Check my identity'**
  String get idCheckButton;

  /// No description provided for @idChecking.
  ///
  /// In en, this message translates to:
  /// **'Checking'**
  String get idChecking;

  /// No description provided for @idFailedBody.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t confirm your details. Check the number and that your bank name matches, then try again. If it still doesn\'t work, contact support.'**
  String get idFailedBody;

  /// No description provided for @idCheckTryLater.
  ///
  /// In en, this message translates to:
  /// **'The check didn\'t finish. Please try again in a few minutes.'**
  String get idCheckTryLater;

  /// No description provided for @idPassedTitle.
  ///
  /// In en, this message translates to:
  /// **'You\'re verified'**
  String get idPassedTitle;

  /// No description provided for @idPassedBody.
  ///
  /// In en, this message translates to:
  /// **'Thanks. You can now make larger withdrawals.'**
  String get idPassedBody;

  /// No description provided for @idBackToWithdraw.
  ///
  /// In en, this message translates to:
  /// **'Back to withdraw'**
  String get idBackToWithdraw;

  /// No description provided for @idPendingTitle.
  ///
  /// In en, this message translates to:
  /// **'We\'re checking'**
  String get idPendingTitle;

  /// No description provided for @idPendingBody.
  ///
  /// In en, this message translates to:
  /// **'This can take a few minutes. Come back to withdraw once it\'s done.'**
  String get idPendingBody;

  /// No description provided for @shareTitle.
  ///
  /// In en, this message translates to:
  /// **'Globe Rush #{number}'**
  String shareTitle(int number);

  /// No description provided for @pendingSoon.
  ///
  /// In en, this message translates to:
  /// **'{rp} RP pending · ready soon'**
  String pendingSoon(String rp);

  /// No description provided for @walletSavedAt.
  ///
  /// In en, this message translates to:
  /// **'Saved {time}. Pull down to refresh when you\'re back online.'**
  String walletSavedAt(String time);

  /// No description provided for @withdrawOffline.
  ///
  /// In en, this message translates to:
  /// **'You\'re offline. Connect to the internet to withdraw.'**
  String get withdrawOffline;

  /// No description provided for @walletEmpty.
  ///
  /// In en, this message translates to:
  /// **'No points yet. Play rounds, keep your streak and win prizes to earn points.'**
  String get walletEmpty;

  /// No description provided for @capReached.
  ///
  /// In en, this message translates to:
  /// **'You\'ve reached today\'s limit. Prize wins still count, and the limit resets at midnight.'**
  String get capReached;

  /// No description provided for @boardLastUpdated.
  ///
  /// In en, this message translates to:
  /// **'You\'re offline. Last updated {time}.'**
  String boardLastUpdated(String time);

  /// No description provided for @prizePoolLineStarts.
  ///
  /// In en, this message translates to:
  /// **'{sponsor} · {total} RP · starts {date}'**
  String prizePoolLineStarts(String sponsor, String total, String date);

  /// No description provided for @prizeNotStarted.
  ///
  /// In en, this message translates to:
  /// **'This prize starts {date}. Play then to get a place.'**
  String prizeNotStarted(String date);

  /// No description provided for @signOut.
  ///
  /// In en, this message translates to:
  /// **'Sign out'**
  String get signOut;

  /// No description provided for @signOutLoss.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{1 saved round hasn\'t uploaded yet and will be lost if you sign out.} other{{count} saved rounds haven\'t uploaded yet and will be lost if you sign out.}}'**
  String signOutLoss(int count);

  /// No description provided for @signOutAnyway.
  ///
  /// In en, this message translates to:
  /// **'Sign out anyway'**
  String get signOutAnyway;

  /// No description provided for @keepPlaying.
  ///
  /// In en, this message translates to:
  /// **'Stay signed in'**
  String get keepPlaying;

  /// No description provided for @levelProgress.
  ///
  /// In en, this message translates to:
  /// **'Level {level} · {into} / {next} XP'**
  String levelProgress(int level, String into, String next);

  /// No description provided for @ageAdultChip.
  ///
  /// In en, this message translates to:
  /// **'18+ · cash rewards on'**
  String get ageAdultChip;

  /// No description provided for @ageMinorChip.
  ///
  /// In en, this message translates to:
  /// **'Under 18 · XP only'**
  String get ageMinorChip;

  /// No description provided for @statDayStreak.
  ///
  /// In en, this message translates to:
  /// **'Day streak'**
  String get statDayStreak;

  /// No description provided for @statBestStreak.
  ///
  /// In en, this message translates to:
  /// **'Best streak'**
  String get statBestStreak;

  /// No description provided for @statRounds.
  ///
  /// In en, this message translates to:
  /// **'Rounds'**
  String get statRounds;

  /// No description provided for @versionLine.
  ///
  /// In en, this message translates to:
  /// **'Globe Rush v{version} · Phone ends {last4}'**
  String versionLine(String version, String last4);

  /// No description provided for @versionOnly.
  ///
  /// In en, this message translates to:
  /// **'Globe Rush v{version}'**
  String versionOnly(String version);

  /// No description provided for @editName.
  ///
  /// In en, this message translates to:
  /// **'Change your name'**
  String get editName;

  /// No description provided for @save.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get save;

  /// No description provided for @nameRules.
  ///
  /// In en, this message translates to:
  /// **'3 to 20 letters, numbers, spaces, dots or underscores. Shown on leaderboards.'**
  String get nameRules;

  /// No description provided for @nameNotAllowed.
  ///
  /// In en, this message translates to:
  /// **'That name can\'t be used. Try another, without long numbers.'**
  String get nameNotAllowed;

  /// No description provided for @noThanks.
  ///
  /// In en, this message translates to:
  /// **'No thanks'**
  String get noThanks;

  /// No description provided for @gameOverTitle.
  ///
  /// In en, this message translates to:
  /// **'Out of lives'**
  String get gameOverTitle;

  /// No description provided for @gameOverBody.
  ///
  /// In en, this message translates to:
  /// **'Watch a short video for +{lives} lives. Your points so far still count; the rest of this round earns XP only.'**
  String gameOverBody(int lives);

  /// No description provided for @watchForLives.
  ///
  /// In en, this message translates to:
  /// **'Watch video · +{lives} lives'**
  String watchForLives(int lives);

  /// No description provided for @gameOverOffline.
  ///
  /// In en, this message translates to:
  /// **'You\'re offline, so this round ends here.'**
  String get gameOverOffline;

  /// No description provided for @gameOverUsed.
  ///
  /// In en, this message translates to:
  /// **'You\'ve used this round\'s extra lives.'**
  String get gameOverUsed;

  /// No description provided for @seeResult.
  ///
  /// In en, this message translates to:
  /// **'See result'**
  String get seeResult;

  /// No description provided for @videoNone.
  ///
  /// In en, this message translates to:
  /// **'No video right now. Try again later.'**
  String get videoNone;

  /// No description provided for @videoLimit.
  ///
  /// In en, this message translates to:
  /// **'You\'ve used today\'s videos. More tomorrow.'**
  String get videoLimit;

  /// No description provided for @videoNotGranted.
  ///
  /// In en, this message translates to:
  /// **'The video didn\'t finish, so nothing was added.'**
  String get videoNotGranted;

  /// No description provided for @videoOnItsWay.
  ///
  /// In en, this message translates to:
  /// **'Your reward is on its way. This can take a few seconds.'**
  String get videoOnItsWay;

  /// No description provided for @checkAgain.
  ///
  /// In en, this message translates to:
  /// **'Check again'**
  String get checkAgain;

  /// No description provided for @watchVideo.
  ///
  /// In en, this message translates to:
  /// **'Watch video'**
  String get watchVideo;

  /// No description provided for @loadingVideo.
  ///
  /// In en, this message translates to:
  /// **'Loading video…'**
  String get loadingVideo;

  /// No description provided for @livesLeft.
  ///
  /// In en, this message translates to:
  /// **'{count} lives left'**
  String livesLeft(int count);

  /// No description provided for @useHint.
  ///
  /// In en, this message translates to:
  /// **'Use a hint'**
  String get useHint;

  /// No description provided for @boostCardTitle.
  ///
  /// In en, this message translates to:
  /// **'Watch a video for +10 seconds'**
  String get boostCardTitle;

  /// No description provided for @boostCardBody.
  ///
  /// In en, this message translates to:
  /// **'Optional · a boosted round earns XP only, no prize rank'**
  String get boostCardBody;

  /// No description provided for @boostReadyTitle.
  ///
  /// In en, this message translates to:
  /// **'+10 seconds ready'**
  String get boostReadyTitle;

  /// No description provided for @boostReadyBody.
  ///
  /// In en, this message translates to:
  /// **'Used on your next round · XP only, no prize rank'**
  String get boostReadyBody;

  /// No description provided for @boostPlusTitle.
  ///
  /// In en, this message translates to:
  /// **'+10 seconds'**
  String get boostPlusTitle;

  /// No description provided for @boostPlusBody.
  ///
  /// In en, this message translates to:
  /// **'Your next round lasts 70 seconds instead of 60.'**
  String get boostPlusBody;

  /// No description provided for @boostHintTitle.
  ///
  /// In en, this message translates to:
  /// **'A hint'**
  String get boostHintTitle;

  /// No description provided for @boostHintBody.
  ///
  /// In en, this message translates to:
  /// **'Light up the right answer once in your next round.'**
  String get boostHintBody;

  /// No description provided for @boostStreakTitle.
  ///
  /// In en, this message translates to:
  /// **'Keep your {days}-day streak'**
  String boostStreakTitle(int days);

  /// No description provided for @boostStreakBody.
  ///
  /// In en, this message translates to:
  /// **'You missed yesterday. Watch a short video to keep your streak. The saved day adds nothing and earns no points.'**
  String get boostStreakBody;

  /// No description provided for @boostRule.
  ///
  /// In en, this message translates to:
  /// **'Optional. Boosted rounds earn XP only: no Reward Points and no prize rank.'**
  String get boostRule;

  /// No description provided for @videosLeft.
  ///
  /// In en, this message translates to:
  /// **'{count} videos left today'**
  String videosLeft(int count);

  /// No description provided for @boostsTitle.
  ///
  /// In en, this message translates to:
  /// **'Boosts'**
  String get boostsTitle;

  /// No description provided for @getBoost.
  ///
  /// In en, this message translates to:
  /// **'Get a boost'**
  String get getBoost;

  /// No description provided for @chipPlusSeconds.
  ///
  /// In en, this message translates to:
  /// **'+10 s ×{count}'**
  String chipPlusSeconds(int count);

  /// No description provided for @chipHint.
  ///
  /// In en, this message translates to:
  /// **'Hint ×{count}'**
  String chipHint(int count);

  /// No description provided for @streakSaveCardBody.
  ///
  /// In en, this message translates to:
  /// **'You missed yesterday. Watch a video to keep it.'**
  String get streakSaveCardBody;

  /// No description provided for @streakKept.
  ///
  /// In en, this message translates to:
  /// **'Streak kept!'**
  String get streakKept;

  /// No description provided for @boostGone.
  ///
  /// In en, this message translates to:
  /// **'That boost isn\'t available any more.'**
  String get boostGone;

  /// No description provided for @walletAvailableToWithdraw.
  ///
  /// In en, this message translates to:
  /// **'Available to withdraw'**
  String get walletAvailableToWithdraw;

  /// No description provided for @nairaValue.
  ///
  /// In en, this message translates to:
  /// **'≈ ₦{value}'**
  String nairaValue(String value);

  /// No description provided for @nairaRateTbd.
  ///
  /// In en, this message translates to:
  /// **'Naira value shows once the Nigeria rate is set'**
  String get nairaRateTbd;

  /// No description provided for @withdraw.
  ///
  /// In en, this message translates to:
  /// **'Withdraw'**
  String get withdraw;

  /// No description provided for @payoutsNotYet.
  ///
  /// In en, this message translates to:
  /// **'Withdrawals open once the Nigeria rate is set.'**
  String get payoutsNotYet;

  /// No description provided for @todayRp.
  ///
  /// In en, this message translates to:
  /// **'Today: {earned} of {cap} RP'**
  String todayRp(String earned, String cap);

  /// No description provided for @todayRpNote.
  ///
  /// In en, this message translates to:
  /// **'Play, streaks and challenges add up to {cap} RP a day. Prizes and invites don\'t count.'**
  String todayRpNote(String cap);

  /// No description provided for @nextPayout.
  ///
  /// In en, this message translates to:
  /// **'Next payout: {date}'**
  String nextPayout(String date);

  /// No description provided for @sponsorPrizes.
  ///
  /// In en, this message translates to:
  /// **'Sponsor prizes'**
  String get sponsorPrizes;

  /// No description provided for @prizePoolLine.
  ///
  /// In en, this message translates to:
  /// **'{sponsor} · {total} RP · ends {date}'**
  String prizePoolLine(String sponsor, String total, String date);

  /// No description provided for @recentActivity.
  ///
  /// In en, this message translates to:
  /// **'Recent activity'**
  String get recentActivity;

  /// No description provided for @noActivity.
  ///
  /// In en, this message translates to:
  /// **'Your points will show here.'**
  String get noActivity;

  /// No description provided for @activityRound.
  ///
  /// In en, this message translates to:
  /// **'Quick Round'**
  String get activityRound;

  /// No description provided for @activityStreak.
  ///
  /// In en, this message translates to:
  /// **'Streak bonus'**
  String get activityStreak;

  /// No description provided for @activityChallenge.
  ///
  /// In en, this message translates to:
  /// **'Daily challenge'**
  String get activityChallenge;

  /// No description provided for @activityPrize.
  ///
  /// In en, this message translates to:
  /// **'Prize'**
  String get activityPrize;

  /// No description provided for @activityReferral.
  ///
  /// In en, this message translates to:
  /// **'Invite reward'**
  String get activityReferral;

  /// No description provided for @activityReversal.
  ///
  /// In en, this message translates to:
  /// **'Returned to your wallet'**
  String get activityReversal;

  /// No description provided for @activityAdjustment.
  ///
  /// In en, this message translates to:
  /// **'Correction'**
  String get activityAdjustment;

  /// No description provided for @activitySponsor.
  ///
  /// In en, this message translates to:
  /// **'Sponsor video'**
  String get activitySponsor;

  /// No description provided for @activityOffer.
  ///
  /// In en, this message translates to:
  /// **'Offer'**
  String get activityOffer;

  /// No description provided for @activityPending.
  ///
  /// In en, this message translates to:
  /// **'{time} · pending'**
  String activityPending(String time);

  /// No description provided for @statusInReview.
  ///
  /// In en, this message translates to:
  /// **'In review'**
  String get statusInReview;

  /// No description provided for @statusPaid.
  ///
  /// In en, this message translates to:
  /// **'Paid'**
  String get statusPaid;

  /// No description provided for @statusFailed.
  ///
  /// In en, this message translates to:
  /// **'Failed'**
  String get statusFailed;

  /// No description provided for @statusSent.
  ///
  /// In en, this message translates to:
  /// **'Sent'**
  String get statusSent;

  /// No description provided for @statusCancelled.
  ///
  /// In en, this message translates to:
  /// **'Cancelled'**
  String get statusCancelled;

  /// No description provided for @statusRejected.
  ///
  /// In en, this message translates to:
  /// **'Not approved'**
  String get statusRejected;

  /// No description provided for @inviteFriends.
  ///
  /// In en, this message translates to:
  /// **'Invite friends'**
  String get inviteFriends;

  /// No description provided for @inviteFriendsBody.
  ///
  /// In en, this message translates to:
  /// **'Earn ₦{amount} for each friend who plays on {days} days'**
  String inviteFriendsBody(String amount, int days);

  /// No description provided for @sendTo.
  ///
  /// In en, this message translates to:
  /// **'Send to'**
  String get sendTo;

  /// No description provided for @airtime.
  ///
  /// In en, this message translates to:
  /// **'Airtime'**
  String get airtime;

  /// No description provided for @airtimeBody.
  ///
  /// In en, this message translates to:
  /// **'Your verified number only · fastest'**
  String get airtimeBody;

  /// No description provided for @bankTransfer.
  ///
  /// In en, this message translates to:
  /// **'Bank transfer'**
  String get bankTransfer;

  /// No description provided for @bankBody.
  ///
  /// In en, this message translates to:
  /// **'Any Nigerian bank, incl. OPay and PalmPay'**
  String get bankBody;

  /// No description provided for @amountLabel.
  ///
  /// In en, this message translates to:
  /// **'Amount'**
  String get amountLabel;

  /// No description provided for @allAmount.
  ///
  /// In en, this message translates to:
  /// **'All · {amount}'**
  String allAmount(String amount);

  /// No description provided for @youReceive.
  ///
  /// In en, this message translates to:
  /// **'You receive'**
  String get youReceive;

  /// No description provided for @fee.
  ///
  /// In en, this message translates to:
  /// **'Fee'**
  String get fee;

  /// No description provided for @feeFree.
  ///
  /// In en, this message translates to:
  /// **'Free'**
  String get feeFree;

  /// No description provided for @toLabel.
  ///
  /// In en, this message translates to:
  /// **'To'**
  String get toLabel;

  /// No description provided for @yourNumber.
  ///
  /// In en, this message translates to:
  /// **'{number} (your number)'**
  String yourNumber(String number);

  /// No description provided for @safetyNote.
  ///
  /// In en, this message translates to:
  /// **'Every withdrawal is checked for safety before it is sent. This usually takes up to 24 hours.'**
  String get safetyNote;

  /// No description provided for @confirmWithdrawal.
  ///
  /// In en, this message translates to:
  /// **'Confirm withdrawal'**
  String get confirmWithdrawal;

  /// No description provided for @minimumAmount.
  ///
  /// In en, this message translates to:
  /// **'Minimum ₦{amount}'**
  String minimumAmount(String amount);

  /// No description provided for @addBankAccount.
  ///
  /// In en, this message translates to:
  /// **'Add a bank account'**
  String get addBankAccount;

  /// No description provided for @errBelowMinimum.
  ///
  /// In en, this message translates to:
  /// **'That\'s below the minimum for this method.'**
  String get errBelowMinimum;

  /// No description provided for @errInsufficient.
  ///
  /// In en, this message translates to:
  /// **'You don\'t have that many points available.'**
  String get errInsufficient;

  /// No description provided for @errWalletFrozen.
  ///
  /// In en, this message translates to:
  /// **'Your wallet is paused for a check. We\'ll let you know.'**
  String get errWalletFrozen;

  /// No description provided for @errPayoutsNotAvailable.
  ///
  /// In en, this message translates to:
  /// **'Withdrawals aren\'t open yet.'**
  String get errPayoutsNotAvailable;

  /// No description provided for @errIdCheck.
  ///
  /// In en, this message translates to:
  /// **'A larger withdrawal needs an extra identity check. Try a smaller amount for now.'**
  String get errIdCheck;

  /// No description provided for @addAccountTitle.
  ///
  /// In en, this message translates to:
  /// **'Add bank account'**
  String get addAccountTitle;

  /// No description provided for @bank.
  ///
  /// In en, this message translates to:
  /// **'Bank'**
  String get bank;

  /// No description provided for @chooseBank.
  ///
  /// In en, this message translates to:
  /// **'Choose your bank'**
  String get chooseBank;

  /// No description provided for @bankSearchHint.
  ///
  /// In en, this message translates to:
  /// **'Search for your bank'**
  String get bankSearchHint;

  /// No description provided for @mostUsedBanks.
  ///
  /// In en, this message translates to:
  /// **'Most used'**
  String get mostUsedBanks;

  /// No description provided for @allBanks.
  ///
  /// In en, this message translates to:
  /// **'All banks'**
  String get allBanks;

  /// No description provided for @noBankMatch.
  ///
  /// In en, this message translates to:
  /// **'No bank matches “{query}”. Check the spelling, or try a shorter name.'**
  String noBankMatch(String query);

  /// No description provided for @clearSearch.
  ///
  /// In en, this message translates to:
  /// **'Clear search'**
  String get clearSearch;

  /// No description provided for @banksUnavailable.
  ///
  /// In en, this message translates to:
  /// **'The bank list couldn\'t load. Check your connection and try again.'**
  String get banksUnavailable;

  /// No description provided for @accountNumber.
  ///
  /// In en, this message translates to:
  /// **'Account number'**
  String get accountNumber;

  /// No description provided for @legalName.
  ///
  /// In en, this message translates to:
  /// **'Your full name, as on your bank account'**
  String get legalName;

  /// No description provided for @legalNameNote.
  ///
  /// In en, this message translates to:
  /// **'We check it matches the bank\'s name. Asked once and kept private.'**
  String get legalNameNote;

  /// No description provided for @checkAccount.
  ///
  /// In en, this message translates to:
  /// **'Check and add'**
  String get checkAccount;

  /// No description provided for @errAccountNotFound.
  ///
  /// In en, this message translates to:
  /// **'We couldn\'t find that account. Check the number and bank.'**
  String get errAccountNotFound;

  /// No description provided for @errNameMismatch.
  ///
  /// In en, this message translates to:
  /// **'The name on this account doesn\'t match your name.'**
  String get errNameMismatch;

  /// No description provided for @errDestinationInUse.
  ///
  /// In en, this message translates to:
  /// **'This account is already used by another Globe Rush player.'**
  String get errDestinationInUse;

  /// No description provided for @errAlreadyAdded.
  ///
  /// In en, this message translates to:
  /// **'You\'ve already added this account.'**
  String get errAlreadyAdded;

  /// No description provided for @withdrawalTitle.
  ///
  /// In en, this message translates to:
  /// **'Withdrawal'**
  String get withdrawalTitle;

  /// No description provided for @stepRequested.
  ///
  /// In en, this message translates to:
  /// **'Requested'**
  String get stepRequested;

  /// No description provided for @stepReview.
  ///
  /// In en, this message translates to:
  /// **'Safety check'**
  String get stepReview;

  /// No description provided for @stepSent.
  ///
  /// In en, this message translates to:
  /// **'Sent'**
  String get stepSent;

  /// No description provided for @stepPaid.
  ///
  /// In en, this message translates to:
  /// **'Paid'**
  String get stepPaid;

  /// No description provided for @waitsUntil.
  ///
  /// In en, this message translates to:
  /// **'Waits until {date}'**
  String waitsUntil(String date);

  /// No description provided for @withdrawalFailedBody.
  ///
  /// In en, this message translates to:
  /// **'It wasn\'t sent. Your points are back in your wallet.'**
  String get withdrawalFailedBody;

  /// No description provided for @withdrawalRejectedBody.
  ///
  /// In en, this message translates to:
  /// **'It wasn\'t approved. Your points are back in your wallet.'**
  String get withdrawalRejectedBody;

  /// No description provided for @withdrawalCancelledBody.
  ///
  /// In en, this message translates to:
  /// **'It was cancelled. Your points are back in your wallet.'**
  String get withdrawalCancelledBody;

  /// No description provided for @backToWallet.
  ///
  /// In en, this message translates to:
  /// **'Back to wallet'**
  String get backToWallet;

  /// No description provided for @prizeTitle.
  ///
  /// In en, this message translates to:
  /// **'Prize'**
  String get prizeTitle;

  /// No description provided for @prizePoolTotal.
  ///
  /// In en, this message translates to:
  /// **'{total} RP prize pool'**
  String prizePoolTotal(String total);

  /// No description provided for @prizeEnds.
  ///
  /// In en, this message translates to:
  /// **'Ends {date}'**
  String prizeEnds(String date);

  /// No description provided for @prizesTitle.
  ///
  /// In en, this message translates to:
  /// **'Prizes'**
  String get prizesTitle;

  /// No description provided for @prizePlace.
  ///
  /// In en, this message translates to:
  /// **'#{place}'**
  String prizePlace(int place);

  /// No description provided for @prizeYourPlace.
  ///
  /// In en, this message translates to:
  /// **'You\'re #{rank} of {count}'**
  String prizeYourPlace(String rank, String count);

  /// No description provided for @prizeNotRanked.
  ///
  /// In en, this message translates to:
  /// **'Play a round to get a place.'**
  String get prizeNotRanked;

  /// No description provided for @prizeAdultsOnly.
  ///
  /// In en, this message translates to:
  /// **'Prizes are for adults only.'**
  String get prizeAdultsOnly;

  /// No description provided for @rulesTitle.
  ///
  /// In en, this message translates to:
  /// **'Rules'**
  String get rulesTitle;

  /// No description provided for @topTen.
  ///
  /// In en, this message translates to:
  /// **'Top 10'**
  String get topTen;

  /// No description provided for @prizeCardTitle.
  ///
  /// In en, this message translates to:
  /// **'{title}: you\'re #{rank}'**
  String prizeCardTitle(String title, String rank);

  /// No description provided for @prizeCardBody.
  ///
  /// In en, this message translates to:
  /// **'Top {winners} share the {sponsor} prize pool · ends {date}'**
  String prizeCardBody(int winners, String sponsor, String date);

  /// No description provided for @prizeYou.
  ///
  /// In en, this message translates to:
  /// **'You'**
  String get prizeYou;

  /// No description provided for @inviteTitlePrefix.
  ///
  /// In en, this message translates to:
  /// **'Invite friends,\nearn '**
  String get inviteTitlePrefix;

  /// No description provided for @inviteAmount.
  ///
  /// In en, this message translates to:
  /// **'₦{amount}'**
  String inviteAmount(String amount);

  /// No description provided for @inviteBody.
  ///
  /// In en, this message translates to:
  /// **'When a friend joins and plays on {days} days, you both get a reward.'**
  String inviteBody(int days);

  /// No description provided for @shareInvite.
  ///
  /// In en, this message translates to:
  /// **'Share invite'**
  String get shareInvite;

  /// No description provided for @notNow.
  ///
  /// In en, this message translates to:
  /// **'Not now'**
  String get notNow;

  /// No description provided for @inviteFinePrint.
  ///
  /// In en, this message translates to:
  /// **'Adults 18+. Paid after review. Limits apply.'**
  String get inviteFinePrint;

  /// No description provided for @inviteShareText.
  ///
  /// In en, this message translates to:
  /// **'Play Globe Rush with me: quick puzzles, no words needed. My invite code is {code}. {link}'**
  String inviteShareText(String code, String link);

  /// No description provided for @shareWhatsApp.
  ///
  /// In en, this message translates to:
  /// **'Share on WhatsApp'**
  String get shareWhatsApp;

  /// No description provided for @shareX.
  ///
  /// In en, this message translates to:
  /// **'Share on X'**
  String get shareX;

  /// No description provided for @shareInstagram.
  ///
  /// In en, this message translates to:
  /// **'Share on Instagram'**
  String get shareInstagram;

  /// No description provided for @shareSms.
  ///
  /// In en, this message translates to:
  /// **'Share by SMS'**
  String get shareSms;

  /// No description provided for @copyLink.
  ///
  /// In en, this message translates to:
  /// **'Copy link'**
  String get copyLink;

  /// No description provided for @linkCopied.
  ///
  /// In en, this message translates to:
  /// **'Link copied'**
  String get linkCopied;

  /// No description provided for @yourCode.
  ///
  /// In en, this message translates to:
  /// **'Your code'**
  String get yourCode;

  /// No description provided for @friendJoined.
  ///
  /// In en, this message translates to:
  /// **'Joined'**
  String get friendJoined;

  /// No description provided for @friendPlaying.
  ///
  /// In en, this message translates to:
  /// **'Playing · {days} of {needed} days'**
  String friendPlaying(int days, int needed);

  /// No description provided for @friendPaid.
  ///
  /// In en, this message translates to:
  /// **'Reward paid'**
  String get friendPaid;

  /// No description provided for @friendQualified.
  ///
  /// In en, this message translates to:
  /// **'Reward on its way'**
  String get friendQualified;

  /// No description provided for @friendBlocked.
  ///
  /// In en, this message translates to:
  /// **'Didn\'t count'**
  String get friendBlocked;

  /// No description provided for @inviteMonthly.
  ///
  /// In en, this message translates to:
  /// **'{count} of {cap} rewards this month'**
  String inviteMonthly(int count, int cap);

  /// No description provided for @noFriendsYet.
  ///
  /// In en, this message translates to:
  /// **'No friends yet. Share your link to start.'**
  String get noFriendsYet;

  /// No description provided for @haveInviteCode.
  ///
  /// In en, this message translates to:
  /// **'Have an invite code?'**
  String get haveInviteCode;

  /// No description provided for @inviteCode.
  ///
  /// In en, this message translates to:
  /// **'Invite code'**
  String get inviteCode;

  /// No description provided for @deleteAccount.
  ///
  /// In en, this message translates to:
  /// **'Delete account'**
  String get deleteAccount;

  /// No description provided for @deleteTitle.
  ///
  /// In en, this message translates to:
  /// **'Delete your account?'**
  String get deleteTitle;

  /// No description provided for @deleteBalance.
  ///
  /// In en, this message translates to:
  /// **'You have {rp} RP.'**
  String deleteBalance(String rp);

  /// No description provided for @withdrawFirst.
  ///
  /// In en, this message translates to:
  /// **'Withdraw first'**
  String get withdrawFirst;

  /// No description provided for @deleteForfeit.
  ///
  /// In en, this message translates to:
  /// **'If you delete now, your {rp} RP will be lost. This can\'t be undone.'**
  String deleteForfeit(String rp);

  /// No description provided for @deleteNoBalance.
  ///
  /// In en, this message translates to:
  /// **'Your account and personal details will be deleted. This can\'t be undone.'**
  String get deleteNoBalance;

  /// No description provided for @deleteAcknowledge.
  ///
  /// In en, this message translates to:
  /// **'I understand my points will be lost'**
  String get deleteAcknowledge;

  /// No description provided for @deleteConfirm.
  ///
  /// In en, this message translates to:
  /// **'Delete my account'**
  String get deleteConfirm;

  /// No description provided for @deleteWaitPayout.
  ///
  /// In en, this message translates to:
  /// **'A withdrawal is on its way. You can delete your account once it\'s paid or fails.'**
  String get deleteWaitPayout;

  /// No description provided for @accountDeleted.
  ///
  /// In en, this message translates to:
  /// **'Your account was deleted.'**
  String get accountDeleted;

  /// No description provided for @noticePrize.
  ///
  /// In en, this message translates to:
  /// **'You won {rp} RP in {title} (#{rank}).'**
  String noticePrize(String rp, String title, int rank);

  /// No description provided for @noticePaid.
  ///
  /// In en, this message translates to:
  /// **'Your withdrawal of {rp} RP was paid.'**
  String noticePaid(String rp);

  /// No description provided for @noticeFailed.
  ///
  /// In en, this message translates to:
  /// **'A withdrawal didn\'t go through. Your points are back.'**
  String get noticeFailed;

  /// No description provided for @noticeRejected.
  ///
  /// In en, this message translates to:
  /// **'A withdrawal wasn\'t approved. Your points are back.'**
  String get noticeRejected;

  /// No description provided for @dismiss.
  ///
  /// In en, this message translates to:
  /// **'Dismiss'**
  String get dismiss;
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
