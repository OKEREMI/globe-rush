import '../referrals/invite_screen.dart';
import 'delete_account_sheet.dart';
import 'package:flutter/material.dart';
import '../../core/audio/game_sounds.dart';
import 'package:intl/intl.dart';

import '../../core/app_services.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../auth/auth_messages.dart';
import '../auth/welcome_screen.dart';
import '../help/help_screen.dart';
import '../help/privacy_screen.dart';
import '../home/home_screen.dart';
import '../home/home_store.dart';
import '../tutorial/tutorial_screen.dart';

const _appVersion = '0.1';

/// Screen 20, from Profile.png. Delete account arrives in M5 (C12).
class ProfileScreen extends StatelessWidget {
  const ProfileScreen({required this.services, super.key});

  final AppServices services;

  /// Privacy can ask to delete the account; the same flow as the button below.
  Future<void> _openPrivacy(BuildContext context) async {
    final action = await Navigator.of(context).push<PrivacyAction>(
      MaterialPageRoute<PrivacyAction>(builder: (_) => PrivacyScreen(services: services)),
    );
    if (action == PrivacyAction.deleteAccount && context.mounted) await _deleteAccount(context);
  }

  void _replayTutorial(BuildContext context) {
    final navigator = Navigator.of(context);
    navigator.push(
      MaterialPageRoute<void>(
        builder: (_) => TutorialScreen(services: services, onDone: navigator.pop),
      ),
    );
  }

  Future<void> _editName(BuildContext context, HomeData data) {
    return showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surfaceCard,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.hero)),
      ),
      builder: (_) => _NameSheet(services: services, current: data.displayName),
    );
  }

  Future<void> _signOut(BuildContext context) async {
    final navigator = Navigator.of(context);
    await services.sync.sync();
    final waiting = services.sync.waiting;
    if (waiting > 0 && context.mounted) {
      final proceed = await _confirmLoss(context, waiting);
      if (proceed != true) return;
    }
    services.sync.stop();
    await services.auth.signOut();
    await _forgetLocal();
    await navigator.pushAndRemoveUntil(
      MaterialPageRoute<void>(builder: (_) => WelcomeScreen(services: services)),
      (_) => false,
    );
  }

  Future<void> _deleteAccount(BuildContext context) async {
    final navigator = Navigator.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final l10n = AppLocalizations.of(context);
    final outcome = await showDeleteAccountSheet(context, services);
    if (outcome != DeleteOutcome.deleted) return;
    services.sync.stop();
    await services.auth.forget();
    await _forgetLocal();
    messenger.showSnackBar(SnackBar(content: Text(l10n.accountDeleted)));
    await navigator.pushAndRemoveUntil(
      MaterialPageRoute<void>(builder: (_) => WelcomeScreen(services: services)),
      (_) => false,
    );
  }

  Future<void> _forgetLocal() async {
    await services.rounds.clearLocal();
    await services.daily.clearLocal();
    await services.home.clear();
    services.boosts.clear();
    services.referrals.clear();
    services.notices.clear();
    await services.wallet.clear();
    await services.crash.setEnabled(false);
  }

  Future<bool?> _confirmLoss(BuildContext context, int waiting) {
    final l10n = AppLocalizations.of(context);
    return showModalBottomSheet<bool>(
      context: context,
      backgroundColor: AppColors.surfaceCard,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.hero)),
      ),
      builder: (sheet) => Padding(
        padding: const EdgeInsets.all(AppSpace.s6),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(l10n.signOutLoss(waiting), style: AppText.body),
            const SizedBox(height: AppSpace.s4),
            FilledButton(
              key: const Key('sign-out-anyway'),
              onPressed: withTap(() => Navigator.of(sheet).pop(true)),
              child: Text(l10n.signOutAnyway),
            ),
            TextButton(
              onPressed: withTap(() => Navigator.of(sheet).pop(false)),
              child: Text(l10n.keepPlaying),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      body: SafeArea(
        child: ListenableBuilder(
          listenable: Listenable.merge([services.home, services.settings, services.referrals]),
          builder: (context, _) {
            final data = services.home.data;
            return ListView(
              padding: const EdgeInsets.fromLTRB(20, 24, 20, 28),
              children: [
                _topBar(context, l10n),
                const SizedBox(height: 14),
                if (data != null) ...[
                  _identityCard(context, l10n, data),
                  const SizedBox(height: 14),
                  _stats(l10n, data),
                ] else if (services.home.failed)
                  NoticeBanner(
                    text: services.home.offline ? l10n.offlineBanner : l10n.genericError,
                    action: l10n.retry,
                    onAction: services.home.load,
                  )
                else
                  const SkeletonBox(height: 130),
                const SizedBox(height: 20),
                _sectionTitle(l10n.comfort),
                const SizedBox(height: AppSpace.s2),
                _comfortCard(l10n),
                const SizedBox(height: 20),
                _sectionTitle(l10n.account),
                const SizedBox(height: AppSpace.s2),
                _accountCard(context, l10n),
                const SizedBox(height: 20),
                _signOutButton(context, l10n),
                const SizedBox(height: 6),
                Center(
                  child: TextButton(
                    key: const Key('delete-account'),
                    style: TextButton.styleFrom(foregroundColor: deleteRed, minimumSize: const Size(44, 48)),
                    onPressed: withTap(() => _deleteAccount(context)),
                    child: Text(l10n.deleteAccount, style: AppText.secondaryButton.copyWith(color: deleteRed, fontSize: 16)),
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  data == null
                      ? l10n.versionOnly(_appVersion)
                      : l10n.versionLine(_appVersion, data.phoneLast4),
                  textAlign: TextAlign.center,
                  // 12 px medium: 11 px thin text is too faint for older eyes.
                  style: AppText.fine.copyWith(fontSize: 12, height: 16 / 12, fontWeight: FontWeight.w500),
                ),
              ],
            );
          },
        ),
      ),
    );
  }

  Widget _topBar(BuildContext context, AppLocalizations l10n) {
    return Row(
      children: [
        Semantics(
          button: true,
          label: l10n.back,
          onTap: withTap(() => Navigator.of(context).pop()),
          excludeSemantics: true,
          child: GestureDetector(
            key: const Key('profile-back'),
            onTap: withTap(() => Navigator.of(context).pop()),
            child: Container(
              width: 44,
              height: 44,
              alignment: Alignment.center,
              decoration: const BoxDecoration(
                color: AppColors.surfaceCard,
                shape: BoxShape.circle,
                boxShadow: cardShadow,
              ),
              child: const StrokeIcon(
                AppIcons.back,
                size: 22,
                color: AppColors.ink,
                strokeWidth: 2.2,
              ),
            ),
          ),
        ),
        const SizedBox(width: AppSpace.s3),
        Expanded(child: Text(l10n.profileTitle, style: AppText.title)),
      ],
    );
  }

  Widget _identityCard(BuildContext context, AppLocalizations l10n, HomeData data) {
    final format = NumberFormat.decimalPattern();
    final forNext = data.forNext;
    final progress = forNext == null
        ? l10n.levelNumber(data.level)
        : l10n.levelProgress(
            data.level,
            format.format(data.intoLevel),
            format.format(forNext),
          );
    return _card(
      padding: const EdgeInsets.all(AppSpace.s4),
      child: Row(
        children: [
          Container(
            width: 64,
            height: 64,
            alignment: Alignment.center,
            decoration: const BoxDecoration(
              color: AppColors.brandBlue,
              shape: BoxShape.circle,
            ),
            child: Text(
              data.initials,
              style: AppText.heading.copyWith(fontSize: 24, color: Colors.white),
            ),
          ),
          const SizedBox(width: 14),
          // The whole block opens the name editor, so the target stays large.
          Expanded(
            child: Semantics(
              button: true,
              label: l10n.editName,
              child: InkWell(
                key: const Key('edit-name'),
                onTap: withTap(() => _editName(context, data)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _nameRow(l10n, data),
                    const SizedBox(height: 4),
                    Text(progress, style: AppText.bodyNote),
                    const SizedBox(height: 4),
                    _ageChip(l10n, data),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _nameRow(AppLocalizations l10n, HomeData data) {
    return Row(
      children: [
        Flexible(
          child: Text(
            data.displayName,
            style: AppText.screenTitleOnLight,
            overflow: TextOverflow.ellipsis,
          ),
        ),
        const SizedBox(width: 6),
        const StrokeIcon(AppIcons.pencil, size: 16, color: AppColors.brandBlue),
      ],
    );
  }

  Widget _ageChip(AppLocalizations l10n, HomeData data) {
    final adult = data.isAdult;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
      decoration: BoxDecoration(
        color: adult ? AppColors.successTint : AppColors.tintBlue,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        adult ? l10n.ageAdultChip : l10n.ageMinorChip,
        style: AppText.label.copyWith(
          fontSize: 12,
          color: adult ? AppColors.success : AppColors.brandBlueDeep,
        ),
      ),
    );
  }

  Widget _stats(AppLocalizations l10n, HomeData data) {
    Widget stat(int value, String label) {
      return Expanded(
        child: _card(
          padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
          radius: 16,
          child: Column(
            children: [
              Text(
                NumberFormat.decimalPattern().format(value),
                style: AppText.screenTitleOnLight,
              ),
              const SizedBox(height: 2),
              Text(label, style: AppText.caption, textAlign: TextAlign.center),
            ],
          ),
        ),
      );
    }

    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          stat(data.streak.current, l10n.statDayStreak),
          const SizedBox(width: 10),
          stat(data.streak.longest, l10n.statBestStreak),
          const SizedBox(width: 10),
          stat(data.roundsPlayed, l10n.statRounds),
        ],
      ),
    );
  }

  Widget _sectionTitle(String text) {
    return Padding(
      padding: const EdgeInsets.only(left: 4),
      child: Text(text, style: AppText.mutedLabel),
    );
  }

  Widget _comfortCard(AppLocalizations l10n) {
    final settings = services.settings;
    return _card(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      child: Column(
        children: [
          _toggle(
            'large-text',
            AppIcons.textSize,
            l10n.largeText,
            l10n.largeTextBody,
            settings.largeText,
            settings.setLargeText,
          ),
          _divider(),
          _toggle(
            'calm-mode',
            AppIcons.moon,
            l10n.calmMode,
            l10n.calmModeBody,
            settings.calmMode,
            settings.setCalmMode,
          ),
          _divider(),
          _toggle('sound', AppIcons.speaker, l10n.soundEffects, null, settings.sound, settings.setSound),
          _divider(),
          _toggle('music', AppIcons.music, l10n.music, null, settings.music, settings.setMusic),
          _divider(),
          _toggle(
            'haptics',
            AppIcons.vibrate,
            l10n.vibration,
            null,
            settings.haptics,
            settings.setHaptics,
          ),
        ],
      ),
    );
  }

  Widget _accountCard(BuildContext context, AppLocalizations l10n) {
    return _card(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      child: Column(
        children: [
          if (_inviteOn) ...[
            _link(
              AppIcons.gift,
              l10n.inviteFriends,
              AppColors.tintOrange,
              AppColors.rewardOrangeDeep,
              () => Navigator.of(context).push(
                MaterialPageRoute<void>(builder: (_) => InviteScreen(services: services)),
              ),
              key: const Key('profile-invite'),
            ),
            _divider(),
          ],
          _link(
            AppIcons.playCircle,
            l10n.replayTutorial,
            AppColors.tintBlue,
            AppColors.brandBlue,
            () => _replayTutorial(context),
            key: const Key('replay-tutorial'),
          ),
          _divider(),
          // English only in v1: a plain line, no picker (decision M7b).
          _link(
            AppIcons.globe,
            l10n.language,
            AppColors.tintBlue,
            AppColors.brandBlue,
            null,
            subtitle: l10n.languageEnglish,
            key: const Key('profile-language'),
          ),
          _divider(),
          // Not built yet: said honestly, not a button that leads nowhere.
          _link(
            AppIcons.trophy,
            l10n.avatarsBadges,
            AppColors.tintOrange,
            AppColors.cashOutOrange,
            null,
            subtitle: l10n.comingSoon,
            key: const Key('profile-avatars'),
          ),
          _divider(),
          _link(
            AppIcons.lock,
            l10n.privacyData,
            AppColors.tintBlue,
            AppColors.brandBlue,
            () => _openPrivacy(context),
            key: const Key('profile-privacy'),
          ),
          _divider(),
          _link(
            AppIcons.question,
            l10n.helpFaq,
            AppColors.tintBlue,
            AppColors.brandBlue,
            () => HelpScreen.open(context, services),
            key: const Key('profile-help'),
          ),
        ],
      ),
    );
  }

  bool get _inviteOn {
    final summary = services.referrals.summary;
    return summary != null && summary.enabled && summary.code != null;
  }

  Widget _divider() => const Divider(height: 1, thickness: 1, color: AppColors.line);

  Widget _iconTile(IconDraw icon, Color tint, Color color) {
    return Container(
      width: 36,
      height: 36,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: tint, borderRadius: BorderRadius.circular(12)),
      child: StrokeIcon(icon, size: 18, color: color),
    );
  }

  Widget _rowText(String title, String? subtitle) {
    return Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: AppText.settingTitle),
          if (subtitle != null) ...[
            const SizedBox(height: 2),
            Text(subtitle, style: AppText.caption),
          ],
        ],
      ),
    );
  }

  Widget _toggle(
    String id,
    IconDraw icon,
    String title,
    String? subtitle,
    bool value,
    ValueChanged<bool> onChanged,
  ) {
    return Semantics(
      toggled: value,
      label: title,
      onTap: withTap(() => onChanged(!value)),
      excludeSemantics: true,
      child: InkWell(
        key: Key('toggle-$id'),
        onTap: withTap(() => onChanged(!value)),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Row(
            children: [
              _iconTile(icon, AppColors.tintBlue, AppColors.brandBlue),
              const SizedBox(width: AppSpace.s3),
              _rowText(title, subtitle),
              const SizedBox(width: AppSpace.s2),
              _Switch(on: value),
            ],
          ),
        ),
      ),
    );
  }

  Widget _link(
    IconDraw icon,
    String title,
    Color tint,
    Color color,
    VoidCallback? onTap, {
    String? subtitle,
    Key? key,
  }) {
    final row = Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Row(
        children: [
          _iconTile(icon, tint, color),
          const SizedBox(width: AppSpace.s3),
          _rowText(title, subtitle),
          if (onTap != null) const StrokeIcon(AppIcons.chevronRight, size: 18, color: AppColors.inkMuted),
        ],
      ),
    );
    // Without an action it is a plain line of information: no chevron, not a button.
    if (onTap == null) return MergeSemantics(key: key, child: row);
    return InkWell(key: key, onTap: withTap(onTap), child: row);
  }

  Widget _signOutButton(BuildContext context, AppLocalizations l10n) {
    return Material(
      color: AppColors.surfaceCard,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.button),
        side: const BorderSide(color: AppColors.line, width: 2),
      ),
      child: InkWell(
        key: const Key('sign-out'),
        onTap: withTap(() => _signOut(context)),
        borderRadius: BorderRadius.circular(AppRadius.button),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const StrokeIcon(AppIcons.signOut, size: 20, color: AppColors.ink),
              const SizedBox(width: AppSpace.s2),
              Text(l10n.signOut, style: AppText.shareLabel),
            ],
          ),
        ),
      ),
    );
  }

  Widget _card({required Widget child, required EdgeInsets padding, double radius = 20}) {
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        color: AppColors.surfaceCard,
        borderRadius: BorderRadius.circular(radius),
        boxShadow: cardShadow,
      ),
      child: child,
    );
  }
}

class _Switch extends StatelessWidget {
  const _Switch({required this.on});

  final bool on;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 46,
      height: 28,
      padding: const EdgeInsets.all(3),
      alignment: on ? Alignment.centerRight : Alignment.centerLeft,
      decoration: BoxDecoration(
        color: on ? AppColors.brandBlue : AppColors.switchOff,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Container(
        width: 22,
        height: 22,
        decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
      ),
    );
  }
}

class _NameSheet extends StatefulWidget {
  const _NameSheet({required this.services, required this.current});

  final AppServices services;
  final String current;

  @override
  State<_NameSheet> createState() => _NameSheetState();
}

class _NameSheetState extends State<_NameSheet> {
  late final _name = TextEditingController(text: widget.current);
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final l10n = AppLocalizations.of(context);
    final navigator = Navigator.of(context);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.services.home.setName(_name.text);
      navigator.pop();
    } on ApiException catch (error) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = error.code == 'name_not_allowed'
              ? l10n.nameNotAllowed
              : authErrorMessage(l10n, error);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final error = _error;
    return Padding(
      padding: EdgeInsets.fromLTRB(
        AppSpace.s6,
        AppSpace.s6,
        AppSpace.s6,
        AppSpace.s6 + MediaQuery.viewInsetsOf(context).bottom,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(l10n.editName, style: AppText.heading),
          const SizedBox(height: AppSpace.s3),
          TextField(
            key: const Key('name-field'),
            controller: _name,
            autofocus: true,
            style: AppText.input,
            decoration: const InputDecoration(
              contentPadding: EdgeInsets.symmetric(horizontal: 14, vertical: 15),
            ),
          ),
          const SizedBox(height: AppSpace.s2),
          Text(error ?? l10n.nameRules, style: error == null ? AppText.caption : AppText.label),
          const SizedBox(height: AppSpace.s4),
          FilledButton(
            key: const Key('save-name'),
            onPressed: withTap(_busy ? null : _save),
            child: Text(l10n.save),
          ),
        ],
      ),
    );
  }
}
