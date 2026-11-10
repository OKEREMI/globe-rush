import 'package:connectivity_plus/connectivity_plus.dart';

import '../network_type.dart';

class ConnectivityNetworkType implements NetworkType {
  @override
  Future<bool> onWifi() async {
    try {
      final results = await Connectivity().checkConnectivity();
      return results.contains(ConnectivityResult.wifi) || results.contains(ConnectivityResult.ethernet);
    } on Object {
      return false;
    }
  }
}
