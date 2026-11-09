import 'dart:typed_data';

import 'package:share_plus/share_plus.dart';

import '../share_service.dart';

class SharePlusService implements ShareService {
  const SharePlusService();

  @override
  Future<void> shareText(String text) async {
    await SharePlus.instance.share(ShareParams(text: text));
  }

  @override
  Future<void> shareImage(Uint8List png, String text) async {
    await SharePlus.instance.share(
      ShareParams(
        text: text,
        files: [XFile.fromData(png, mimeType: 'image/png', name: 'globe-rush.png')],
        fileNameOverrides: const ['globe-rush.png'],
      ),
    );
  }
}
