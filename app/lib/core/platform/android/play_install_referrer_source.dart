import 'package:play_install_referrer/play_install_referrer.dart';

import '../install_referrer.dart';

class PlayInstallReferrerSource implements InstallReferrer {
  @override
  Future<String?> read() async {
    try {
      return (await PlayInstallReferrer.installReferrer).installReferrer;
    } on Object {
      // Not installed from Play (sideloaded APK) or the service is busy.
      return null;
    }
  }
}
