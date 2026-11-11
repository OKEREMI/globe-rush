/// How players reach support. The live values come from remote config
/// (`support.email`, `support.whatsapp`); this constant is only the fallback
/// before config has loaded, so changing the address is a config change.
const fallbackSupportEmail = 'support@playgloberush.com';

class SupportContact {
  const SupportContact({required this.email, this.whatsapp});

  /// Reads `support` from the public config values, falling back safely.
  factory SupportContact.fromConfig(Map<String, dynamic>? values) {
    final support = values?['support'];
    if (support is! Map) return const SupportContact(email: fallbackSupportEmail);
    final email = support['email'];
    final whatsapp = support['whatsapp'];
    return SupportContact(
      email: email is String && email.contains('@') ? email : fallbackSupportEmail,
      whatsapp: whatsapp is String && whatsapp.isNotEmpty ? whatsapp : null,
    );
  }

  final String email;

  /// A WhatsApp number in +234… form, when support offers one (later).
  final String? whatsapp;
}
