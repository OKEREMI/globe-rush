# Game sounds

All Globe Rush sounds are **made by us**. A script builds them from plain tones (sine waves with simple envelopes): no recorded samples, no third-party audio, no downloads.

- **Source:** `app/tool/sounds/make_sounds.py` (Python 3 standard library; music compressed with `oggenc` from vorbis-tools). The output is deterministic.
- **Licence:** original work owned by Globe Rush. No attribution or third-party licence applies. If a CC0 sound is ever added, list its source URL and licence in the table below.
- **Rebuild:** from `app/`, run `python3 tool/sounds/make_sounds.py`. It rewrites `app/assets/sounds/`.

| File | Plays when | Length | Size | Source | Licence |
| --- | --- | --- | --- | --- | --- |
| `tap.wav` | Buttons, tabs, cards (not puzzle answers) | 0.045 s | 2 KB | Generated | Own work |
| `correct.wav` | Right answer | 0.24 s | 11 KB | Generated | Own work |
| `wrong.wav` | Wrong answer (gentle falling E5 to C5) | 0.32 s | 14 KB | Generated | Own work |
| `round_end.wav` | Quick Round or Daily Puzzle finishes | 0.9 s | 40 KB | Generated | Own work |
| `level_up.wav` | Home shows a higher level or a longer streak | 1.2 s | 53 KB | Generated | Own work |
| `music_home.ogg` | Home, tabs, Profile, tutorial (loop) | 24 s | 68 KB | Generated | Own work |
| `music_round.ogg` | Quick Rounds, Practice, Daily Puzzle (loop) | 16 s | 50 KB | Generated | Own work |

Total: about 240 KB (a test keeps it under 1 MB).

## How sound behaves

- Played through the **media volume** (`audioplayers`, Android usage "game"), so it works when Android touch sounds are off.
- **Sound effects** and **Music** switches in Profile, both on by default, saved on the phone and on the server (`user_settings.sound`, `user_settings.music`).
- Effects at 64%, music at 20% (lowered 20% after the first phone test); **calm mode** halves both.
- All sound **pauses** when the app goes to the background and resumes on return. Music takes Android audio focus: a phone call or another app pauses it, and it continues after a short interruption such as a call.
- From M4: music pauses while a video ad plays and resumes after.
- Linux preview and tests are silent (`SilentAudio`).
