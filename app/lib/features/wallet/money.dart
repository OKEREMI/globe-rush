import 'dart:math';

import 'package:intl/intl.dart';

final _whole = NumberFormat.decimalPattern('en');
final _kobo = NumberFormat('#,##0.00', 'en');

String formatRp(int rp) => _whole.format(rp);

/// Naira from kobo, without ".00" when the amount is whole.
String formatNaira(int kobo) => kobo % 100 == 0 ? _whole.format(kobo ~/ 100) : _kobo.format(kobo / 100);

/// RP to kobo at the country's rate, rounded down, like the server.
int? rpToKobo(Map<String, dynamic>? rate, int rp) {
  if (rate == null) return null;
  return (rp * (rate['minor_units'] as int)) ~/ (rate['rp'] as int);
}

/// The fewest RP worth at least [kobo].
int? koboToRp(Map<String, dynamic>? rate, int? kobo) {
  if (rate == null || kobo == null) return null;
  final perRp = rate['minor_units'] as int;
  final rp = rate['rp'] as int;
  return (kobo * rp + perRp - 1) ~/ perRp;
}

/// A random key so a retried request never pays twice (rule 8).
String newIdempotencyKey([Random? random]) {
  final source = random ?? Random.secure();
  return List.generate(16, (_) => source.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
}

/// "3 Nov" or "Today, 08:14" style labels, in the phone's time zone.
String shortDate(DateTime at) => DateFormat('d MMM', 'en').format(at.toLocal());
String shortDateTime(DateTime at) => DateFormat('d MMM, HH:mm', 'en').format(at.toLocal());
