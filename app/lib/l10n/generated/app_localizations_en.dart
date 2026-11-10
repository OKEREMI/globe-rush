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
  String get walletAvailable => 'Available';

  @override
  String get withdrawalsComingSoon => 'Withdrawals are coming soon';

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
  String get languageEnglish => 'English';

  @override
  String get avatarsBadges => 'Avatars and badges';

  @override
  String get privacyData => 'Privacy and data';

  @override
  String get helpFaq => 'Help and FAQ';

  @override
  String get comingSoon => 'Coming soon';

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
}
