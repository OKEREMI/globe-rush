#!/usr/bin/env python3
"""Makes every Globe Rush sound from plain tones. No samples, no downloads.

Run from the app folder:  python3 tool/sounds/make_sounds.py
Needs: Python 3 (standard library only) and oggenc (vorbis-tools) for music.
The output is deterministic: running it twice gives the same WAV files.
"""

import math
import os
import struct
import subprocess
import tempfile
import wave

RATE = 22050
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "assets", "sounds")

NOTES = {"C": -9, "D": -7, "E": -5, "F": -4, "G": -2, "A": 0, "B": 2}


def hz(name):
    """Frequency of a note such as 'A4' or 'C6'."""
    semitones = NOTES[name[0]] + 12 * (int(name[1:]) - 4)
    return 440.0 * 2 ** (semitones / 12)


def buffer(seconds):
    return [0.0] * int(seconds * RATE)


def add_note(buf, start, freq, length, gain, decay, partials=((1, 1.0),), attack=0.004, wrap=False):
    """Adds one note: sine partials, a short attack and an exponential decay.

    With wrap=True the tail continues at the start of the buffer, so loops are seamless.
    """
    first = int(start * RATE)
    count = int(length * RATE)
    attack_n = max(1, int(attack * RATE))
    for i in range(count):
        t = i / RATE
        env = min(1.0, i / attack_n) * math.exp(-t / decay)
        # A short fade at the end of every note avoids clicks.
        env *= min(1.0, (count - i) / (0.01 * RATE))
        value = 0.0
        for ratio, weight in partials:
            value += weight * math.sin(2 * math.pi * freq * ratio * t)
        index = first + i
        if wrap:
            index %= len(buf)
        elif index >= len(buf):
            break
        buf[index] += gain * env * value


def add_pad(buf, start, freqs, length, gain, wrap=True):
    """A soft held chord with a slow swell in and out."""
    first = int(start * RATE)
    count = int(length * RATE)
    for i in range(count):
        t = i / RATE
        env = math.sin(math.pi * i / count) ** 2
        value = sum(math.sin(2 * math.pi * f * t) + 0.3 * math.sin(4 * math.pi * f * t) for f in freqs)
        index = first + i
        if wrap:
            index %= len(buf)
        elif index >= len(buf):
            break
        buf[index] += gain * env * value / len(freqs)


def normalise(buf, peak):
    top = max(abs(v) for v in buf) or 1.0
    return [v * peak / top for v in buf]


def write_wav(path, buf):
    with wave.open(path, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes(b"".join(struct.pack("<h", int(max(-1.0, min(1.0, v)) * 32767)) for v in buf))


BELL = ((1, 1.0), (2, 0.25), (3, 0.08))
MARIMBA = ((1, 1.0), (4, 0.18), (10, 0.03))
SOFT = ((1, 1.0), (2, 0.12))
# Extra harmonics give the wrong-answer note presence without a harsh buzz.
WARM = ((1, 1.0), (2, 0.4), (3, 0.15))


def tap():
    buf = buffer(0.045)
    add_note(buf, 0, 1760, 0.045, 0.7, 0.008, ((1, 1.0), (2.7, 0.4)), attack=0.001)
    add_note(buf, 0, 880, 0.045, 0.5, 0.012, attack=0.001)
    return normalise(buf, 0.6)


def correct():
    buf = buffer(0.24)
    add_note(buf, 0.0, hz("C6"), 0.24, 0.8, 0.07, BELL)
    add_note(buf, 0.07, hz("G6"), 0.17, 0.9, 0.08, BELL)
    return normalise(buf, 0.8)


def wrong():
    """A gentle falling step (E5 to C5): high enough for small phone speakers,
    lower than the rising correct chime (C6 to G6), so the two stay distinct."""
    buf = buffer(0.32)
    add_note(buf, 0.0, hz("E5"), 0.16, 0.8, 0.1, WARM, attack=0.008)
    add_note(buf, 0.12, hz("C5"), 0.2, 0.8, 0.11, WARM, attack=0.008)
    return normalise(buf, 0.8)


def round_end():
    buf = buffer(0.9)
    for step, note in enumerate(["C5", "E5", "G5", "C6"]):
        add_note(buf, step * 0.12, hz(note), 0.9 - step * 0.12, 0.7, 0.18 + step * 0.05, BELL)
    return normalise(buf, 0.8)


def level_up():
    buf = buffer(1.2)
    for step, note in enumerate(["C5", "D5", "E5", "G5", "A5", "C6"]):
        add_note(buf, step * 0.05, hz(note), 0.3, 0.5, 0.06, BELL)
    for note in ["C5", "E5", "G5", "C6"]:
        add_note(buf, 0.35, hz(note), 0.85, 0.45, 0.3, BELL)
    add_note(buf, 0.35, hz("E6"), 0.85, 0.3, 0.25, BELL)
    return normalise(buf, 0.8)


# Chords as note names; the arpeggio walks these tones.
HOME_CHORDS = [["C4", "E4", "G4", "C5"], ["A3", "E4", "A4", "C5"], ["F3", "C4", "F4", "A4"], ["G3", "D4", "G4", "B4"]]
HOME_PATTERN = [0, 2, 1, 3, 2, 1, 0, 2]
ROUND_CHORDS = [["A3", "E4", "A4", "C5"], ["F3", "C4", "F4", "A4"], ["C4", "G4", "C5", "E5"], ["G3", "D4", "G4", "B4"]]
ROUND_PATTERN = [0, 1, 2, 3, 2, 1, 2, 3]


def music_home():
    """24 s: 80 bpm, four chords played twice, one bar each, marimba over a soft pad."""
    beat = 0.75
    length = 24.0
    buf = buffer(length)
    bar = 4 * beat
    for chord_index in range(8):
        chord = HOME_CHORDS[chord_index % 4]
        start = chord_index * bar
        add_pad(buf, start, [hz(n) for n in chord[:3]], bar + 0.6, 0.18)
        add_note(buf, start, hz(chord[0]) / 2, bar, 0.35, 0.9, SOFT, attack=0.02, wrap=True)
        for step, tone in enumerate(HOME_PATTERN):
            add_note(buf, start + step * beat / 2, hz(chord[tone]), 1.2, 0.32, 0.35, MARIMBA, wrap=True)
    return normalise(buf, 0.6)


def music_round():
    """16 s: 120 bpm, four chords of two bars each, light plucks and a soft bass."""
    beat = 0.5
    length = 16.0
    buf = buffer(length)
    bar = 4 * beat
    for chord_index in range(8):
        chord = ROUND_CHORDS[chord_index % 4]
        start = chord_index * bar
        add_pad(buf, start, [hz(n) for n in chord[:3]], bar + 0.4, 0.12)
        for b in range(4):
            add_note(buf, start + b * beat, hz(chord[0]) / 2, 0.45, 0.4, 0.18, SOFT, attack=0.01, wrap=True)
        for step, tone in enumerate(ROUND_PATTERN):
            add_note(buf, start + step * beat / 2, hz(chord[tone]) * 2, 0.5, 0.22, 0.12, MARIMBA, wrap=True)
    return normalise(buf, 0.6)


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, make in [("tap", tap), ("correct", correct), ("wrong", wrong), ("round_end", round_end), ("level_up", level_up)]:
        write_wav(os.path.join(OUT, name + ".wav"), make())
    for name, make in [("music_home", music_home), ("music_round", music_round)]:
        with tempfile.TemporaryDirectory() as tmp:
            source = os.path.join(tmp, name + ".wav")
            write_wav(source, make())
            target = os.path.join(OUT, name + ".ogg")
            # -q 3 at 22 kHz mono keeps music small; serial fixed so output is repeatable.
            subprocess.run(["oggenc", "-Q", "-q", "3", "--serial", "1", "-o", target, source], check=True)
    for name in sorted(os.listdir(OUT)):
        print(f"{name:18} {os.path.getsize(os.path.join(OUT, name)):>8} bytes")


if __name__ == "__main__":
    main()
