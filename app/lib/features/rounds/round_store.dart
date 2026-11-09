import 'dart:convert';
import 'dart:io';

import 'package:path_provider/path_provider.dart';

import 'engine/generators.dart' show Json;

/// Keeps finished rounds until the server has them.
abstract interface class RoundStore {
  Future<void> save(Json round);
  Future<List<Json>> pending();
  Future<void> delete(String seed);
  Future<void> clear();
}

class InMemoryRoundStore implements RoundStore {
  final _rounds = <String, Json>{};

  @override
  Future<void> save(Json round) async => _rounds[round['seed'] as String] = round;

  @override
  Future<List<Json>> pending() async {
    return _rounds.values.toList()..sort(_byEndTime);
  }

  @override
  Future<void> delete(String seed) async => _rounds.remove(seed);

  @override
  Future<void> clear() async => _rounds.clear();
}

int _byEndTime(Json a, Json b) {
  return (a['device_ended_ms'] as int).compareTo(b['device_ended_ms'] as int);
}

/// One file per round. Each is written to a temporary name and then renamed,
/// so a killed app leaves either the whole round or nothing.
class FileRoundStore implements RoundStore {
  FileRoundStore(this._directory);

  factory FileRoundStore.inAppSupport() {
    return FileRoundStore(() async {
      final base = await getApplicationSupportDirectory();
      return Directory('${base.path}/pending_rounds');
    });
  }

  final Future<Directory> Function() _directory;

  Future<Directory> _ready() async {
    final directory = await _directory();
    await directory.create(recursive: true);
    return directory;
  }

  @override
  Future<void> save(Json round) async {
    final directory = await _ready();
    final seed = round['seed'] as String;
    final temporary = File('${directory.path}/$seed.tmp');
    await temporary.writeAsString(jsonEncode(round), flush: true);
    await temporary.rename('${directory.path}/$seed.json');
  }

  @override
  Future<List<Json>> pending() async {
    final directory = await _ready();
    final rounds = <Json>[];
    await for (final entry in directory.list()) {
      if (entry is File && entry.path.endsWith('.json')) {
        rounds.add(jsonDecode(await entry.readAsString()) as Json);
      }
    }
    return rounds..sort(_byEndTime);
  }

  @override
  Future<void> delete(String seed) async {
    final file = File('${(await _ready()).path}/$seed.json');
    if (await file.exists()) await file.delete();
  }

  @override
  Future<void> clear() async {
    final directory = await _ready();
    await directory.delete(recursive: true);
  }
}
