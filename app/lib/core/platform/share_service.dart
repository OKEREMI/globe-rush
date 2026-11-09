import 'dart:typed_data';

/// Opens the system share sheet. See `android/share_plus_service.dart`.
abstract interface class ShareService {
  Future<void> shareText(String text);
  Future<void> shareImage(Uint8List png, String text);
}

/// Linux preview stand-in: there is no share sheet to open.
class NoShareService implements ShareService {
  @override
  Future<void> shareText(String text) async {}

  @override
  Future<void> shareImage(Uint8List png, String text) async {}
}
