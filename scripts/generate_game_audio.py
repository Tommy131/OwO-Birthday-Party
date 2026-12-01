#!/usr/bin/env python3
"""
Synthesize rich, multi-layered stereo BGM loops and phase SFX for OwO Party Games,
then encode to compact MP3 files under public/assets/games/audio/.
"""

from __future__ import annotations

import math
import os
import random
import struct
import subprocess
import wave
from pathlib import Path

SAMPLE_RATE = 44100
REPO_ROOT = Path(__file__).resolve().parents[1]
AUDIO_DIR = REPO_ROOT / "public" / "assets" / "games" / "audio"


def midi_to_hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def make_buffer(duration_s: float) -> tuple[list[float], list[float]]:
    n = int(duration_s * SAMPLE_RATE)
    return [0.0] * n, [0.0] * n


def soft_clip(x: float) -> float:
    # Smooth analog-style tape saturation
    return math.tanh(x * 0.92)


def add_stereo_reverb(
    left: list[float],
    right: list[float],
    delay_l_s: float = 0.23,
    delay_r_s: float = 0.31,
    feedback: float = 0.44,
    wet: float = 0.32,
) -> None:
    dl = max(1, int(delay_l_s * SAMPLE_RATE))
    dr = max(1, int(delay_r_s * SAMPLE_RATE))
    buf_l = [0.0] * dl
    buf_r = [0.0] * dr
    lp_l = 0.0
    lp_r = 0.0
    n = len(left)
    for i in range(n):
        idx_l = i % dl
        idx_r = i % dr
        tap_l = buf_l[idx_l]
        tap_r = buf_r[idx_r]
        # Warm damping inside feedback loop
        lp_l = lp_l * 0.62 + tap_r * 0.38
        lp_r = lp_r * 0.62 + tap_l * 0.38
        buf_l[idx_l] = left[i] + lp_l * feedback
        buf_r[idx_r] = right[i] + lp_r * feedback
        left[i] = left[i] * (1.0 - wet * 0.4) + tap_l * wet
        right[i] = right[i] * (1.0 - wet * 0.4) + tap_r * wet


def lowpass_stereo(left: list[float], right: list[float], cutoff_hz: float) -> None:
    dt = 1.0 / SAMPLE_RATE
    rc = 1.0 / (2.0 * math.pi * max(40.0, cutoff_hz))
    alpha = dt / (rc + dt)
    yl = 0.0
    yr = 0.0
    for i in range(len(left)):
        yl += alpha * (left[i] - yl)
        yr += alpha * (right[i] - yr)
        left[i] = yl
        right[i] = yr


def crossfade_loop(left: list[float], right: list[float], fade_s: float = 1.6) -> tuple[list[float], list[float]]:
    fade_n = min(int(fade_s * SAMPLE_RATE), len(left) // 3)
    out_n = len(left) - fade_n
    out_l = left[:out_n]
    out_r = right[:out_n]
    for i in range(fade_n):
        # Equal-power crossfade between tail and head
        t = i / fade_n
        in_gain = math.sin(t * math.pi * 0.5)
        out_gain = math.cos(t * math.pi * 0.5)
        out_l[i] = out_l[i] * in_gain + left[out_n + i] * out_gain
        out_r[i] = out_r[i] * in_gain + right[out_n + i] * out_gain
    return out_l, out_r


def normalize_peak(left: list[float], right: list[float], target: float = 0.82) -> None:
    peak = max(max((abs(x) for x in left), default=0.0), max((abs(x) for x in right), default=0.0))
    if peak > 1e-6:
        scale = target / peak
        for i in range(len(left)):
            left[i] = soft_clip(left[i] * scale)
            right[i] = soft_clip(right[i] * scale)


def add_warm_pad_chord(
    left: list[float],
    right: list[float],
    midis: list[float],
    start_s: float,
    dur_s: float,
    amp: float = 0.14,
) -> None:
    start_i = max(0, int(start_s * SAMPLE_RATE))
    end_i = min(len(left), int((start_s + dur_s) * SAMPLE_RATE))
    atk = max(1, int(min(0.65, dur_s * 0.28) * SAMPLE_RATE))
    rel = max(1, int(min(0.85, dur_s * 0.35) * SAMPLE_RATE))
    total = end_i - start_i
    if total <= 0:
        return
    freqs = [midi_to_hz(m) for m in midis]
    for idx_offset in range(total):
        i = start_i + idx_offset
        t = i / SAMPLE_RATE
        env = 1.0
        if idx_offset < atk:
            env = idx_offset / atk
        elif idx_offset > total - rel:
            env = max(0.0, (total - idx_offset) / rel)
        lfo = 0.5 + 0.5 * math.sin(2.0 * math.pi * 0.22 * t)
        val_l = 0.0
        val_r = 0.0
        for voice_idx, f in enumerate(freqs):
            detune = 1.0 + (0.0028 if voice_idx % 2 == 0 else -0.0024)
            # Blend fundamental + gentle 2nd + soft 3rd harmonic
            w1 = math.sin(2.0 * math.pi * f * t) + 0.28 * math.sin(4.0 * math.pi * f * t + 0.4)
            w2 = math.sin(2.0 * math.pi * f * detune * t + 0.9) + 0.22 * math.sin(
                6.0 * math.pi * f * detune * t
            )
            pan = 0.35 + 0.3 * ((voice_idx % 3) / 2.0)
            val_l += (w1 * (1.0 - pan * 0.4) + w2 * 0.35) * (0.7 + 0.3 * lfo)
            val_r += (w2 * (0.6 + pan * 0.4) + w1 * 0.35) * (1.0 - 0.25 * lfo)
        scale = (amp * env) / max(1, len(freqs))
        left[i] += val_l * scale
        right[i] += val_r * scale


def add_pluck_note(
    left: list[float],
    right: list[float],
    midi: float,
    start_s: float,
    dur_s: float,
    amp: float = 0.16,
    pan: float = 0.5,
    brightness: float = 0.45,
) -> None:
    start_i = max(0, int(start_s * SAMPLE_RATE))
    end_i = min(len(left), int((start_s + dur_s) * SAMPLE_RATE))
    if end_i <= start_i:
        return
    f = midi_to_hz(midi)
    gain_l = amp * math.cos(pan * math.pi * 0.5)
    gain_r = amp * math.sin(pan * math.pi * 0.5)
    atk_n = max(1, int(0.008 * SAMPLE_RATE))
    for offset in range(end_i - start_i):
        i = start_i + offset
        lt = offset / SAMPLE_RATE
        atk = min(1.0, offset / atk_n)
        decay_fund = math.exp(-lt / max(0.18, dur_s * 0.46))
        decay_over = math.exp(-lt / max(0.06, dur_s * 0.14))
        sig = (
            math.sin(2.0 * math.pi * f * lt) * decay_fund
            + brightness * math.sin(4.0 * math.pi * f * lt) * decay_over
            + brightness * 0.38 * math.sin(6.0 * math.pi * f * lt) * decay_over
        ) * atk
        left[i] += sig * gain_l
        right[i] += sig * gain_r


def add_soft_pulse(
    left: list[float],
    right: list[float],
    start_s: float,
    freq_start: float = 95.0,
    freq_end: float = 42.0,
    amp: float = 0.18,
    dur_s: float = 0.24,
) -> None:
    start_i = max(0, int(start_s * SAMPLE_RATE))
    end_i = min(len(left), int((start_s + dur_s) * SAMPLE_RATE))
    phase = 0.0
    for offset in range(end_i - start_i):
        lt = offset / SAMPLE_RATE
        f = freq_end + (freq_start - freq_end) * math.exp(-lt * 22.0)
        phase += 2.0 * math.pi * f / SAMPLE_RATE
        env = min(1.0, offset / (0.004 * SAMPLE_RATE)) * math.exp(-lt * 14.0)
        v = math.sin(phase) * env * amp
        left[start_i + offset] += v
        right[start_i + offset] += v


def add_wind_ambience(
    left: list[float],
    right: list[float],
    amp: float = 0.035,
    mod_hz: float = 0.14,
    seed: int = 7,
) -> None:
    rng = random.Random(seed)
    b0 = b1 = b2 = 0.0
    b0r = b1r = b2r = 0.0
    for i in range(len(left)):
        w1 = rng.uniform(-1.0, 1.0)
        w2 = rng.uniform(-1.0, 1.0)
        b0 = 0.996 * b0 + w1 * 0.045
        b1 = 0.985 * b1 + b0 * 0.06
        b2 = 0.972 * b2 + b1 * 0.1
        b0r = 0.996 * b0r + w2 * 0.045
        b1r = 0.985 * b1r + b0r * 0.06
        b2r = 0.972 * b2r + b1r * 0.1
        swell = 0.55 + 0.45 * math.sin(2.0 * math.pi * mod_hz * (i / SAMPLE_RATE))
        left[i] += b2 * amp * swell
        right[i] += b2r * amp * (1.2 - swell * 0.5)


def write_mp3(filename: str, left: list[float], right: list[float], bitrate: str = "128k") -> None:
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    mp3_path = AUDIO_DIR / filename
    wav_path = AUDIO_DIR / f".tmp_{filename}.wav"

    normalize_peak(left, right, target=0.80)
    interleaved = bytearray()
    for l_val, r_val in zip(left, right):
        li = max(-32767, min(32767, int(l_val * 32767.0)))
        ri = max(-32767, min(32767, int(r_val * 32767.0)))
        interleaved.extend(struct.pack("<hh", li, ri))

    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(bytes(interleaved))

    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-i",
            str(wav_path),
            "-codec:a",
            "libmp3lame",
            "-b:a",
            bitrate,
            str(mp3_path),
        ],
        check=True,
    )
    if wav_path.exists():
        os.remove(wav_path)


# ---------------- Track Builders ----------------

def build_bgm_lobby() -> None:
    # Cozy warm Rhodes lounge in Fmaj9 -> Dm9 -> Bbmaj7 -> C13 (16s seamless loop + 1.6s fade tail)
    left, right = make_buffer(17.6)
    chords = [
        (0.0, 4.0, [41, 53, 57, 60, 64, 67]),  # Fmaj9
        (4.0, 4.0, [38, 50, 57, 60, 64, 65]),  # Dm9
        (8.0, 4.0, [46, 53, 57, 62, 65]),      # Bbmaj7
        (12.0, 4.0, [48, 55, 58, 62, 69]),     # C13sus
    ]
    melody = [
        (0.5, 69), (1.5, 72), (2.75, 74),
        (4.5, 72), (5.5, 69), (6.75, 67),
        (8.5, 69), (9.5, 70), (10.75, 72),
        (12.5, 74), (13.75, 72), (14.75, 67),
    ]
    for st, dur, notes in chords:
        add_warm_pad_chord(left, right, notes, st, dur + 0.6, amp=0.17)
        add_pluck_note(left, right, notes[0], st, 3.6, amp=0.14, pan=0.5, brightness=0.12)
        for beat in range(4):
            arpeggio_note = notes[1 + (beat % (len(notes) - 1))]
            add_pluck_note(left, right, arpeggio_note, st + beat * 0.95, 1.4, amp=0.075, pan=0.35 + beat * 0.1, brightness=0.25)
    for st, m in melody:
        add_pluck_note(left, right, m, st, 1.8, amp=0.11, pan=0.58, brightness=0.32)
    add_warm_pad_chord(left, right, chords[0][2], 16.0, 1.6, amp=0.17)
    add_stereo_reverb(left, right, delay_l_s=0.28, delay_r_s=0.39, feedback=0.45, wet=0.34)
    lowpass_stereo(left, right, 4600.0)
    out_l, out_r = crossfade_loop(left, right, 1.6)
    write_mp3("bgm-lobby.mp3", out_l, out_r, "128k")


def build_bgm_werewolf_night() -> None:
    # Dark nocturnal mystery in D minor: low drone + moonlit wind + heartbeat + echoing bell harp
    left, right = make_buffer(17.6)
    add_wind_ambience(left, right, amp=0.045, mod_hz=0.12, seed=19)
    chords = [
        (0.0, 4.0, [38, 50, 57, 65]),      # Dm
        (4.0, 4.0, [34, 46, 53, 62]),      # Bb
        (8.0, 4.0, [43, 55, 58, 67]),      # Gm
        (12.0, 4.0, [45, 57, 61, 67]),     # A7
    ]
    bells = [
        (0.8, 77), (2.2, 76), (4.6, 74), (6.5, 70),
        (8.8, 79), (10.5, 74), (12.6, 76), (14.4, 73),
    ]
    for st, dur, notes in chords:
        add_warm_pad_chord(left, right, notes, st, dur + 0.8, amp=0.16)
        add_pluck_note(left, right, notes[0], st, 3.8, amp=0.15, pan=0.5, brightness=0.08)
    for st, b in bells:
        add_pluck_note(left, right, b, st, 2.6, amp=0.10, pan=0.62, brightness=0.55)
    # Slow nocturnal double heartbeat every 2 seconds
    for t in range(0, 16, 2):
        add_soft_pulse(left, right, t + 0.1, freq_start=72.0, freq_end=36.0, amp=0.16, dur_s=0.28)
        add_soft_pulse(left, right, t + 0.36, freq_start=64.0, freq_end=34.0, amp=0.10, dur_s=0.22)
    add_warm_pad_chord(left, right, chords[0][2], 16.0, 1.6, amp=0.16)
    add_stereo_reverb(left, right, delay_l_s=0.33, delay_r_s=0.47, feedback=0.52, wet=0.42)
    lowpass_stereo(left, right, 3600.0)
    out_l, out_r = crossfade_loop(left, right, 1.6)
    write_mp3("bgm-werewolf-night.mp3", out_l, out_r, "128k")


def build_bgm_werewolf_day() -> None:
    # Golden sunrise European folk village morning in G major / D mixolydian
    left, right = make_buffer(17.6)
    chords = [
        (0.0, 4.0, [43, 55, 59, 62, 66]),   # Gmaj7
        (4.0, 4.0, [38, 50, 57, 62, 66]),   # Dmaj7
        (8.0, 4.0, [40, 52, 59, 62, 67]),   # Em7
        (12.0, 4.0, [48, 55, 60, 64, 67]),  # Cmaj7
    ]
    for st, dur, notes in chords:
        add_warm_pad_chord(left, right, notes, st, dur + 0.4, amp=0.14)
        for step in range(8):
            arp = notes[1 + (step % (len(notes) - 1))]
            add_pluck_note(left, right, arp, st + step * 0.5, 1.1, amp=0.095, pan=0.3 + 0.05 * step, brightness=0.38)
        add_soft_pulse(left, right, st, freq_start=110.0, freq_end=48.0, amp=0.13, dur_s=0.20)
        add_soft_pulse(left, right, st + 2.0, freq_start=100.0, freq_end=46.0, amp=0.10, dur_s=0.18)
    add_warm_pad_chord(left, right, chords[0][2], 16.0, 1.6, amp=0.14)
    add_stereo_reverb(left, right, delay_l_s=0.22, delay_r_s=0.31, feedback=0.40, wet=0.30)
    lowpass_stereo(left, right, 5400.0)
    out_l, out_r = crossfade_loop(left, right, 1.6)
    write_mp3("bgm-werewolf-day.mp3", out_l, out_r, "128k")


def build_bgm_undercover() -> None:
    # Candlelit speakeasy café jazz-lounge: Am9 -> Dm9 -> G13 -> Cmaj9
    left, right = make_buffer(17.6)
    chords = [
        (0.0, 4.0, [45, 55, 60, 64, 69]),   # Am7
        (4.0, 4.0, [38, 53, 57, 60, 64]),   # Dm9
        (8.0, 4.0, [43, 53, 59, 62, 64]),   # G13
        (12.0, 4.0, [48, 55, 59, 62, 64]),  # Cmaj9
    ]
    for st, dur, notes in chords:
        add_warm_pad_chord(left, right, notes, st, dur + 0.4, amp=0.13)
        # Bossa walking bass
        add_pluck_note(left, right, notes[0], st, 1.3, amp=0.18, pan=0.5, brightness=0.14)
        add_pluck_note(left, right, notes[0] + 7, st + 1.5, 0.9, amp=0.14, pan=0.5, brightness=0.14)
        add_pluck_note(left, right, notes[0] + 5, st + 2.5, 1.2, amp=0.15, pan=0.5, brightness=0.14)
        # Syncopated Rhodes chord stabs
        for stab in (0.75, 1.75, 2.75, 3.5):
            for idx_n, m in enumerate(notes[1:4]):
                add_pluck_note(left, right, m, st + stab, 1.1, amp=0.065, pan=0.4 + idx_n * 0.1, brightness=0.22)
    add_wind_ambience(left, right, amp=0.015, mod_hz=0.25, seed=31)
    add_warm_pad_chord(left, right, chords[0][2], 16.0, 1.6, amp=0.13)
    add_stereo_reverb(left, right, delay_l_s=0.19, delay_r_s=0.27, feedback=0.36, wet=0.28)
    lowpass_stereo(left, right, 4800.0)
    out_l, out_r = crossfade_loop(left, right, 1.6)
    write_mp3("bgm-undercover.mp3", out_l, out_r, "128k")


def build_bgm_undercover_vote() -> None:
    # Tense spotlight interrogation groove in F# minor / C#7: driving bass + muted noir stabs + clock tick
    left, right = make_buffer(17.6)
    chords = [
        (0.0, 4.0, [42, 54, 57, 61, 64]),   # F#m7
        (4.0, 4.0, [40, 52, 56, 59, 64]),   # E6
        (8.0, 4.0, [38, 50, 54, 57, 61]),   # Dmaj7
        (12.0, 4.0, [37, 49, 53, 56, 59]),  # C#7
    ]
    rng = random.Random(57)
    for st, dur, notes in chords:
        add_warm_pad_chord(left, right, notes, st, dur + 0.35, amp=0.14)
        # Driving 8th-pulse detective bassline
        for step in range(8):
            bass_note = notes[0] if step % 2 == 0 else notes[0] + (7 if step == 5 else 12)
            add_pluck_note(left, right, bass_note, st + step * 0.5, 0.55, amp=0.15 if step % 2 == 0 else 0.10, pan=0.5, brightness=0.18)
        # Tense heartbeat pulse on beats 1 & 3 + crisp rim tick on off-beats
        for beat in range(4):
            add_soft_pulse(left, right, st + beat * 1.0, freq_start=98.0, freq_end=40.0, amp=0.16 if beat % 2 == 0 else 0.11, dur_s=0.16)
            tick_i = int((st + beat * 1.0 + 0.5) * SAMPLE_RATE)
            for off in range(min(int(0.03 * SAMPLE_RATE), len(left) - tick_i)):
                env = math.exp(-off / (0.006 * SAMPLE_RATE))
                n = rng.uniform(-1.0, 1.0) * env * 0.05
                left[tick_i + off] += n * 0.85
                right[tick_i + off] += n * 1.15
        # High suspense vibraphone accents
        add_pluck_note(left, right, notes[3] + 12, st + 0.5, 1.4, amp=0.08, pan=0.35, brightness=0.45)
        add_pluck_note(left, right, notes[4] + 12, st + 2.5, 1.2, amp=0.075, pan=0.65, brightness=0.45)
    add_warm_pad_chord(left, right, chords[0][2], 16.0, 1.6, amp=0.14)
    add_stereo_reverb(left, right, delay_l_s=0.21, delay_r_s=0.30, feedback=0.40, wet=0.30)
    lowpass_stereo(left, right, 5000.0)
    out_l, out_r = crossfade_loop(left, right, 1.6)
    write_mp3("bgm-undercover-vote.mp3", out_l, out_r, "128k")


def build_bgm_party_upbeat() -> None:
    # Playful festive birthday marimba/kalimba groove in C major
    left, right = make_buffer(17.6)
    chords = [
        (0.0, 4.0, [48, 60, 64, 67, 71]),  # Cmaj7
        (4.0, 4.0, [45, 57, 60, 64, 67]),  # Am7
        (8.0, 4.0, [41, 53, 57, 60, 64]),  # Fmaj7
        (12.0, 4.0, [43, 55, 59, 62, 67]), # G6
    ]
    pattern = [0.0, 0.375, 0.75, 1.25, 1.5, 2.0, 2.375, 2.75, 3.25, 3.625]
    for st, dur, notes in chords:
        add_warm_pad_chord(left, right, notes[:4], st, dur + 0.3, amp=0.11)
        add_soft_pulse(left, right, st, freq_start=118.0, freq_end=48.0, amp=0.15, dur_s=0.18)
        add_soft_pulse(left, right, st + 1.0, freq_start=118.0, freq_end=48.0, amp=0.13, dur_s=0.18)
        add_soft_pulse(left, right, st + 2.0, freq_start=118.0, freq_end=48.0, amp=0.15, dur_s=0.18)
        add_soft_pulse(left, right, st + 3.0, freq_start=118.0, freq_end=48.0, amp=0.13, dur_s=0.18)
        for idx, offset in enumerate(pattern):
            note = notes[1 + (idx % (len(notes) - 1))]
            add_pluck_note(left, right, note + (12 if idx % 3 == 0 else 0), st + offset, 0.75, amp=0.12, pan=0.35 + 0.3 * (idx % 2), brightness=0.45)
    add_warm_pad_chord(left, right, chords[0][2][:4], 16.0, 1.6, amp=0.11)
    add_stereo_reverb(left, right, delay_l_s=0.18, delay_r_s=0.26, feedback=0.35, wet=0.26)
    lowpass_stereo(left, right, 6200.0)
    out_l, out_r = crossfade_loop(left, right, 1.6)
    write_mp3("bgm-party-upbeat.mp3", out_l, out_r, "128k")


# ---------------- SFX Builders ----------------

def build_sfx() -> None:
    # 1. Night Fall: deep bronze gong + dark sweep
    l, r = make_buffer(2.2)
    add_wind_ambience(l, r, amp=0.11, mod_hz=0.5, seed=3)
    add_warm_pad_chord(l, r, [38, 45, 50, 53], 0.05, 1.9, amp=0.28)
    add_soft_pulse(l, r, 0.02, freq_start=92.0, freq_end=34.0, amp=0.35, dur_s=0.65)
    add_stereo_reverb(l, r, 0.25, 0.34, 0.48, 0.38)
    lowpass_stereo(l, r, 2400.0)
    write_mp3("sfx-night-fall.mp3", l, r, "96k")

    # 2. Wolf Howl: haunting harmonic glide + cold wind
    l, r = make_buffer(2.3)
    add_wind_ambience(l, r, amp=0.10, mod_hz=0.7, seed=11)
    for i in range(int(1.9 * SAMPLE_RATE)):
        t = i / SAMPLE_RATE
        # Smooth pitch rise then long mournful fall
        f = 240.0 + 190.0 * math.exp(-((t - 0.55) / 0.35) ** 2) - 55.0 * max(0.0, t - 0.7)
        vib = 1.0 + 0.012 * math.sin(2.0 * math.pi * 5.2 * t)
        env = min(1.0, t / 0.28) * math.exp(-max(0.0, t - 0.65) * 1.45)
        w = (
            math.sin(2.0 * math.pi * f * vib * t)
            + 0.35 * math.sin(4.0 * math.pi * f * vib * t + 0.4)
            + 0.14 * math.sin(6.0 * math.pi * f * vib * t)
        ) * env * 0.24
        l[i] += w * 0.9
        r[i] += w * 1.05
    add_stereo_reverb(l, r, 0.29, 0.41, 0.50, 0.44)
    lowpass_stereo(l, r, 2800.0)
    write_mp3("sfx-wolf-howl.mp3", l, r, "96k")

    # 3. Seer Chime: mystical crystal triad
    l, r = make_buffer(1.7)
    for idx, m in enumerate([74, 79, 86, 91]):
        add_pluck_note(l, r, m, idx * 0.11, 1.2, amp=0.19, pan=0.3 + idx * 0.14, brightness=0.65)
    add_stereo_reverb(l, r, 0.21, 0.29, 0.45, 0.38)
    write_mp3("sfx-seer-chime.mp3", l, r, "96k")

    # 4. Dawn Bell: warm sunrise church bell + hopeful triad
    l, r = make_buffer(2.1)
    add_pluck_note(l, r, 55, 0.04, 1.8, amp=0.25, pan=0.5, brightness=0.55)
    add_pluck_note(l, r, 67, 0.06, 1.8, amp=0.20, pan=0.45, brightness=0.55)
    add_pluck_note(l, r, 71, 0.28, 1.6, amp=0.16, pan=0.58, brightness=0.42)
    add_pluck_note(l, r, 74, 0.44, 1.5, amp=0.15, pan=0.62, brightness=0.42)
    add_stereo_reverb(l, r, 0.24, 0.33, 0.44, 0.36)
    write_mp3("sfx-dawn-bell.mp3", l, r, "96k")

    # 5. Vote Gavel: crisp wooden double-knock
    l, r = make_buffer(0.9)
    add_soft_pulse(l, r, 0.03, freq_start=260.0, freq_end=95.0, amp=0.42, dur_s=0.13)
    add_soft_pulse(l, r, 0.24, freq_start=245.0, freq_end=90.0, amp=0.38, dur_s=0.13)
    add_stereo_reverb(l, r, 0.08, 0.11, 0.22, 0.22)
    write_mp3("sfx-vote-gavel.mp3", l, r, "96k")

    # 6. Card Flip: crisp tactile parchment snap
    l, r = make_buffer(0.45)
    rng = random.Random(99)
    for i in range(int(0.16 * SAMPLE_RATE)):
        t = i / SAMPLE_RATE
        env = math.sin(math.pi * min(1.0, t / 0.14)) * math.exp(-t * 14.0)
        n = rng.uniform(-1.0, 1.0)
        l[i] += n * env * 0.25
        r[i] += n * env * 0.22
    add_pluck_note(l, r, 69, 0.04, 0.18, amp=0.09, pan=0.52, brightness=0.2)
    lowpass_stereo(l, r, 3800.0)
    write_mp3("sfx-card-flip.mp3", l, r, "96k")

    # 7. Victory Fanfare: bright warm Cmaj9 ascending chime
    l, r = make_buffer(2.2)
    for idx, m in enumerate([60, 64, 67, 71, 72, 76, 79]):
        add_pluck_note(l, r, m, idx * 0.10, 1.4, amp=0.17, pan=0.28 + idx * 0.07, brightness=0.55)
    add_warm_pad_chord(l, r, [48, 60, 64, 67, 74], 0.25, 1.7, amp=0.16)
    add_stereo_reverb(l, r, 0.22, 0.30, 0.42, 0.35)
    write_mp3("sfx-victory.mp3", l, r, "96k")

    # 8. Clue Turn: crisp speakeasy lounge bell two-note cue
    l, r = make_buffer(1.1)
    add_pluck_note(l, r, 72, 0.03, 0.65, amp=0.22, pan=0.42, brightness=0.52)
    add_pluck_note(l, r, 79, 0.16, 0.85, amp=0.24, pan=0.58, brightness=0.58)
    add_stereo_reverb(l, r, 0.16, 0.23, 0.38, 0.30)
    write_mp3("sfx-clue-turn.mp3", l, r, "96k")

    # 9. Spy Reveal: dramatic noir showdown sting
    l, r = make_buffer(2.0)
    add_soft_pulse(l, r, 0.02, freq_start=120.0, freq_end=38.0, amp=0.34, dur_s=0.55)
    add_warm_pad_chord(l, r, [45, 52, 57, 60, 64], 0.04, 1.75, amp=0.24)
    for idx, m in enumerate([69, 72, 76, 81]):
        add_pluck_note(l, r, m, 0.08 + idx * 0.09, 1.3, amp=0.18, pan=0.35 + idx * 0.1, brightness=0.54)
    add_stereo_reverb(l, r, 0.24, 0.34, 0.45, 0.38)
    lowpass_stereo(l, r, 3800.0)
    write_mp3("sfx-spy-reveal.mp3", l, r, "96k")


def main() -> None:
    print(f"Synthesizing party game BGM & SFX into {AUDIO_DIR} ...")
    build_bgm_lobby()
    build_bgm_werewolf_night()
    build_bgm_werewolf_day()
    build_bgm_undercover()
    build_bgm_undercover_vote()
    build_bgm_party_upbeat()
    build_sfx()
    generated = sorted(p.name for p in AUDIO_DIR.glob("*.mp3"))
    print(f"Generated {len(generated)} audio files: {', '.join(generated)}")


if __name__ == "__main__":
    main()
