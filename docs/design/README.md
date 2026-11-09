# Globe Rush

Bright, friendly and fair: a puzzle game anyone can pick up in 60 seconds, in any language.

This is the visual language of the Globe Rush mobile app (v1, Android, Nigeria first). It is taken from the App Screens canvas. Use it for every screen, the admin console's accents, store art and share cards.

## Principles

- **Playful, not a casino.** Rounded shapes, bright colours, chunky buttons. Never slot machines, raining coins, flashing jackpots or money piles.
- **No words in play.** Gameplay screens use only shapes, icons, colours and numbers. Text lives in menus, the wallet and legal screens, and is always localizable.
- **Honest about money.** Points and prizes are shown plainly, with caps, pending states and rates explained in one short line. No exaggerated promises.
- **Built for cheap phones in sunlight.** High contrast, large touch targets (44 px minimum everywhere, 56 px in play; inline text links such as Terms are the one exception), flat colour, no heavy effects.
- **Never colour alone.** Anything that must be told apart also differs in shape, size, pattern or lightness. Prefer blue vs orange over red vs green.

## Colour

Two hero colours carry the brand:

- `brand-blue` is for action and progress: primary buttons, XP, links and the Daily Puzzle card. White text on it.
- `reward-orange` is for Reward Points and prizes: the Quick Round button, the wallet balance card, points chips. Always `ink` text on it, never white.

`play-navy` is the stage for gameplay and the round-result header. Puzzle pieces use six colours: `puzzle-yellow`, `puzzle-mint`, `puzzle-pink`, `puzzle-white`, `puzzle-sky` and `puzzle-lilac` on play-navy, and their `-on-white` versions on white answer tiles. `star-gold` is for stars and combos. These only appear on play-navy or inside puzzle tiles. Every puzzle must be solvable without colour: colour only repeats another feature, and no two options differ in colour alone.

Screens sit on `surface` with `surface-card` cards. Text is `ink`, secondary text `ink-muted`, dividers `line`. Soft fills `tint-blue` and `tint-orange` back icon tiles and chips. `success` marks paid, verified and correct states, always with a check icon.

Examples:
- Home: `surface` ground, white cards, a `brand-blue` Daily Puzzle card, an orange Quick Round button with `shadow-reward-button`.
- Wallet: an orange balance card with `ink` text and an `ink` "Withdraw" button.
- Quick Round: `play-navy` full screen, tiles at 10% white, an orange timer ring.

## Type

- **Fredoka** (display): screen titles, scores, card titles, the logo word. Weights 500–700.
- **Inter** (UI): everything else. Body 15 px, labels 13 px semibold, captions 12 px.
- Numbers that matter (scores, balances, ranks) use Fredoka.
- Overlines (e.g. "DAILY GLOBAL PUZZLE") are 12 px Inter semibold, uppercase, 0.08em tracking.
- Both are Google Fonts; load only the weights used (Fredoka 500/600/700, Inter 400/600/700) to keep the app small.

## Space and shape

- Screen side padding `space-5` (20 px); card padding `space-4` (16 px); gaps `space-3` (12 px) between cards.
- Corners are generous: `radius-md` for buttons and inputs, `radius-lg` for cards, `radius-xl` for hero cards, `radius-pill` for pills and avatars.
- Shadows are subtle (`shadow-card`); the one bold shadow is the Quick Round button's solid drop.

## Components (from the App Screens canvas)

- **Primary button:** 56 px tall, `brand-blue`, white 17 px bold label, `radius-md`.
- **Reward button:** 64 px, `reward-orange`, Fredoka 22 px `ink` label with a play icon, `shadow-reward-button`.
- **Secondary button:** text-only `brand-blue` label, 48 px tall.
- **Card:** `surface-card`, `radius-lg`, `shadow-card`, 16 px padding.
- **Stat chip:** icon tile (44 px, `radius-md`, tint fill) + caption + Fredoka value.
- **Pill:** `surface-card` or translucent white on blue, `radius-pill`, 8×14 px padding, 15 px bold.
- **Progress bar:** 6–8 px tall, `line` track, `brand-blue` (XP) or `reward-orange` (points) fill.
- **Bottom nav:** 72 px, four items (Home, Play, Ranks, Wallet), active item `brand-blue`.
- **Puzzle tile:** 56 px minimum, `radius-lg`, 10% white on play-navy, shape centred.
- **Optional video offer:** dashed 2 px `brand-blue` border card that names the boost (e.g. "+10 seconds"). Never offers points.

## Comfort modes

- **Large text:** scales Inter text by about 1.25× (body 15 → 19 px, labels 13 → 16 px) and grows buttons to keep labels on one line. Gameplay tiles are already large and stay the same.
- **Calm mode:** softer motion (no bounces or shakes, gentle fades), quieter sounds, no countdown pressure in practice play, and fewer interstitials. Colours stay the same so the brand still reads.
- **Sound:** our own short effects and two gentle music loops (see `sounds.md`). Effects at 64% and music at 20% of media volume; calm mode halves both. No casino-style jingles or coin sounds.
- Both live in Settings and are offered once during onboarding.

## Cosmetics

Avatars and tile themes are earned, never bought with cash or converted to cash. They use the same palette and flat shapes; no brand logos or characters from other media.

## Iconography

Simple stroke icons, 2 px stroke, round caps and joins, 20–24 px in UI. Puzzle icons are flat filled vectors, readable at 32 px, with distinct silhouettes; no text, flags, gestures, religious or political symbols. No emoji in the UI.

## Voice

Short, warm and plain English that works for non-native readers. Say what happens ("Watch a video for +10 seconds"), never hype ("Get rich playing!").
