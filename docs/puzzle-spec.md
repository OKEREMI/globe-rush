# Globe Rush — Puzzle Spec (v1)

Three puzzle types launch in v1: What Comes Next (pattern matching), Number Balance (number logic) and Rotate & Fit (spatial), all played with one thumb. Every puzzle is generated from a seed, played with no text, and scored again on the server from the player's moves.

## Shared rules

A Quick Round is 60 seconds of short puzzles ("items") of one type, solved one after another. The score rewards correct answers, speed and streaks. The same generator code runs on the app and the server, so the server can rebuild every item from the seed.

### Seeds and generation

- Each round gets a 64-bit `round_seed` from the server, sent as 16 hex characters and split into two 32-bit halves. Item *i* mixes the halves and *i* with MurmurHash3's `fmix32` to fill the generator state. No 64-bit arithmetic is used.
- One shared generator (xoshiro128\*\*) implemented identically in Dart and TypeScript. Test vectors in `/shared/puzzle-vectors/` must pass in both; a published version's vectors are frozen.
- Generators are pure functions: `generate(type, item_seed, level) → item`. No device time, locale or randomness outside the seed.
- Level tables, round length, item limits and scoring numbers live in the versioned rules file `/shared/puzzle-rules/`. Each seed records its `generator` (code) and `rules_version` (data), and a round is always scored with the versions on its seed. Offline seeds expire after 14 days; the server keeps a generator for at least 44 days after its last seed.

### Scoring

Each correct item scores:

```
base  = 50 + 10 × L
speed = 10000 + 5000 × max(0, target − t) ÷ target      (whole-number division, t in ms)
combo = 10000 + 1000 × min(c, 5)
item  = base × speed × combo ÷ 100000000                (whole-number division)
```

- *L* = item level (1–10); base(L) = 50 + 10 × L.
- *t* = seconds taken; t_target(L) is set per type (tables below). Faster than target earns up to +50%.
- *c* = correct answers in a row before this one; up to +50%.
- A wrong answer scores 0, resets the combo, and locks input for 1.5 s.
- Round score = sum of item scores. Accuracy = correct ÷ attempted, in hundredths of a percent.
- Stars: 1 star for any finish, 2 for accuracy ≥ 80%, 3 for accuracy ≥ 90% and a personal-best or top-quartile score.

### Difficulty levels

Each type has levels 1–10. Within a round, the level starts at the player's rating level and moves up one after 3 correct in a row and down one after 2 wrong in a row (capped ±2 from the start).

### Server verification

The app submits `round_seed`, any boosts used, and for each item the monotonic times it was shown and answered plus its answer: `choice` (What Comes Next), `placed` tile indexes (Number Balance), or `pieces` with `option` and `rotations` (Rotate & Fit). The server takes the type, level and versions from the seed. The server regenerates each item, checks the answer, applies the level rule and recomputes the score. The client's score is display-only.

### Boosts, offline rounds and rewards

- A Quick Round that uses a +10 seconds or hint boost earns XP only: no RP and no prize rank. +10 seconds makes that round 70 s; a hint lights up the right answer once in that round.
- Boosts are chosen when the round starts and spent then (an abandoned round doesn't refund them). Offline rounds and Practice can't use boosts.
- The Daily Puzzle has no boosts in v1 (decision G25).
- A streak save keeps the streak going but adds nothing to the count and pays no streak XP or RP for the saved day (decision G29).
- Offline rounds never count toward prize rankings.

### Lives and continues (Quick Rounds)

- Every Quick Round starts with `lives_per_round` lives (3). Each wrong answer costs one life. The round ends when time runs out or lives reach 0.
- The lives settings are copied onto the seed when it is issued. Seeds issued before lives existed have none and verify as before.
- **Game Over** (0 lives, time left): the round clock stops and the puzzle is hidden. The player can watch a video for `continue_lives` more lives (2), at most `max_continues_per_round` (1) times, or end the round. When play resumes, a fresh item appears, never the one answered wrong.
- The app tells the server when Game Over begins; the server allows at most `continue_max_pause_ms` (3 minutes) between that and the continue, by its own clock.
- The server counts lives itself from the moves. The move that reaches 0 lives is the Game Over move. Moves after it are accepted only if the server holds a continue record for that seed; more moves after a second 0 reject the round.
- **What counts:** the score up to and including the Game Over move (`ranked_score`) decides RP and prize rank. The full score, shown to the player, and the XP include the moves after a continue. The combo restarts after a continue.
- Practice and the Daily Puzzle have no lives. Offline rounds have lives, but Game Over offers no continue there.
- **Challenges** (which can pay RP) see only the moves that may earn RP: a boosted round (+10 seconds or hint) moves no challenge, and a continued round counts only its moves up to Game Over (correct answers, best combo and stars from those moves).

### Visual vocabulary

- 48 icons in 8 groups (fruit, animals, transport, weather, tools, food, sports, nature), plus 8 basic shapes and the digits 0–9 with + − × (the only characters allowed in play).
- 6 colours chosen to differ in lightness as well as hue. **Every puzzle must be solvable without colour:** colour only repeats another feature, and no two options may differ in colour alone.
- Icons are flat vector, readable at 32 px, with no text, gestures, flags, religious or political symbols.

## What Comes Next (pattern matching)

A row of tiles follows a pattern and ends in an empty slot. The player picks the tile that comes next from 3 or 4 options.

### Pattern rules

| Rule | Example |
| --- | --- |
| Repeat | circle, square, circle, square, ? |
| Cycle of 3 | sun, cloud, rain, sun, cloud, ? |
| Rotation step | arrow turns 90° each tile |
| Count step | 1 dot, 2 dots, 3 dots, ? |
| Size step | small, medium, large, small, ? |
| Two rules at once | size cycles while rotation steps |

### Generation

1. Pick one or two rules and their parameters from the level table.
2. Build the sequence and the correct next tile.
3. Build distractors that each differ from the answer in one of shape, rotation, size or count, never colour alone. No distractor may also be a valid answer.
4. Shuffle the options with the seed.

### Levels

| Level | Tiles shown | Rules | Options | t_target (s) |
| --- | --- | --- | --- | --- |
| 1–2 | 4 | Repeat | 3 | 3.0 |
| 3–4 | 5 | Cycle of 3 or count step | 3 | 3.5 |
| 5–6 | 5 | Rotation or size step | 4 | 4.0 |
| 7–8 | 6 | Two rules at once | 4 | 5.0 |
| 9–10 | 6 | Two rules, one with step of 2 (skip) | 4 | 6.0 |

### Rules

- The pattern must be solvable from the tiles shown; at least one full cycle of each rule plus one more tile is visible.
- Validator test: for every generated item, exactly one option fits all rules.

## Number Balance (number logic)

Two sides of a balance show numbers as digits or dot groups. One side has empty slots. The player taps tiles from a tray to make both sides equal. Only digits and +, −, × symbols appear, so nothing needs translating.

### Generation

1. Pick the operation, number range and slot count from the level table.
2. Build a true equation, then remove the numbers that become slots.
3. Fill the tray with the correct tiles plus distractors that are off by 1–3 or would fit a different operation. Exactly one combination must balance.
4. Shuffle the tray with the seed.

### Levels

| Level | Shows | Slots | Range | Tray tiles | t_target (s) |
| --- | --- | --- | --- | --- | --- |
| 1–2 | Dot groups, adding | 1 | Up to 5 | 3 | 3.0 |
| 3–4 | Digits, adding | 1 | Up to 10 | 4 | 3.5 |
| 5–6 | Digits, adding | 2 | Up to 20 | 5 | 4.5 |
| 7–8 | Adding and subtracting | 2 | Up to 50 | 5 | 5.5 |
| 9–10 | Multiplying by 2–5, mixed | 2–3 | Up to 100 | 6 | 7.0 |

### Rules

- Tap a tile to place it in the next slot; tap a placed tile to send it back. The item is answered when all slots are full.
- Wrong answer: the balance tips, 1.5 s lockout, combo reset.
- Validator test: for every generated item, every arrangement that balances uses the same set of tiles. The server accepts any order that balances.

## Rotate & Fit (spatial)

A shape has a gap cut out of it. The player picks, and at higher levels rotates, the piece that fills the gap. Everything is done with taps, one thumb.

### Generation

1. Build a base shape from a grid of squares and cut a piece from it; that piece is the answer.
2. Make distractors: the mirror image, a piece one square different, or the right piece at a size that doesn't fit.
3. Show each option rotated by a random multiple of 90° (from the seed).

### Levels

| Level | Options | Rotation | Distractors | t_target (s) |
| --- | --- | --- | --- | --- |
| 1–2 | 3 | None (already upright) | Clearly different shapes | 2.5 |
| 3–4 | 3 | 90° or 180° | Different shapes | 3.0 |
| 5–6 | 4 | Any 90° step | Includes a mirror image | 4.0 |
| 7–8 | 4 | Player taps the piece to rotate it 90°, then taps the gap to place it | Mirror and one-square-off | 5.0 |
| 9–10 | 4 | Player rotates; gap needs two pieces | Mirror, one-square-off, wrong size | 6.0 |

### Rules

- A wrong piece snaps back with a shake, 1.5 s lockout, combo reset.
- At levels 7–10 the server checks the final rotation and the number of rotation taps.
- Pieces are at least 56 px; mirror images must differ in silhouette, never colour alone.

## Daily Puzzle, difficulty and fair play

### Daily Global Puzzle

- 15 items: 5 of each type, in a fixed order generated from the day's stored random seed. Levels ramp from 3 to 8.
- Resets at 00:00 UTC; streaks count on that UTC day.
- No round timer. Ranking is by total time, plus 10 seconds per wrong answer. One scored attempt per player.
- The attempt starts on the server, which only then releases the seed. A reported time longer than the server-observed time between start and submit, plus tolerance, is rejected.
- Share grid: 15 squares in 3 rows of 5. Green with a check = correct and under t_target, yellow with a dot = correct but slower, plain grey = wrong. It shows nothing about the answers.
- Shared text uses ✅ 🔶 ⬜, three shapes in older emoji that display on Android 7.

### Adaptive difficulty

- Each player has a rating per puzzle type, starting at 900. Level = clamp(round((rating − 800) ÷ 100) + 1, 1, 10), so new players start at level 2.
- Ratings are stored ×100 and limited to 750–1750. After each round: rating_x100 += K × (accuracy_bp − 6500) ÷ 100, with K = 100 for a player's first 10 rounds of that type, then 40.
- This aims for about 65% success. Only the server updates ratings.

### Fair-play checks (server)

| Check | Rule | Result |
| --- | --- | --- |
| Reaction time | No answer faster than 150 ms after an item appears | Reject round |
| Round length | Quick Round moves must fit in 60 s (70 s with +10 seconds) plus 2 s tolerance on the round clock. Real time may exceed that only by the server-observed Game Over pause. The Daily Puzzle is exempt | Reject round |
| Seed reuse | Each round seed accepted once | Reject round |
| Lives | Moves after Game Over without a server continue record, or after a second Game Over | Reject round |
| Robotic timing | Answer intervals too regular (very low variance) over many rounds | Risk flag |
| Impossible streaks | Accuracy and speed far above the player's history or the top 0.1% | Risk flag, hold prizes |
| Offline clock | Device clock and monotonic clock disagree | Reject round |

Rejected rounds earn nothing and are logged. Flags go to the review queue in the admin console.

### Accessibility

- Tap targets at least 56 px in play.
- Every difference that matters also shows in shape, size or pattern, not colour alone.
- Optional haptics and sounds for correct and wrong answers; both can be turned off.
- A first-round animated hint shows how each type works, with no text.
