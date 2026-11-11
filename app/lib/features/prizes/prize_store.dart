import '../../core/network/api_client.dart';
import '../auth/auth_controller.dart';
import '../rounds/engine/generators.dart' show Json;

class PrizePlace {
  PrizePlace.fromJson(Json json)
    : rank = json['rank'] as int,
      score = json['score'] as int?,
      of = json['of'] as int?,
      rp = json['rp'] as int?,
      isYou = (json['is_you'] as bool?) ?? false;

  final int rank;
  final int? score;
  final int? of;
  final int? rp;
  final bool isYou;
}

class PrizePool {
  PrizePool.fromJson(Json json)
    : id = json['id'] as String,
      sponsor = json['sponsor'] as String,
      mode = json['mode'] as String,
      title = json['title'] as String,
      rules = json['rules'] as String,
      periodStart = json['period_start'] == null ? null : DateTime.parse(json['period_start'] as String),
      periodEnd = DateTime.parse(json['period_end'] as String),
      totalRp = json['total_rp'] as int,
      winnersCount = json['winners_count'] as int,
      prizes = (json['prizes'] as List).cast<int>(),
      status = json['status'] as String,
      you = json['you'] == null ? null : PrizePlace.fromJson(json['you'] as Json),
      top = ((json['top'] as List?) ?? const []).cast<Json>().map(PrizePlace.fromJson).toList(),
      winners = ((json['winners'] as List?) ?? const []).cast<Json>().map(PrizePlace.fromJson).toList(),
      adultsOnly = (json['adults_only'] as bool?) ?? false;

  final String id;
  final String sponsor;
  final String mode;
  final String title;
  final String rules;
  final DateTime? periodStart;
  final DateTime periodEnd;

  /// A prize that is published but hasn't started yet ("Starts [date]").
  bool notStartedAt(DateTime now) => periodStart != null && periodStart!.isAfter(now);
  final int totalRp;
  final int winnersCount;
  final List<int> prizes;
  final String status;
  final PrizePlace? you;
  final List<PrizePlace> top;
  final List<PrizePlace> winners;
  final bool adultsOnly;
}

/// Sponsor prize pools (prompt 14). Places come from the server; boosted and
/// offline rounds never count (rule 1).
class PrizeStore {
  PrizeStore(this._auth);

  final AuthController _auth;

  Future<List<PrizePool>> live() async {
    try {
      final body = await _auth.authorizedGet('/v1/prizes/live');
      return (body!['pools'] as List).cast<Json>().map(PrizePool.fromJson).toList();
    } on ApiException {
      return const [];
    }
  }

  Future<PrizePool> details(String id) async => PrizePool.fromJson((await _auth.authorizedGet('/v1/prizes/$id'))!);
}
