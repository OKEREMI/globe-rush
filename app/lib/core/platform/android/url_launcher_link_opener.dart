import 'package:url_launcher/url_launcher.dart';

import '../link_opener.dart';

class UrlLauncherLinkOpener implements LinkOpener {
  const UrlLauncherLinkOpener();

  @override
  Future<bool> open(String url) async {
    try {
      return await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
    } on Object {
      return false;
    }
  }
}
