"""Synthesizes the drawing games' sound effects, so they are original and reproducible.

Usage: python scripts/generate_game_sfx.py

Everything is kept soft on purpose: gentle attacks, no noise bursts, peaks well below full scale.
"""

import math
import random
import struct
import wave
from pathlib import Path

RATE = 22050
OUT = Path(__file__).resolve().parent.parent / "public" / "assets" / "games" / "audio"


def silence(seconds):
    return [0.0] * int(RATE * seconds)


def add(track, start, samples):
    at = int(RATE * start)
    for i, value in enumerate(samples):
        if at + i < len(track):
            track[at + i] += value


def tone(freq, seconds, volume, attack=0.012, decay=4.0, harmonics=((1, 1.0),)):
    samples = []
    for i in range(int(RATE * seconds)):
        t = i / RATE
        envelope = min(1.0, t / attack) * math.exp(-decay * t)
        # Fade the very end, so cutting the note off never clicks.
        envelope *= min(1.0, (seconds - t) / 0.03)
        value = sum(a * math.sin(2 * math.pi * freq * n * t) for n, a in harmonics)
        samples.append(volume * envelope * value)
    return samples


def tap(strength):
    """A muffled mallet tap: a low sine with a breath of smoothed noise."""
    rng = random.Random(7)
    smooth = 0.0
    samples = []
    for i in range(int(RATE * 0.09)):
        t = i / RATE
        smooth += 0.25 * (rng.uniform(-1, 1) - smooth)
        envelope = min(1.0, t / 0.004) * math.exp(-38 * t)
        samples.append(strength * envelope * (math.sin(2 * math.pi * 150 * t) + 0.5 * smooth))
    return samples


def suspense():
    """A drum roll that speeds up under a rising hum, ending on a bright 'ta'."""
    track = silence(2.5)
    t = 0.0
    while t < 2.1:
        progress = t / 2.1
        add(track, t, tap(0.10 + 0.16 * progress))
        t += 0.17 - 0.12 * progress
    phase = 0.0
    for i in range(int(RATE * 2.15)):
        progress = i / (RATE * 2.15)
        phase += 2 * math.pi * (180 + 260 * progress**2) / RATE
        track[i] += 0.09 * progress * min(1.0, (1 - progress) / 0.04) * math.sin(phase)
    add(track, 2.15, tone(880, 0.35, 0.22, decay=9, harmonics=((1, 1.0), (2, 0.25))))
    return track


def chime():
    """Two soft bells."""
    bell = ((1, 1.0), (2, 0.3), (3, 0.08))
    track = silence(1.1)
    add(track, 0.0, tone(783.99, 0.8, 0.16, decay=5, harmonics=bell))
    add(track, 0.12, tone(1046.5, 0.9, 0.14, decay=5, harmonics=bell))
    return track


def fanfare():
    """A warm marimba arpeggio that settles on a major chord."""
    wood = ((1, 1.0), (4, 0.12))
    track = silence(2.2)
    for index, freq in enumerate((523.25, 659.25, 783.99, 1046.5)):
        add(track, index * 0.13, tone(freq, 0.6, 0.17, decay=6, harmonics=wood))
    for freq in (523.25, 659.25, 783.99):
        add(track, 0.62, tone(freq, 1.5, 0.09, attack=0.05, decay=2.2))
    return track


def save(name, samples):
    path = OUT / name
    with wave.open(str(path), "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(RATE)
        file.writeframes(
            b"".join(struct.pack("<h", int(max(-1.0, min(1.0, v)) * 32767)) for v in samples)
        )
    print(f"{path.name}: {len(samples) / RATE:.2f}s, peak {max(map(abs, samples)):.2f}")


if __name__ == "__main__":
    save("sfx-reveal-suspense.wav", suspense())
    save("sfx-award-chime.wav", chime())
    save("sfx-award-fanfare.wav", fanfare())
