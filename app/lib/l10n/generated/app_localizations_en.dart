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
  String accountBanned(String email) {
    return 'This account can\'t be used. For help, email $email.';
  }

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
  String get waitAMoment => 'Please wait a moment, then try again.';

  @override
  String walletOnHold(String rp) {
    return '$rp RP are on hold while we check your account. This usually takes a day or two.';
  }

  @override
  String get walletUnderReview =>
      'We\'re checking your account. Withdrawals and prizes may take a little longer than usual.';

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
  String get ageBodyAdultsOnly =>
      'Only your month and year. Globe Rush is for adults 18+ for now, and your age is never shown to other players.';

  @override
  String get ageMinorBodyAdultsOnly => 'Globe Rush is for adults 18+ for now.';

  @override
  String get adultsOnlyTitle => 'Globe Rush is for adults 18+ for now';

  @override
  String get adultsOnlyBody =>
      'Thanks for wanting to play. We hope to welcome younger players later, with a parent\'s or guardian\'s permission. We haven\'t kept your phone number.';

  @override
  String get adultsOnlyOk => 'OK';

  @override
  String get ageFooter => 'You can\'t change this later, so please be honest.';

  @override
  String get quickRound => 'Quick Round · 60s';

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
  String get updateOnPlay => 'Update on Google Play';

  @override
  String get storeNotOpened =>
      'Couldn\'t open Google Play. Please update Globe Rush from the Play Store.';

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

  @override
  String get dailyOverline => 'DAILY GLOBAL PUZZLE';

  @override
  String get dailyTitle => 'Daily Puzzle';

  @override
  String puzzleNumber(int number) {
    return 'Puzzle #$number';
  }

  @override
  String dailyPuzzleNumber(int number) {
    return 'Daily Puzzle #$number';
  }

  @override
  String get dailyPlay => 'Play today\'s puzzle';

  @override
  String get dailyContinue => 'Continue today\'s puzzle';

  @override
  String get dailySeeResult => 'See your result';

  @override
  String get dailySamePuzzle => 'Same puzzle worldwide';

  @override
  String get dailyDone =>
      'You\'ve played today\'s puzzle. A new one starts soon.';

  @override
  String get dailyNotCounted =>
      'This attempt couldn\'t be counted. A new puzzle starts tomorrow.';

  @override
  String dayStreak(int count) {
    return '$count day streak';
  }

  @override
  String get safeToShare => 'No answers shown. Safe to share.';

  @override
  String get share => 'Share';

  @override
  String get copyResult => 'Copy result text';

  @override
  String get shareImage => 'Share as image';

  @override
  String get copied => 'Copied';

  @override
  String get regionNigeria => 'Nigeria';

  @override
  String get regionGlobal => 'Global';

  @override
  String get leaderboards => 'Leaderboards';

  @override
  String get boardToday => 'Today';

  @override
  String get boardWeek => 'This week';

  @override
  String get boardEmpty => 'Be the first today';

  @override
  String get boardNotRanked => 'Play to get on the board';

  @override
  String get you => 'You';

  @override
  String get weeklyRank => 'Weekly rank';

  @override
  String get challengesTitle => 'Today\'s challenges';

  @override
  String challengePlayRounds(int target) {
    return 'Play $target rounds';
  }

  @override
  String challengeCorrect(int target) {
    return 'Get $target answers right';
  }

  @override
  String challengeCombo(int target) {
    return 'Reach a $target combo';
  }

  @override
  String challengeStars(int target) {
    return 'Earn a $target-star round';
  }

  @override
  String get challengeFinishDaily => 'Finish the Daily Puzzle';

  @override
  String challengeReward(int xp) {
    return '+$xp XP';
  }

  @override
  String challengeRewardWithRp(int xp, int rp) {
    return '+$xp XP · +$rp RP';
  }

  @override
  String get tabHome => 'Home';

  @override
  String get tabPlay => 'Play';

  @override
  String get tabRanks => 'Ranks';

  @override
  String get tabWallet => 'Wallet';

  @override
  String get profileTitle => 'Profile';

  @override
  String get greetingMorning => 'Good morning';

  @override
  String get greetingAfternoon => 'Good afternoon';

  @override
  String get greetingEvening => 'Good evening';

  @override
  String levelNumber(int level) {
    return 'Level $level';
  }

  @override
  String xpToLevel(int level) {
    return 'XP to Level $level';
  }

  @override
  String get topLevel => 'Top level';

  @override
  String get playFirstRound => 'Play your first round';

  @override
  String get rewardPoints => 'Reward Points';

  @override
  String rpAmount(String amount) {
    return '$amount RP';
  }

  @override
  String get walletLink => 'Wallet ›';

  @override
  String get nigeriaRank => 'Nigeria rank';

  @override
  String rankToday(String rank) {
    return '#$rank today';
  }

  @override
  String get notRankedYet => 'Not ranked yet';

  @override
  String get offlineBanner =>
      'You\'re offline. Quick Rounds still work and will sync later.';

  @override
  String get accountFrozen =>
      'Your account is under review, so you can\'t earn or withdraw points right now. You can still play.';

  @override
  String get pickerIntro => '60 seconds. Pick a puzzle or let us mix them.';

  @override
  String get randomMix => 'Random mix · 60s';

  @override
  String get choosePuzzle => 'Choose a puzzle';

  @override
  String get difficultyAdapts =>
      'Difficulty adapts to you. Levels rise as you get faster.';

  @override
  String roundsCached(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count rounds saved for offline play',
      one: '1 round saved for offline play',
    );
    return '$_temp0';
  }

  @override
  String get typeWhatComesNext => 'What Comes Next';

  @override
  String get typeWhatComesNextBody => 'Spot the pattern';

  @override
  String get typeNumberBalance => 'Number Balance';

  @override
  String get typeNumberBalanceBody => 'Make both sides equal';

  @override
  String get typeRotateFit => 'Rotate & Fit';

  @override
  String get typeRotateFitBody => 'Turn the shape to fit';

  @override
  String bestScore(String score) {
    return 'Best $score';
  }

  @override
  String get practiceTitle => 'Practice';

  @override
  String get practiceBody => 'No timer and no scores. Nothing is counted.';

  @override
  String pendingReady(String amount, int hours) {
    return '$amount RP pending · ready in $hours h';
  }

  @override
  String get walletInfo =>
      'Points come from play, streaks, sponsored prizes and optional offers, never from watching ads. Rates differ by country; minimum payout and daily caps apply.';

  @override
  String tutorialStep(int step, int total) {
    return 'HOW TO PLAY · $step OF $total';
  }

  @override
  String get tutorialTitle1 => 'Find what comes next';

  @override
  String get tutorialBody1 =>
      'Every puzzle is shapes and numbers. No reading needed.';

  @override
  String get tutorialNote1 => 'Tap the piece that continues the pattern';

  @override
  String get tutorialTitle2 => 'Make both sides equal';

  @override
  String get tutorialBody2 => 'Fill the empty space so the two sides balance.';

  @override
  String get tutorialNote2 => 'Tap the number that balances the sides';

  @override
  String get tutorialTitle3 => 'Turn the shape to fit';

  @override
  String get tutorialBody3 =>
      'Find the piece that fills the gap. Turn it if you need to.';

  @override
  String get tutorialNote3 => 'Tap the piece that fits the gap';

  @override
  String get next => 'Next';

  @override
  String get skip => 'Skip';

  @override
  String get startPlaying => 'Start playing';

  @override
  String get comfort => 'Comfort';

  @override
  String get account => 'Account';

  @override
  String get largeText => 'Large text';

  @override
  String get largeTextBody => 'Bigger words and buttons';

  @override
  String get calmMode => 'Calm mode';

  @override
  String get calmModeBody => 'Practice without a timer, fewer ads';

  @override
  String get soundEffects => 'Sound effects';

  @override
  String get music => 'Music';

  @override
  String get vibration => 'Vibration';

  @override
  String get replayTutorial => 'Replay tutorial';

  @override
  String get language => 'Language';

  @override
  String get languageEnglish => 'English (more languages later)';

  @override
  String get avatarsBadges => 'Avatars and badges';

  @override
  String get privacyData => 'Privacy and data';

  @override
  String get helpFaq => 'Help and FAQ';

  @override
  String get comingSoon => 'Coming soon';

  @override
  String get helpIntro =>
      'Quick answers to common questions. Tap a question to see the answer.';

  @override
  String get helpSectionMoney => 'Points and cash';

  @override
  String get helpSectionPlay => 'Playing';

  @override
  String get helpSectionContact => 'Still need help?';

  @override
  String get faqEarnQ => 'How do I earn Reward Points?';

  @override
  String faqEarnA(int cap) {
    return 'You earn a few RP from rounds, streaks and challenges, up to $cap RP a day. Prize pool wins are extra and don\'t count toward this limit.';
  }

  @override
  String get faqEarnANoCap =>
      'You earn a few RP from rounds, streaks and challenges, up to a daily limit. Prize pool wins are extra and don\'t count toward this limit.';

  @override
  String get faqPendingQ => 'Why are my points pending?';

  @override
  String faqPendingA(int hours, int firstHours) {
    return 'New RP waits $hours hours while we check it, then you can withdraw it. Your very first withdrawal also waits $firstHours hours. This keeps everyone\'s points safe.';
  }

  @override
  String get faqPendingANoHours =>
      'New RP waits a short time while we check it, then you can withdraw it. Your very first withdrawal waits a little longer. This keeps everyone\'s points safe.';

  @override
  String get faqVideosQ => 'Do videos give me points?';

  @override
  String get faqVideosA =>
      'No. Watching a video gives you a boost, like +10 seconds or a hint, or a new look. A round where you use a boost earns XP, not RP, and doesn\'t count for prizes.';

  @override
  String get faqCashOutQ => 'How do I cash out?';

  @override
  String get faqCashOutA =>
      'Open Wallet and tap Cash out. You can get a bank transfer (OPay and PalmPay count as banks) or airtime. Airtime only goes to the phone number you signed up with. Bank transfer has a higher minimum.';

  @override
  String get faqMinimumQ => 'What is the smallest amount I can withdraw?';

  @override
  String faqMinimumA(String airtime, String bank) {
    return '₦$airtime for airtime and ₦$bank for a bank transfer. Bank transfers have a higher minimum because of the bank\'s charges; we pay the airtime charges for you.';
  }

  @override
  String get faqMinimumANotSet =>
      'The minimum amounts will show here before withdrawals start. Bank transfers will have a higher minimum than airtime.';

  @override
  String get faqWithdrawTimeQ => 'How long does a withdrawal take?';

  @override
  String get faqWithdrawTimeA =>
      'Every withdrawal is checked for safety first, usually within 24 hours (your very first one waits a little longer). After that, airtime usually arrives within minutes and bank transfers within a day. You can follow each step in Wallet.';

  @override
  String get faqReturnedQ => 'My withdrawal was returned. What now?';

  @override
  String get faqReturnedA =>
      'If a payment can\'t be completed, your RP goes back to your wallet by itself. Check your account details and try again.';

  @override
  String get faqRatesQ =>
      'Why is RP worth different amounts in other countries?';

  @override
  String get faqRatesA =>
      'What RP is worth follows what advertisers pay in each country, so it can be very different from place to place, sometimes ten times different. Your wallet always shows what your RP is worth in naira.';

  @override
  String get faqReviewQ => 'My account is being reviewed. What does that mean?';

  @override
  String get faqReviewA =>
      'Sometimes we take a closer look at an account to keep things fair for everyone. You can keep playing and earning XP. A person checks, usually within a day or two, and then everything carries on as normal.';

  @override
  String get faqOfflineQ => 'Can I play without internet?';

  @override
  String get faqOfflineA =>
      'Yes. Quick Rounds work offline. Your XP shows straight away, and anything else is added once you\'re back online and your rounds are checked. Offline rounds don\'t count for prizes.';

  @override
  String get faqDailyQ => 'What is the Daily Puzzle?';

  @override
  String get faqDailyA =>
      'One puzzle for everyone in the world, new every day at 1:00 am Nigeria time. You get one scored try, and the fastest correct answers rank highest.';

  @override
  String get faqAgeQ => 'Who can play?';

  @override
  String get faqAgeA =>
      'Globe Rush is for adults aged 18 and over for now. Cash rewards and prizes are for adults only.';

  @override
  String get faqComfortQ => 'Can I make the game easier to read or calmer?';

  @override
  String get faqComfortA =>
      'Yes. In Profile, turn on Large text for bigger words and buttons, or Calm mode to practise without a timer, with softer effects and fewer ads.';

  @override
  String get faqReportQ => 'How do I report a problem?';

  @override
  String get faqReportA =>
      'Email us at the address below. Tell us the last 4 digits of your phone number and what happened; a screenshot helps. We will never ask for your PIN, password or SMS code.';

  @override
  String get helpContactBody =>
      'Email us and we\'ll reply as soon as we can. Tell us the last 4 digits of your phone number so we can find your account.';

  @override
  String get copyEmail => 'Copy email address';

  @override
  String get emailCopied => 'Email address copied';

  @override
  String get copyWhatsapp => 'Copy WhatsApp number';

  @override
  String get numberCopied => 'Number copied';

  @override
  String get helpNeverAsk =>
      'We will never ask for your PIN, password or SMS code. Never share them with anyone.';

  @override
  String get helpLink => 'Questions? See Help and FAQ';

  @override
  String get privacyIntro =>
      'A short, plain summary of what Globe Rush keeps about you, and why.';

  @override
  String get privacyKeepTitle => 'What we keep';

  @override
  String get privacyPhoneTitle => 'Your phone number';

  @override
  String get privacyPhoneBody =>
      'To sign you in with a code by SMS, and to send airtime only to you.';

  @override
  String get privacyAgeTitle => 'Your age';

  @override
  String get privacyAgeBody =>
      'Only your birth month and year, to check you are 18 or over. If you are under 18, we close the new account and don\'t keep your phone number.';

  @override
  String get privacyPlayTitle => 'How you play';

  @override
  String get privacyPlayBody =>
      'Your rounds, answers and timings, so our server can score them and keep the game fair.';

  @override
  String get privacyChecksTitle => 'Fair-play checks';

  @override
  String privacyChecksBody(int days) {
    return 'A scrambled code for your phone and for your internet address, so one person can\'t run many accounts. Address codes are deleted after $days days.';
  }

  @override
  String get privacyChecksBodyNoDays =>
      'A scrambled code for your phone and for your internet address, so one person can\'t run many accounts. Address codes are deleted after a short time.';

  @override
  String get privacyPayoutTitle => 'Payout details';

  @override
  String get privacyPayoutBody =>
      'Only when you add a bank account. We check the account name with your bank, and the app shows only the last 4 digits.';

  @override
  String get privacyEventsTitle => 'Simple counts';

  @override
  String get privacyEventsBody =>
      'A few events, like \"round finished\", sent only to our own server, with no names or phone numbers. We use no other analytics companies.';

  @override
  String get privacyCrashTitle => 'Crash reports';

  @override
  String get privacyCrashBody =>
      'If the app crashes after you sign in, a report with your phone model and what went wrong goes to Google Firebase Crashlytics, with no name or phone number, so we can fix it.';

  @override
  String get privacyAdsTitle => 'Ads';

  @override
  String get privacyAdsBody =>
      'Google AdMob shows the ads and may use your phone\'s advertising ID to choose them. Watching ads never earns points or cash.';

  @override
  String get privacyNeverTitle => 'What we never do';

  @override
  String get privacyNeverSell => 'We never sell your data.';

  @override
  String get privacyNeverPermissions =>
      'We never ask for your contacts, photos, camera, microphone or location.';

  @override
  String get privacyNeverShare =>
      'We never show your phone number to other players. Leaderboards show only the name you choose.';

  @override
  String get privacyChoicesTitle => 'Your choices';

  @override
  String get privacyCopyTitle => 'A copy of your data';

  @override
  String get privacyCopyBody =>
      'Email us to ask for a copy of your data, or to correct it.';

  @override
  String get privacyDeleteTitle => 'Delete your account';

  @override
  String get privacyDeleteBody =>
      'This removes your name and phone number. Records of points and payments are kept without them, as the law requires.';

  @override
  String get privacyDraftNote =>
      'This is a short summary. The full Privacy Policy will be added here before launch.';

  @override
  String get verifyIdentityTitle => 'Verify identity';

  @override
  String idWhy(String amount) {
    return 'Withdrawals of ₦$amount or more need one extra check of your identity, to keep your money safe.';
  }

  @override
  String get idWhyNoAmount =>
      'Larger withdrawals need one extra check of your identity, to keep your money safe.';

  @override
  String get idNotReadyTitle => 'This check isn\'t ready yet';

  @override
  String get idNotReadyBody =>
      'We\'re still setting it up. You can withdraw a smaller amount now.';

  @override
  String get idSmallerAmount => 'Withdraw a smaller amount';

  @override
  String get idTypeLabel => 'Check with';

  @override
  String get idTypeBvn => 'BVN';

  @override
  String get idTypeNin => 'NIN';

  @override
  String get idNumberBvn => 'Your 11-digit BVN';

  @override
  String get idNumberNin => 'Your 11-digit NIN';

  @override
  String get idPrivacyNote =>
      'We send this number only to the checking service, once. We never keep it.';

  @override
  String get idCheckButton => 'Check my identity';

  @override
  String get idChecking => 'Checking';

  @override
  String get idFailedBody =>
      'We couldn\'t confirm your details. Check the number and that your bank name matches, then try again. If it still doesn\'t work, contact support.';

  @override
  String get idCheckTryLater =>
      'The check didn\'t finish. Please try again in a few minutes.';

  @override
  String get idPassedTitle => 'You\'re verified';

  @override
  String get idPassedBody => 'Thanks. You can now make larger withdrawals.';

  @override
  String get idBackToWithdraw => 'Back to withdraw';

  @override
  String get idPendingTitle => 'We\'re checking';

  @override
  String get idPendingBody =>
      'This can take a few minutes. Come back to withdraw once it\'s done.';

  @override
  String shareTitle(int number) {
    return 'Globe Rush #$number';
  }

  @override
  String pendingSoon(String rp) {
    return '$rp RP pending · ready soon';
  }

  @override
  String walletSavedAt(String time) {
    return 'Saved $time. Pull down to refresh when you\'re back online.';
  }

  @override
  String get withdrawOffline =>
      'You\'re offline. Connect to the internet to withdraw.';

  @override
  String get walletEmpty =>
      'No points yet. Play rounds, keep your streak and win prizes to earn points.';

  @override
  String get capReached =>
      'You\'ve reached today\'s limit. Prize wins still count, and the limit resets at midnight.';

  @override
  String boardLastUpdated(String time) {
    return 'You\'re offline. Last updated $time.';
  }

  @override
  String prizePoolLineStarts(String sponsor, String total, String date) {
    return '$sponsor · $total RP · starts $date';
  }

  @override
  String prizeNotStarted(String date) {
    return 'This prize starts $date. Play then to get a place.';
  }

  @override
  String get signOut => 'Sign out';

  @override
  String signOutLoss(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other:
          '$count saved rounds haven\'t uploaded yet and will be lost if you sign out.',
      one: '1 saved round hasn\'t uploaded yet and will be lost if you sign out.',
    );
    return '$_temp0';
  }

  @override
  String get signOutAnyway => 'Sign out anyway';

  @override
  String get keepPlaying => 'Stay signed in';

  @override
  String levelProgress(int level, String into, String next) {
    return 'Level $level · $into / $next XP';
  }

  @override
  String get ageAdultChip => '18+ · cash rewards on';

  @override
  String get ageMinorChip => 'Under 18 · XP only';

  @override
  String get statDayStreak => 'Day streak';

  @override
  String get statBestStreak => 'Best streak';

  @override
  String get statRounds => 'Rounds';

  @override
  String versionLine(String version, String last4) {
    return 'Globe Rush v$version · Phone ends $last4';
  }

  @override
  String versionOnly(String version) {
    return 'Globe Rush v$version';
  }

  @override
  String get editName => 'Change your name';

  @override
  String get save => 'Save';

  @override
  String get nameRules =>
      '3 to 20 letters, numbers, spaces, dots or underscores. Shown on leaderboards.';

  @override
  String get nameNotAllowed =>
      'That name can\'t be used. Try another, without long numbers.';

  @override
  String get noThanks => 'No thanks';

  @override
  String get gameOverTitle => 'Out of lives';

  @override
  String gameOverBody(int lives) {
    return 'Watch a short video for +$lives lives. Your points so far still count; the rest of this round earns XP only.';
  }

  @override
  String watchForLives(int lives) {
    return 'Watch video · +$lives lives';
  }

  @override
  String get gameOverOffline => 'You\'re offline, so this round ends here.';

  @override
  String get gameOverUsed => 'You\'ve used this round\'s extra lives.';

  @override
  String get seeResult => 'See result';

  @override
  String get videoNone => 'No video right now. Try again later.';

  @override
  String get videoLimit => 'You\'ve used today\'s videos. More tomorrow.';

  @override
  String get videoNotGranted =>
      'The video didn\'t finish, so nothing was added.';

  @override
  String get videoOnItsWay =>
      'Your reward is on its way. This can take a few seconds.';

  @override
  String get checkAgain => 'Check again';

  @override
  String get watchVideo => 'Watch video';

  @override
  String get loadingVideo => 'Loading video…';

  @override
  String livesLeft(int count) {
    return '$count lives left';
  }

  @override
  String get useHint => 'Use a hint';

  @override
  String get boostCardTitle => 'Watch a video for +10 seconds';

  @override
  String get boostCardBody =>
      'Optional · a boosted round earns XP only, no prize rank';

  @override
  String get boostReadyTitle => '+10 seconds ready';

  @override
  String get boostReadyBody =>
      'Used on your next round · XP only, no prize rank';

  @override
  String get boostPlusTitle => '+10 seconds';

  @override
  String get boostPlusBody => 'Your next round lasts 70 seconds instead of 60.';

  @override
  String get boostHintTitle => 'A hint';

  @override
  String get boostHintBody =>
      'Light up the right answer once in your next round.';

  @override
  String boostStreakTitle(int days) {
    return 'Keep your $days-day streak';
  }

  @override
  String get boostStreakBody =>
      'You missed yesterday. Watch a short video to keep your streak. The saved day adds nothing and earns no points.';

  @override
  String get boostRule =>
      'Optional. Boosted rounds earn XP only: no Reward Points and no prize rank.';

  @override
  String videosLeft(int count) {
    return '$count videos left today';
  }

  @override
  String get boostsTitle => 'Boosts';

  @override
  String get getBoost => 'Get a boost';

  @override
  String chipPlusSeconds(int count) {
    return '+10 s ×$count';
  }

  @override
  String chipHint(int count) {
    return 'Hint ×$count';
  }

  @override
  String get streakSaveCardBody =>
      'You missed yesterday. Watch a video to keep it.';

  @override
  String get streakKept => 'Streak kept!';

  @override
  String get boostGone => 'That boost isn\'t available any more.';

  @override
  String get walletAvailableToWithdraw => 'Available to withdraw';

  @override
  String nairaValue(String value) {
    return '≈ ₦$value';
  }

  @override
  String get nairaRateTbd => 'Naira value shows once the Nigeria rate is set';

  @override
  String get withdraw => 'Withdraw';

  @override
  String get payoutsNotYet => 'Withdrawals open once the Nigeria rate is set.';

  @override
  String todayRp(String earned, String cap) {
    return 'Today: $earned of $cap RP';
  }

  @override
  String todayRpNote(String cap) {
    return 'Play, streaks and challenges add up to $cap RP a day. Prizes and invites don\'t count.';
  }

  @override
  String nextPayout(String date) {
    return 'Next payout: $date';
  }

  @override
  String get sponsorPrizes => 'Sponsor prizes';

  @override
  String prizePoolLine(String sponsor, String total, String date) {
    return '$sponsor · $total RP · ends $date';
  }

  @override
  String get recentActivity => 'Recent activity';

  @override
  String get noActivity => 'Your points will show here.';

  @override
  String get activityRound => 'Quick Round';

  @override
  String get activityStreak => 'Streak bonus';

  @override
  String get activityChallenge => 'Daily challenge';

  @override
  String get activityPrize => 'Prize';

  @override
  String get activityReferral => 'Invite reward';

  @override
  String get activityReversal => 'Returned to your wallet';

  @override
  String get activityAdjustment => 'Correction';

  @override
  String get activitySponsor => 'Sponsor video';

  @override
  String get activityOffer => 'Offer';

  @override
  String activityPending(String time) {
    return '$time · pending';
  }

  @override
  String get statusInReview => 'In review';

  @override
  String get statusPaid => 'Paid';

  @override
  String get statusFailed => 'Failed';

  @override
  String get statusSent => 'Sent';

  @override
  String get statusCancelled => 'Cancelled';

  @override
  String get statusRejected => 'Not approved';

  @override
  String get inviteFriends => 'Invite friends';

  @override
  String inviteFriendsBody(String amount, int days) {
    return 'Earn ₦$amount for each friend who plays on $days days';
  }

  @override
  String get sendTo => 'Send to';

  @override
  String get airtime => 'Airtime';

  @override
  String get airtimeBody => 'Your verified number only · fastest';

  @override
  String get bankTransfer => 'Bank transfer';

  @override
  String get bankBody => 'Any Nigerian bank, incl. OPay and PalmPay';

  @override
  String get amountLabel => 'Amount';

  @override
  String allAmount(String amount) {
    return 'All · $amount';
  }

  @override
  String get youReceive => 'You receive';

  @override
  String get fee => 'Fee';

  @override
  String get feeFree => 'Free';

  @override
  String get toLabel => 'To';

  @override
  String yourNumber(String number) {
    return '$number (your number)';
  }

  @override
  String get safetyNote =>
      'Every withdrawal is checked for safety before it is sent. This usually takes up to 24 hours.';

  @override
  String get confirmWithdrawal => 'Confirm withdrawal';

  @override
  String minimumAmount(String amount) {
    return 'Minimum ₦$amount';
  }

  @override
  String get addBankAccount => 'Add a bank account';

  @override
  String get errBelowMinimum => 'That\'s below the minimum for this method.';

  @override
  String get errInsufficient => 'You don\'t have that many points available.';

  @override
  String get errWalletFrozen =>
      'Your wallet is paused for a check. We\'ll let you know.';

  @override
  String get errPayoutsNotAvailable => 'Withdrawals aren\'t open yet.';

  @override
  String get errIdCheck =>
      'A larger withdrawal needs an extra identity check. Try a smaller amount for now.';

  @override
  String get addAccountTitle => 'Add bank account';

  @override
  String get bank => 'Bank';

  @override
  String get chooseBank => 'Choose your bank';

  @override
  String get bankSearchHint => 'Search for your bank';

  @override
  String get mostUsedBanks => 'Most used';

  @override
  String get allBanks => 'All banks';

  @override
  String noBankMatch(String query) {
    return 'No bank matches “$query”. Check the spelling, or try a shorter name.';
  }

  @override
  String get clearSearch => 'Clear search';

  @override
  String get banksUnavailable =>
      'The bank list couldn\'t load. Check your connection and try again.';

  @override
  String get accountNumber => 'Account number';

  @override
  String get legalName => 'Your full name, as on your bank account';

  @override
  String get legalNameNote =>
      'We check it matches the bank\'s name. Asked once and kept private.';

  @override
  String get checkAccount => 'Check and add';

  @override
  String get errAccountNotFound =>
      'We couldn\'t find that account. Check the number and bank.';

  @override
  String get errNameMismatch =>
      'The name on this account doesn\'t match your name.';

  @override
  String get errDestinationInUse =>
      'This account is already used by another Globe Rush player.';

  @override
  String get errAlreadyAdded => 'You\'ve already added this account.';

  @override
  String get withdrawalTitle => 'Withdrawal';

  @override
  String get stepRequested => 'Requested';

  @override
  String get stepReview => 'Safety check';

  @override
  String get stepSent => 'Sent';

  @override
  String get stepPaid => 'Paid';

  @override
  String waitsUntil(String date) {
    return 'Waits until $date';
  }

  @override
  String get withdrawalFailedBody =>
      'It wasn\'t sent. Your points are back in your wallet.';

  @override
  String get withdrawalRejectedBody =>
      'It wasn\'t approved. Your points are back in your wallet.';

  @override
  String get withdrawalCancelledBody =>
      'It was cancelled. Your points are back in your wallet.';

  @override
  String get backToWallet => 'Back to wallet';

  @override
  String get prizeTitle => 'Prize';

  @override
  String prizePoolTotal(String total) {
    return '$total RP prize pool';
  }

  @override
  String prizeEnds(String date) {
    return 'Ends $date';
  }

  @override
  String get prizesTitle => 'Prizes';

  @override
  String prizePlace(int place) {
    return '#$place';
  }

  @override
  String prizeYourPlace(String rank, String count) {
    return 'You\'re #$rank of $count';
  }

  @override
  String get prizeNotRanked => 'Play a round to get a place.';

  @override
  String get prizeAdultsOnly => 'Prizes are for adults only.';

  @override
  String get rulesTitle => 'Rules';

  @override
  String get topTen => 'Top 10';

  @override
  String prizeCardTitle(String title, String rank) {
    return '$title: you\'re #$rank';
  }

  @override
  String prizeCardBody(int winners, String sponsor, String date) {
    return 'Top $winners share the $sponsor prize pool · ends $date';
  }

  @override
  String get prizeYou => 'You';

  @override
  String get inviteTitlePrefix => 'Invite friends,\nearn ';

  @override
  String inviteAmount(String amount) {
    return '₦$amount';
  }

  @override
  String inviteBody(int days) {
    return 'When a friend joins and plays on $days days, you both get a reward.';
  }

  @override
  String get shareInvite => 'Share invite';

  @override
  String get notNow => 'Not now';

  @override
  String get inviteFinePrint => 'Adults 18+. Paid after review. Limits apply.';

  @override
  String inviteShareText(String code, String link) {
    return 'Play Globe Rush with me: quick puzzles, no words needed. My invite code is $code. $link';
  }

  @override
  String get shareWhatsApp => 'Share on WhatsApp';

  @override
  String get shareX => 'Share on X';

  @override
  String get shareInstagram => 'Share on Instagram';

  @override
  String get shareSms => 'Share by SMS';

  @override
  String get copyLink => 'Copy link';

  @override
  String get linkCopied => 'Link copied';

  @override
  String get yourCode => 'Your code';

  @override
  String get friendJoined => 'Joined';

  @override
  String friendPlaying(int days, int needed) {
    return 'Playing · $days of $needed days';
  }

  @override
  String get friendPaid => 'Reward paid';

  @override
  String get friendQualified => 'Reward on its way';

  @override
  String get friendBlocked => 'Didn\'t count';

  @override
  String inviteMonthly(int count, int cap) {
    return '$count of $cap rewards this month';
  }

  @override
  String get noFriendsYet => 'No friends yet. Share your link to start.';

  @override
  String get haveInviteCode => 'Have an invite code?';

  @override
  String get inviteCode => 'Invite code';

  @override
  String get deleteAccount => 'Delete account';

  @override
  String get deleteTitle => 'Delete your account?';

  @override
  String deleteBalance(String rp) {
    return 'You have $rp RP.';
  }

  @override
  String get withdrawFirst => 'Withdraw first';

  @override
  String deleteForfeit(String rp) {
    return 'If you delete now, your $rp RP will be lost. This can\'t be undone.';
  }

  @override
  String get deleteNoBalance =>
      'Your account and personal details will be deleted. This can\'t be undone.';

  @override
  String get deleteAcknowledge => 'I understand my points will be lost';

  @override
  String get deleteConfirm => 'Delete my account';

  @override
  String get deleteWaitPayout =>
      'A withdrawal is on its way. You can delete your account once it\'s paid or fails.';

  @override
  String get accountDeleted => 'Your account was deleted.';

  @override
  String noticePrize(String rp, String title, int rank) {
    return 'You won $rp RP in $title (#$rank).';
  }

  @override
  String noticePaid(String rp) {
    return 'Your withdrawal of $rp RP was paid.';
  }

  @override
  String get noticeFailed =>
      'A withdrawal didn\'t go through. Your points are back.';

  @override
  String get noticeRejected =>
      'A withdrawal wasn\'t approved. Your points are back.';

  @override
  String get dismiss => 'Dismiss';
}
