import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/app_services.dart';
import '../../core/audio/game_sounds.dart';
import '../../core/theme/app_icons.dart';
import '../../core/theme/app_theme.dart';
import '../../l10n/generated/app_localizations.dart';
import '../wallet/money.dart' show formatNaira;
import '../wallet/money_widgets.dart';
import 'support_contact.dart';

/// Screen 21, Help & FAQ (no mockup: styled like Profile.png and Wallet.png).
/// Draft wording for the lawyer to review (outreach pack). Numbers such as the
/// daily cap and review hours come from remote config, never from the app.
/// Under-18 players see no money questions (their wallet is hidden).
class HelpScreen extends StatelessWidget {
  const HelpScreen({required this.services, this.openFirst = false, super.key});

  final AppServices services;

  /// Opens the first question (used to show an answer in golden images).
  final bool openFirst;

  static Future<void> open(BuildContext context, AppServices services) {
    return Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => HelpScreen(services: services)));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final values = services.config.current?.values;
    final adult = services.home.data?.isAdult ?? false;
    final money = adult ? _moneyQuestions(l10n, values) : const <(String, String)>[];
    final play = _playQuestions(l10n);
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(AppSpace.s5, AppSpace.s6, AppSpace.s5, AppSpace.s6),
          children: [
            BackTitleBar(title: l10n.helpFaq),
            const SizedBox(height: AppSpace.s3),
            Text(l10n.helpIntro, style: AppText.mutedBody),
            if (money.isNotEmpty) ...[
              _sectionLabel(l10n.helpSectionMoney),
              _questions('money', money, openFirst: openFirst),
            ],
            _sectionLabel(l10n.helpSectionPlay),
            _questions('play', play, openFirst: openFirst && money.isEmpty),
            _sectionLabel(l10n.helpSectionContact),
            _ContactCard(contact: SupportContact.fromConfig(values)),
          ],
        ),
      ),
    );
  }

  List<(String, String)> _moneyQuestions(AppLocalizations l10n, Map<String, dynamic>? values) {
    final cap = _int(values, 'daily_rp_cap');
    final review = _int(values, 'review_window_hours');
    final firstHold = _int(values, 'first_withdrawal_hold_hours');
    return [
      (l10n.faqEarnQ, cap == null ? l10n.faqEarnANoCap : l10n.faqEarnA(cap)),
      (
        l10n.faqPendingQ,
        review == null || firstHold == null ? l10n.faqPendingANoHours : l10n.faqPendingA(review, firstHold),
      ),
      (l10n.faqVideosQ, l10n.faqVideosA),
      (l10n.faqCashOutQ, l10n.faqCashOutA),
      (l10n.faqMinimumQ, _minimumAnswer(l10n, values)),
      (l10n.faqWithdrawTimeQ, l10n.faqWithdrawTimeA),
      (l10n.faqReturnedQ, l10n.faqReturnedA),
      (l10n.faqRatesQ, l10n.faqRatesA),
      (l10n.faqReviewQ, l10n.faqReviewA),
    ];
  }

  List<(String, String)> _playQuestions(AppLocalizations l10n) => [
    (l10n.faqOfflineQ, l10n.faqOfflineA),
    (l10n.faqDailyQ, l10n.faqDailyA),
    (l10n.faqAgeQ, l10n.faqAgeA),
    (l10n.faqComfortQ, l10n.faqComfortA),
    (l10n.faqReportQ, l10n.faqReportA),
  ];

  /// The minimum payouts from config (`min_payout`, in kobo); still to be set
  /// (`TBD_MIN_PAYOUT_NG`) means the answer says so honestly.
  String _minimumAnswer(AppLocalizations l10n, Map<String, dynamic>? values) {
    final minimum = values?['min_payout'];
    final airtime = minimum is Map ? minimum['airtime'] : null;
    final bank = minimum is Map ? minimum['bank'] : null;
    if (airtime is! int || bank is! int) return l10n.faqMinimumANotSet;
    return l10n.faqMinimumA(formatNaira(airtime), formatNaira(bank));
  }

  static int? _int(Map<String, dynamic>? values, String key) {
    final value = values?[key];
    return value is int && value > 0 ? value : null;
  }

  Widget _sectionLabel(String text) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, AppSpace.s6, 4, AppSpace.s3),
      child: Text(text, style: AppText.mutedLabel.copyWith(fontSize: 14)),
    );
  }

  Widget _questions(String group, List<(String, String)> items, {required bool openFirst}) {
    return WhiteCard(
      padding: const EdgeInsets.symmetric(horizontal: AppSpace.s4, vertical: 4),
      child: Column(
        children: [
          for (var i = 0; i < items.length; i += 1) ...[
            if (i > 0) const Divider(height: 1, thickness: 1, color: AppColors.line),
            FaqItem(
              key: Key('faq-$group-$i'),
              question: items[i].$1,
              answer: items[i].$2,
              initiallyOpen: openFirst && i == 0,
            ),
          ],
        ],
      ),
    );
  }
}

/// One question that opens to show its answer.
class FaqItem extends StatefulWidget {
  const FaqItem({required this.question, required this.answer, this.initiallyOpen = false, super.key});

  final String question;
  final String answer;
  final bool initiallyOpen;

  @override
  State<FaqItem> createState() => _FaqItemState();
}

class _FaqItemState extends State<FaqItem> {
  late bool _open = widget.initiallyOpen;

  void _toggle() => setState(() => _open = !_open);

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          button: true,
          expanded: _open,
          label: widget.question,
          onTap: _toggle,
          excludeSemantics: true,
          child: InkWell(
            onTap: withTap(_toggle),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 56),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 14),
                child: Row(
                  children: [
                    Expanded(child: Text(widget.question, style: AppText.settingTitle)),
                    const SizedBox(width: AppSpace.s2),
                    AnimatedRotation(
                      turns: _open ? 0.5 : 0,
                      duration: const Duration(milliseconds: 150),
                      child: const StrokeIcon(AppIcons.chevronDown, size: 20, color: AppColors.inkMuted),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        if (_open)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpace.s4),
            child: Text(widget.answer, style: AppText.mutedBody),
          ),
      ],
    );
  }
}

/// The support email (and WhatsApp, once config has one), with copy buttons.
/// No new dependency: players copy the address into their own mail app.
class _ContactCard extends StatelessWidget {
  const _ContactCard({required this.contact});

  final SupportContact contact;

  Future<void> _copy(BuildContext context, String text, String done) async {
    await Clipboard.setData(ClipboardData(text: text));
    if (context.mounted) ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(done)));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final whatsapp = contact.whatsapp;
    return WhiteCard(
      padding: const EdgeInsets.all(AppSpace.s5),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(l10n.helpContactBody, style: AppText.mutedBody),
          const SizedBox(height: AppSpace.s4),
          _contactRow(AppIcons.envelope, contact.email, const Key('support-email')),
          const SizedBox(height: AppSpace.s3),
          _copyButton(const Key('copy-email'), l10n.copyEmail, () => _copy(context, contact.email, l10n.emailCopied)),
          if (whatsapp != null) ...[
            const SizedBox(height: AppSpace.s4),
            _contactRow(AppIcons.whatsapp, whatsapp, const Key('support-whatsapp')),
            const SizedBox(height: AppSpace.s3),
            _copyButton(
              const Key('copy-whatsapp'),
              l10n.copyWhatsapp,
              () => _copy(context, whatsapp, l10n.numberCopied),
            ),
          ],
          const SizedBox(height: AppSpace.s4),
          IconNote(icon: AppIcons.shield, color: AppColors.success, text: l10n.helpNeverAsk),
        ],
      ),
    );
  }

  Widget _contactRow(IconDraw icon, String text, Key key) {
    return Row(
      children: [
        IconTile(icon, tint: AppColors.tintBlue, color: AppColors.brandBlue),
        const SizedBox(width: AppSpace.s3),
        Expanded(
          // Large text may wrap a long address: allow a break only after "@".
          // The copy button copies the clean text.
          child: Text(text.replaceFirst('@', '@\u200B'), key: key, style: AppText.bodyStrong),
        ),
      ],
    );
  }

  Widget _copyButton(Key key, String label, VoidCallback onTap) {
    return OutlinedButton.icon(
      key: key,
      onPressed: withTap(onTap),
      icon: const StrokeIcon(AppIcons.copy, size: 18, color: AppColors.brandBlue),
      label: Text(label),
      style: OutlinedButton.styleFrom(
        foregroundColor: AppColors.brandBlue,
        minimumSize: const Size.fromHeight(48),
        textStyle: AppText.secondaryButton,
        side: const BorderSide(color: AppColors.line, width: 2),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.button)),
      ),
    );
  }
}

/// A row that opens Help, used on the Wallet and withdrawal screens.
class HelpLink extends StatelessWidget {
  const HelpLink({required this.services, super.key});

  final AppServices services;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Semantics(
      button: true,
      label: l10n.helpLink,
      onTap: () => HelpScreen.open(context, services),
      excludeSemantics: true,
      child: InkWell(
        key: const Key('help-link'),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        onTap: withTap(() => HelpScreen.open(context, services)),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 48),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpace.s2, vertical: AppSpace.s3),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const StrokeIcon(AppIcons.question, size: 20, color: AppColors.brandBlue),
                const SizedBox(width: AppSpace.s2),
                Flexible(child: Text(l10n.helpLink, style: AppText.cardButton)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
