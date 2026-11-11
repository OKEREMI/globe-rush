import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_crashlytics/firebase_crashlytics.dart';
import 'package:flutter/foundation.dart';

import '../crash_reporter.dart';

class FirebaseCrashReporter implements CrashReporter {
  bool _ready = false;

  @override
  Future<void> start() async {
    try {
      // Reads google-services.json; without it (a build without the file) nothing is sent.
      await Firebase.initializeApp();
    } on Object {
      return;
    }
    _ready = true;
    final crashlytics = FirebaseCrashlytics.instance;
    FlutterError.onError = crashlytics.recordFlutterFatalError;
    PlatformDispatcher.instance.onError = (error, stack) {
      crashlytics.recordError(error, stack, fatal: true);
      return true;
    };
  }

  @override
  Future<void> setEnabled(bool enabled) async {
    if (!_ready) return;
    await FirebaseCrashlytics.instance.setCrashlyticsCollectionEnabled(enabled);
  }
}
