/// The shared random generator. Mirrors
/// server/src/modules/puzzles/generators/v1/rng.ts; shared vectors prove it.
const _mask = 0xFFFFFFFF;
const _two32 = 4294967296;

int _imul(int a, int b) => (a * b) & _mask;

int _fmix32(int input) {
  var h = input & _mask;
  h ^= h >> 16;
  h = _imul(h, 0x85ebca6b);
  h ^= h >> 13;
  h = _imul(h, 0xc2b2ae35);
  h ^= h >> 16;
  return h;
}

int _rotl(int x, int k) => ((x << k) & _mask) | (x >> (32 - k));

class Rng {
  Rng(List<int> state) : _s = List<int>.of(state) {
    if (_s.every((word) => word == 0)) _s[0] = 1;
    for (var i = 0; i < 4; i += 1) {
      nextUint32();
    }
  }

  final List<int> _s;

  int nextUint32() {
    final result = _imul(_rotl(_imul(_s[1], 5), 7), 9);
    final t = (_s[1] << 9) & _mask;
    _s[2] ^= _s[0];
    _s[3] ^= _s[1];
    _s[1] ^= _s[2];
    _s[0] ^= _s[3];
    _s[2] ^= t;
    _s[3] = _rotl(_s[3], 11);
    return result;
  }

  /// A whole number from 0 to n-1, with no bias.
  int below(int n) {
    final limit = (_two32 ~/ n) * n;
    var value = nextUint32();
    while (value >= limit) {
      value = nextUint32();
    }
    return value % n;
  }

  /// A whole number from min to max, both included.
  int between(int min, int max) => min + below(max - min + 1);

  T pick<T>(List<T> items) => items[below(items.length)];

  List<T> shuffled<T>(List<T> items) {
    final result = List<T>.of(items);
    for (var i = result.length - 1; i > 0; i -= 1) {
      final j = below(i + 1);
      final held = result[i];
      result[i] = result[j];
      result[j] = held;
    }
    return result;
  }
}

/// item_seed = hash(round_seed, index). The seed is 16 hex characters.
Rng itemRng(String seed, int index) {
  final hi = int.parse(seed.substring(0, 8), radix: 16);
  final lo = int.parse(seed.substring(8, 16), radix: 16);
  final state = <int>[];
  for (var j = 0; j < 4; j += 1) {
    final a = _fmix32((hi + _imul(0x9e3779b9, j + 1)) & _mask);
    final b = _fmix32((lo ^ a) & _mask);
    state.add(_fmix32((b + index + _imul(0x61c88647, j)) & _mask));
  }
  return Rng(state);
}
