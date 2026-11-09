import 'rng.dart';

/// Generator version 1. Mirrors server/src/modules/puzzles/generators/v1;
/// the shared vectors in /shared/puzzle-vectors/v1 prove the two agree.
/// Items are plain JSON-shaped maps, the same shape the server produces.
typedef Json = Map<String, dynamic>;

const generatorVersion = 1;
const arrowShape = 8;

Json bandFor(List<dynamic> bands, int level) {
  for (final band in bands.cast<Json>()) {
    final levels = (band['levels'] as List).cast<int>();
    if (level >= levels[0] && level <= levels[1]) return band;
  }
  throw StateError('No rules for level $level');
}

Json generate(String type, String seed, int index, int level, Json rules) {
  final rng = itemRng(seed, index);
  return switch (type) {
    'what_comes_next' => _whatComesNext(rng, level, rules),
    'number_balance' => _numberBalance(rng, level, rules),
    _ => _rotateFit(rng, level, rules),
  };
}

// ---------------------------------------------------------- What Comes Next

const _basicShapes = [0, 1, 2, 3, 4, 5, 6, 7];
const _colorCount = 6;
const _shapeRulePeriods = {'repeat': 2, 'cycle3': 3, 'skip5': 5};

String _axisOf(String rule) {
  if (_shapeRulePeriods.containsKey(rule)) return 'shape';
  if (rule == 'rotation') return 'rotation';
  if (rule == 'size') return 'size';
  return 'count';
}

/// Colour only ever repeats another feature, so no puzzle depends on it.
class _Plan {
  _Plan(Json band, Rng rng)
    : rules = rng.pick(
        (band['rule_sets'] as List).map((set) => (set as List).cast<String>()).toList(),
      ),
      shapes = rng.shuffled(_basicShapes),
      startRotation = rng.below(4),
      direction = rng.pick(const [1, 3]),
      palette = rng.shuffled(const [0, 1, 2, 3, 4, 5]);

  final List<String> rules;
  final List<int> shapes;
  final int startRotation;
  final int direction;
  final List<int> palette;

  int get fixedShape => rules.contains('rotation') ? arrowShape : shapes[0];
}

Json _bare(int shape, int rotation, int size, int count) {
  return {'shape': shape, 'rotation': rotation, 'size': size, 'count': count};
}

int _colorOf(Json tile, _Plan plan) {
  final value = switch (_axisOf(plan.rules.first)) {
    'shape' => plan.shapes.indexOf(tile['shape'] as int),
    'rotation' => tile['rotation'] as int,
    'size' => tile['size'] as int,
    _ => (tile['count'] as int) - 1,
  };
  return plan.palette[value % _colorCount];
}

Json _withColor(Json tile, _Plan plan) => {...tile, 'color': _colorOf(tile, plan)};

Json _tileAt(_Plan plan, int position) {
  var shape = plan.fixedShape;
  var rotation = 0;
  var size = 1;
  var count = 1;
  for (final rule in plan.rules) {
    final period = _shapeRulePeriods[rule];
    if (period != null) {
      final step = rule == 'skip5' ? 2 : 1;
      shape = plan.shapes[(position * step) % period];
    }
    if (rule == 'rotation') {
      rotation = (plan.startRotation + plan.direction * position) % 4;
    }
    if (rule == 'size') size = position % 3;
    if (rule == 'count') count = 1 + position;
    if (rule == 'count_cycle') count = 1 + (position % 3);
  }
  return _withColor(_bare(shape, rotation, size, count), plan);
}

List<Json> _alternatives(String axis, Json correct, List<int> shapes) {
  final shape = correct['shape'] as int;
  final rotation = correct['rotation'] as int;
  final size = correct['size'] as int;
  final count = correct['count'] as int;
  return switch (axis) {
    'shape' => [
      for (final s in shapes)
        if (s != shape) _bare(s, rotation, size, count),
    ],
    'rotation' => [
      for (final d in const [1, 2, 3]) _bare(shape, (rotation + d) % 4, size, count),
    ],
    'size' => [
      for (final s in const [0, 1, 2])
        if (s != size) _bare(shape, rotation, s, count),
    ],
    _ => [
      for (final c in [count + 1, count + 2, count - 1])
        if (c > 0) _bare(shape, rotation, size, c),
    ],
  };
}

String _tileKey(Json t) => '${t['shape']}/${t['rotation']}/${t['size']}/${t['count']}';

List<Json> _tileDistractors(_Plan plan, Json correct, int needed, Rng rng) {
  final axes = plan.rules.map(_axisOf).toSet();
  final ruleCandidates = rng.shuffled([
    for (final axis in axes) ..._alternatives(axis, correct, plan.shapes.sublist(0, 5)),
  ]);
  final fallback = rng.shuffled(_alternatives('shape', correct, _basicShapes));
  final seen = {_tileKey(correct)};
  final chosen = <Json>[];
  for (final candidate in [...ruleCandidates, ...fallback]) {
    if (chosen.length == needed) break;
    if (!seen.add(_tileKey(candidate))) continue;
    chosen.add(_withColor(candidate, plan));
  }
  return chosen;
}

Json _whatComesNext(Rng rng, int level, Json rules) {
  final band = bandFor(rules['what_comes_next'] as List, level);
  final plan = _Plan(band, rng);
  final tileCount = band['tiles'] as int;
  final tiles = [for (var p = 0; p < tileCount; p += 1) _tileAt(plan, p)];
  final correct = _tileAt(plan, tileCount);
  final needed = (band['options'] as int) - 1;
  final order = rng.shuffled([correct, ..._tileDistractors(plan, correct, needed, rng)]);
  return {
    'type': 'what_comes_next',
    'level': level,
    'tiles': tiles,
    'options': order,
    'answer': order.indexOf(correct),
  };
}

// ----------------------------------------------------------- Number Balance

class _Equation {
  const _Equation(this.values, this.slotPositions, this.ops, this.right);
  final List<int> values;
  final List<int> slotPositions;
  final List<String> ops;
  final int right;
}

const _maxAttempts = 200;

/// Applies × before + and −.
int evaluate(List<int> values, List<String> ops) {
  final terms = <int>[values[0]];
  final signs = <String>[];
  for (var index = 0; index < ops.length; index += 1) {
    final next = values[index + 1];
    if (ops[index] == '*') {
      terms[terms.length - 1] *= next;
    } else {
      signs.add(ops[index]);
      terms.add(next);
    }
  }
  var sum = terms[0];
  for (var i = 1; i < terms.length; i += 1) {
    sum = signs[i - 1] == '-' ? sum - terms[i] : sum + terms[i];
  }
  return sum;
}

_Equation _buildEquation(String form, int max, Rng rng) {
  if (form == 'a+_') {
    final total = rng.between(2, max);
    final a = rng.between(1, total - 1);
    return _Equation([a, total - a], const [1], const ['+'], total);
  }
  if (form == '_+_') {
    final total = rng.between(3, max);
    final x = rng.between(1, total - 1);
    return _Equation([x, total - x], const [0, 1], const ['+'], total);
  }
  if (form == '_-_') {
    final x = rng.between(2, max);
    final y = rng.between(1, x - 1);
    return _Equation([x, y], const [0, 1], const ['-'], x - y);
  }
  final m = rng.between(2, 5);
  final x = rng.between(1, (max - 1) ~/ m);
  final y = rng.between(1, max - m * x);
  final slots = form == '_*m+_' ? const [0, 2] : const [0, 1, 2];
  return _Equation([x, m, y], slots, const ['*', '+'], m * x + y);
}

List<int>? _buildTray(List<int> correct, int size, int max, Rng rng) {
  if (correct.toSet().length != correct.length) return null;
  final tray = List<int>.of(correct);
  var guard = 0;
  while (tray.length < size) {
    guard += 1;
    if (guard > 100) return null;
    final offset = rng.between(1, 3) * rng.pick<int>(const [1, -1]);
    final value = rng.pick(correct) + offset;
    if (value >= 1 && value <= max && !tray.contains(value)) tray.add(value);
  }
  return rng.shuffled(tray);
}

List<List<int>> _placements(int trayLength, int slots) {
  if (slots == 0) return [<int>[]];
  return [
    for (final rest in _placements(trayLength, slots - 1))
      for (var index = 0; index < trayLength; index += 1)
        if (!rest.contains(index)) [...rest, index],
  ];
}

int _balancingSetCount(_Equation equation, List<int> tray) {
  final sets = <String>{};
  for (final placement in _placements(tray.length, equation.slotPositions.length)) {
    final values = List<int>.of(equation.values);
    for (var slot = 0; slot < equation.slotPositions.length; slot += 1) {
      values[equation.slotPositions[slot]] = tray[placement[slot]];
    }
    if (evaluate(values, equation.ops) == equation.right) {
      sets.add((List<int>.of(placement)..sort()).join(','));
    }
  }
  return sets.length;
}

Json? _balanceAttempt(Json band, int level, Rng rng) {
  final forms = (band['forms'] as List).cast<String>();
  final max = band['max'] as int;
  final equation = _buildEquation(rng.pick(forms), max, rng);
  final correct = [for (final p in equation.slotPositions) equation.values[p]];
  final tray = _buildTray(correct, band['tray'] as int, max, rng);
  if (tray == null || _balancingSetCount(equation, tray) != 1) return null;
  return {
    'type': 'number_balance',
    'level': level,
    'display': band['display'],
    'left': [
      for (var p = 0; p < equation.values.length; p += 1)
        equation.slotPositions.contains(p) ? null : equation.values[p],
    ],
    'ops': equation.ops,
    'right': equation.right,
    'tray': tray,
    'slots': correct.length,
    'answer': [for (final value in correct) tray.indexOf(value)],
  };
}

Json _numberBalance(Rng rng, int level, Json rules) {
  final band = bandFor(rules['number_balance'] as List, level);
  for (var tries = 0; tries < _maxAttempts; tries += 1) {
    final item = _balanceAttempt(band, level, rng);
    if (item != null) return item;
  }
  throw StateError('Could not build a Number Balance item at level $level');
}

bool balances(Json item, List<int> placed) {
  final tray = (item['tray'] as List).cast<int>();
  var slot = 0;
  final values = [
    for (final value in item['left'] as List) value == null ? tray[placed[slot++]] : value as int,
  ];
  return evaluate(values, (item['ops'] as List).cast<String>()) == item['right'];
}

// ------------------------------------------------------------- Rotate & Fit

typedef Cell = List<int>;

const _rotateMaxAttempts = 300;
const _neighbours = <Cell>[
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

int _byRowThenColumn(Cell a, Cell b) => a[1] != b[1] ? a[1] - b[1] : a[0] - b[0];

List<Cell> normalizeCells(List<Cell> cells) {
  final minX = cells.map((c) => c[0]).reduce((a, b) => a < b ? a : b);
  final minY = cells.map((c) => c[1]).reduce((a, b) => a < b ? a : b);
  return [
    for (final c in cells) [c[0] - minX, c[1] - minY],
  ]..sort(_byRowThenColumn);
}

List<Cell> rotateCells(List<Cell> cells, int quarters) {
  var result = cells;
  for (var i = 0; i < ((quarters % 4) + 4) % 4; i += 1) {
    result = [
      for (final c in result) [-c[1], c[0]],
    ];
  }
  return normalizeCells(result);
}

String _key(List<Cell> cells) => cells.map((c) => '${c[0]},${c[1]}').join(';');

String _canonical(List<Cell> cells) {
  return ([for (var q = 0; q < 4; q += 1) _key(rotateCells(cells, q))]..sort()).first;
}

List<Cell> _mirror(List<Cell> cells) {
  return normalizeCells([
    for (final c in cells) [-c[0], c[1]],
  ]);
}

bool _has(List<Cell> cells, int x, int y) => cells.any((c) => c[0] == x && c[1] == y);

List<Cell> _frontier(List<Cell> cells) {
  final found = <Cell>[];
  for (final c in cells) {
    for (final n in _neighbours) {
      final x = c[0] + n[0];
      final y = c[1] + n[1];
      if (!_has(cells, x, y) && !_has(found, x, y)) found.add([x, y]);
    }
  }
  return found..sort(_byRowThenColumn);
}

bool _isConnected(List<Cell> cells) {
  final seen = <Cell>[cells[0]];
  for (var i = 0; i < seen.length; i += 1) {
    for (final n in _neighbours) {
      final x = seen[i][0] + n[0];
      final y = seen[i][1] + n[1];
      if (_has(cells, x, y) && !_has(seen, x, y)) seen.add([x, y]);
    }
  }
  return seen.length == cells.length;
}

List<Cell> _grow(List<Cell> from, int size, Rng rng) {
  final cells = List<Cell>.of(from);
  while (cells.length < size) {
    cells.add(rng.pick(_frontier(cells)));
  }
  return normalizeCells(cells);
}

int _maxX(List<Cell> cells) => cells.map((c) => c[0]).reduce((a, b) => a > b ? a : b);
int _maxY(List<Cell> cells) => cells.map((c) => c[1]).reduce((a, b) => a > b ? a : b);

int _extent(List<Cell> cells) {
  final x = _maxX(cells) + 1;
  final y = _maxY(cells) + 1;
  return x > y ? x : y;
}

bool _isChiral(List<Cell> cells) => _canonical(cells) != _canonical(_mirror(cells));

List<String> _distractorKinds(Json band) => (band['distractors'] as List).cast<String>();

List<Cell>? _makePiece(Json band, Rng rng) {
  final size = rng.between(band['piece_min'] as int, band['piece_max'] as int);
  final piece = _grow(const [
    [0, 0],
  ], size, rng);
  if (_extent(piece) > (band['grid'] as int)) return null;
  return _distractorKinds(band).contains('mirror') && !_isChiral(piece) ? null : piece;
}

List<Cell>? _oneOff(List<Cell> piece, Rng rng) {
  final without = rng.below(piece.length);
  final rest = [
    for (var i = 0; i < piece.length; i += 1)
      if (i != without) piece[i],
  ];
  if (!_isConnected(rest)) return null;
  return normalizeCells([...rest, rng.pick(_frontier(rest))]);
}

List<Cell>? _distractor(String kind, List<Cell> piece, Json band, Rng rng) {
  if (kind == 'mirror') return _mirror(piece);
  if (kind == 'one_off') return _oneOff(piece, rng);
  if (kind == 'wrong_size') return _grow(piece, piece.length + 1, rng);
  final low = (band['piece_min'] as int) - 1;
  final size = rng.between(low > 2 ? low : 2, (band['piece_max'] as int) + 1);
  return _grow(const [
    [0, 0],
  ], size, rng);
}

int _displayRotation(Json band, Rng rng) {
  return switch (band['rotation'] as String) {
    'none' => 0,
    'quarter_half' => rng.between(1, 2),
    'player' => rng.between(1, 3),
    _ => rng.below(4),
  };
}

List<Cell> _place(List<Cell> piece, Json band, Rng rng) {
  final grid = band['grid'] as int;
  final dx = rng.below(grid - _maxX(piece));
  final dy = rng.below(grid - _maxY(piece));
  return [
    for (final c in piece) [c[0] + dx, c[1] + dy],
  ];
}

bool _touches(List<Cell> a, List<Cell> b) {
  return a.any(
    (c) => _has(b, c[0], c[1]) || _neighbours.any((n) => _has(b, c[0] + n[0], c[1] + n[1])),
  );
}

(List<List<Cell>>, List<Cell>)? _layout(Json band, Rng rng) {
  final first = _makePiece(band, rng);
  if (first == null) return null;
  final firstPlaced = _place(first, band, rng);
  if (band['pieces'] == 1) {
    return ([first], List<Cell>.of(firstPlaced)..sort(_byRowThenColumn));
  }
  final second = _makePiece(band, rng);
  if (second == null || _canonical(second) == _canonical(first)) return null;
  final secondPlaced = _place(second, band, rng);
  if (_touches(firstPlaced, secondPlaced)) return null;
  return ([first, second], [...firstPlaced, ...secondPlaced]..sort(_byRowThenColumn));
}

List<List<Cell>>? _chooseDistractors(List<List<Cell>> pieces, Json band, Rng rng) {
  final needed = (band['options'] as int) - pieces.length;
  final used = pieces.map(_canonical).toSet();
  final chosen = <List<Cell>>[];
  for (final kind in _distractorKinds(band)) {
    if (chosen.length == needed) break;
    final candidate = _distractor(kind, pieces[0], band, rng);
    if (candidate != null && used.add(_canonical(candidate))) chosen.add(candidate);
  }
  for (var guard = 0; chosen.length < needed && guard < 40; guard += 1) {
    final candidate = _distractor('different', pieces[0], band, rng)!;
    if (used.add(_canonical(candidate))) chosen.add(candidate);
  }
  return chosen.length == needed ? chosen : null;
}

Json? _rotateAttempt(Json band, int level, Rng rng) {
  final built = _layout(band, rng);
  if (built == null) return null;
  final (pieces, gap) = built;
  final others = _chooseDistractors(pieces, band, rng);
  if (others == null) return null;
  final all = rng.shuffled([...pieces, ...others]);
  return {
    'type': 'rotate_fit',
    'level': level,
    'grid': band['grid'],
    'gap': gap,
    'options': [
      for (final cells in all) {'cells': cells, 'rotation': _displayRotation(band, rng)},
    ],
    'answer': [for (final piece in pieces) all.indexOf(piece)],
    'player_rotates': band['rotation'] == 'player',
  };
}

Json _rotateFit(Rng rng, int level, Json rules) {
  final band = bandFor(rules['rotate_fit'] as List, level);
  for (var tries = 0; tries < _rotateMaxAttempts; tries += 1) {
    final item = _rotateAttempt(band, level, rng);
    if (item != null) return item;
  }
  throw StateError('Could not build a Rotate & Fit item at level $level');
}

List<Cell> cellsOf(Json option) {
  return [for (final c in option['cells'] as List) (c as List).cast<int>()];
}

bool piecesCorrect(Json item, List<Json> pieces) {
  final answer = (item['answer'] as List).cast<int>();
  if (pieces.length != answer.length) return false;
  final chosen = pieces.map((p) => p['option'] as int).toList()..sort();
  final expected = List<int>.of(answer)..sort();
  for (var i = 0; i < chosen.length; i += 1) {
    if (chosen[i] != expected[i]) return false;
  }
  final options = (item['options'] as List).cast<Json>();
  return pieces.every((piece) {
    final option = options[piece['option'] as int];
    final rotations = piece['rotations'] as int;
    if (item['player_rotates'] != true) return rotations == 0;
    final cells = cellsOf(option);
    return _key(rotateCells(cells, (option['rotation'] as int) + rotations)) == _key(cells);
  });
}

bool isCorrect(Json item, Json move) {
  return switch (item['type']) {
    'number_balance' => balances(item, (move['placed'] as List).cast<int>()),
    'rotate_fit' => piecesCorrect(item, (move['pieces'] as List).cast<Json>()),
    _ => move['choice'] == item['answer'],
  };
}
