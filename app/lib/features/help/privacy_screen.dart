import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/app_services.dart';
import '../../core/audio/game_sounds.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../profile/delete_account_sheet.dart' show deleteRed;
import '../wallet/money_widgets.dart';
import 'support_contact.dart';

/// What the Privacy screen asks Profile to do when it closes.
enum PrivacyAction { deleteAccount }

/// Privacy and data (no mockup: styled like Profile.png). A plain summary of
/// what we keep and why, drafted for the lawyer to review (outreach pack);
/// the full Privacy Policy replaces the draft note before launch.
class PrivacyScreen extends StatelessWidget {
  const PrivacyScreen({required this.services, super.key});

  final AppServices services;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final values = services.config.current?.values;
    final adult = services.home.data?.isAdult ?? false;
    final days = values?['network_retention_days'];
    final rows = <(IconDraw, String, String)>[
      (AppIcons.phone, l10n.privacyPhoneTitle, l10n.privacyPhoneBody),
      (AppIcons.calendar, l10n.privacyAgeTitle, l10n.privacyAgeBody),
      (AppIcons.playCircle, l10n.privacyPlayTitle, l10n.privacyPlayBody),
      (
        AppIcons.shield,
        l10n.privacyChecksTitle,
        days is int && days > 0 ? l10n.privacyChecksBody(days) : l10n.privacyChecksBodyNoDays,
      ),
      if (adult) (AppIcons.bank, l10n.privacyPayoutTitle, l10n.privacyPayoutBody),
      (AppIcons.bars, l10n.privacyEventsTitle, l10n.privacyEventsBody),
      (AppIcons.info, l10n.privacyCrashTitle, l10n.privacyCrashBody),
      (AppIcons.image, l10n.privacyAdsTitle, l10n.privacyAdsBody),
    ];
    final never = [l10n.privacyNeverSell, l10n.privacyNeverPermissions, l10n.privacyNeverShare];
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(AppSpace.s5, AppSpace.s6, AppSpace.s5, AppSpace.s6),
          children: [
            BackTitleBar(title: l10n.privacyData),
            const SizedBox(height: AppSpace.s3),
            Text(l10n.privacyIntro, style: AppText.mutedBody),
            _label(l10n.privacyKeepTitle),
            WhiteCard(
              padding: const EdgeInsets.symmetric(horizontal: AppSpace.s4, vertical: 4),
              child: Column(
                children: [
                  for (var i = 0; i < rows.length; i += 1) ...[
                    if (i > 0) const Divider(height: 1, thickness: 1, color: AppColors.line),
                    _row(rows[i].$1, rows[i].$2, rows[i].$3),
                  ],
                ],
              ),
            ),
            _label(l10n.privacyNeverTitle),
            WhiteCard(
              padding: const EdgeInsets.all(AppSpace.s4),
              child: Column(
                children: [
                  for (var i = 0; i < never.length; i += 1) ...[
                    if (i > 0) const SizedBox(height: AppSpace.s3),
                    IconNote(icon: AppIcons.check, color: AppColors.success, text: never[i]),
                  ],
                ],
              ),
            ),
            _label(l10n.privacyChoicesTitle),
            _ChoicesCard(contact: SupportContact.fromConfig(values)),
            const SizedBox(height: AppSpace.s5),
            Text(
              l10n.privacyDraftNote,
              key: const Key('privacy-draft-note'),
              style: AppText.caption.copyWith(fontSize: 13),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }

  Widget _label(String text) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, AppSpace.s6, 4, AppSpace.s3),
      child: Text(text, style: AppText.mutedLabel.copyWith(fontSize: 14)),
    );
  }

  Widget _row(IconDraw icon, String title, String body) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 14),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          IconTile(icon, tint: AppColors.tintBlue, color: AppColors.brandBlue, size: 36),
          const SizedBox(width: AppSpace.s3),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: AppText.settingTitle),
                const SizedBox(height: 4),
                Text(body, style: AppText.caption.copyWith(fontSize: 14, height: 20 / 14)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Ask for a copy of your data (by email) or delete the account.
class _ChoicesCard extends StatelessWidget {
  const _ChoicesCard({required this.contact});

  final SupportContact contact;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return WhiteCard(
      padding: const EdgeInsets.all(AppSpace.s5),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(l10n.privacyCopyTitle, style: AppText.settingTitle),
          const SizedBox(height: 4),
          Text(l10n.privacyCopyBody, style: AppText.mutedBody),
          const SizedBox(height: AppSpace.s2),
          Text(contact.email.replaceFirst('@', '@​'), key: const Key('privacy-email'), style: AppText.bodyStrong),
          const SizedBox(height: AppSpace.s3),
          OutlinedButton.icon(
            key: const Key('privacy-copy-email'),
            onPressed: withTap(() async {
              await Clipboard.setData(ClipboardData(text: contact.email));
              if (context.mounted) {
                ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(l10n.emailCopied)));
              }
            }),
            icon: const StrokeIcon(AppIcons.copy, size: 18, color: AppColors.brandBlue),
            label: Text(l10n.copyEmail),
            style: OutlinedButton.styleFrom(
              foregroundColor: AppColors.brandBlue,
              minimumSize: const Size.fromHeight(48),
              textStyle: AppText.secondaryButton,
              side: const BorderSide(color: AppColors.line, width: 2),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.button)),
            ),
          ),
          const SizedBox(height: AppSpace.s5),
          const Divider(height: 1, thickness: 1, color: AppColors.line),
          const SizedBox(height: AppSpace.s4),
          Text(l10n.privacyDeleteTitle, style: AppText.settingTitle),
          const SizedBox(height: 4),
          Text(l10n.privacyDeleteBody, style: AppText.mutedBody),
          const SizedBox(height: AppSpace.s2),
          TextButton(
            key: const Key('privacy-delete'),
            onPressed: withTap(() => Navigator.of(context).pop(PrivacyAction.deleteAccount)),
            style: TextButton.styleFrom(foregroundColor: deleteRed, minimumSize: const Size(44, 48)),
            child: Text(l10n.deleteAccount, style: AppText.secondaryButton.copyWith(color: deleteRed, fontSize: 16)),
          ),
        ],
      ),
    );
  }
}
