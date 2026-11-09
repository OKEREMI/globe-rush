import 'dart:async';

import 'package:flutter/widgets.dart';

import 'round_repository.dart';

const defaultSyncRetry = Duration(seconds: 30);
const defaultSyncedShown = Duration(seconds: 3);

/// Uploads saved rounds at every right moment and reports what is waiting:
/// when Home opens, when the app returns to the foreground, and, while rounds
/// are waiting, on a timer that notices the connection coming back.
class RoundSync extends ChangeNotifier with WidgetsBindingObserver {
  RoundSync(this._rounds, {this.retry = defaultSyncRetry, this.syncedShown = defaultSyncedShown});

  final RoundRepository _rounds;
  final Duration retry;
  final Duration syncedShown;

  int waiting = 0;
  bool justSynced = false;

  bool _started = false;
  bool _running = false;
  bool _runAgain = false;
  Timer? _retryTimer;
  Timer? _syncedTimer;

  /// Called once a player is signed in. Safe to call repeatedly.
  void start() {
    if (!_started) {
      _started = true;
      WidgetsBinding.instance.addObserver(this);
    }
    sync();
  }

  void stop() {
    if (_started) WidgetsBinding.instance.removeObserver(this);
    _started = false;
    _retryTimer?.cancel();
    _retryTimer = null;
    _syncedTimer?.cancel();
    _syncedTimer = null;
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) sync();
  }

  /// Re-reads how many rounds are saved, without uploading.
  Future<void> refreshCount() async {
    _setWaiting(await _rounds.pendingCount());
  }

  Future<void> sync() async {
    if (_running) {
      _runAgain = true;
      return;
    }
    _running = true;
    try {
      final before = await _rounds.pendingCount();
      await _rounds.syncInBackground();
      final after = await _rounds.pendingCount();
      _setWaiting(after);
      if (before > 0 && after == 0) _showSynced();
    } finally {
      _running = false;
    }
    if (_runAgain) {
      _runAgain = false;
      await sync();
    }
  }

  void _setWaiting(int count) {
    if (count > 0) {
      _retryTimer ??= Timer.periodic(retry, (_) => sync());
    } else {
      _retryTimer?.cancel();
      _retryTimer = null;
    }
    if (count != waiting) {
      waiting = count;
      notifyListeners();
    }
  }

  void _showSynced() {
    justSynced = true;
    notifyListeners();
    _syncedTimer?.cancel();
    _syncedTimer = Timer(syncedShown, () {
      justSynced = false;
      notifyListeners();
    });
  }
}
