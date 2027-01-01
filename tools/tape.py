#!/usr/bin/env python3
"""Turns the recordings in src/sound/ into what the page plays: python3 tools/tape.py   (needs ffmpeg, cwebp and numpy)

For each recording: assets/sound/<name>.mp3 (mono), assets/tape/<name>.webp (the spectrogram: one row per 1/25 s, one
column per frequency band, the value is the brightness 0…255 before the colours) and an entry in assets/scenes.js with
the snores found in it (start, end, loudness) and the pauses between them.

The picture is made the way the app draws its own: the brightness of a band is how far it is above its usual level in
the recording (the median), so steady room noise stays black. The decibels are approximate: the loudest snore of a
recording is taken as LOUDEST and the others are placed below it by their true difference."""
import json
import pathlib
import subprocess

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
RATE, FFT, ROWS = 16000, 1024, 25          # sample rate, window, rows of the picture per second
BANDS, LOW, HIGH = 150, 70.0, 5200.0       # bands of the picture and the frequencies they span
LOW_DB, HIGH_DB = 3.0, 42.0                # above the median: where colour starts and where it is brightest
LOUDEST = {"snore": 66.0, "apnoea": 63.0}
# Seconds cut from the start, so that the silence where the loop closes is as long as between two snores.
SKIP = {"snore": 1.9}


def mel(f):
    return 2595 * np.log10(1 + f / 700)


def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def spectrum(x):
    hop = RATE // ROWS
    count = 1 + (len(x) - FFT) // hop
    window = np.hanning(FFT).astype(np.float32)
    frames = np.stack([x[i * hop:i * hop + FFT] * window for i in range(count)])
    power = np.abs(np.fft.rfft(frames, axis=1)) ** 2
    freqs = np.fft.rfftfreq(FFT, 1 / RATE)
    edges = 700 * (10 ** (np.linspace(mel(LOW), mel(HIGH), BANDS + 1) / 2595) - 1)
    bands = np.empty((count, BANDS), dtype=np.float64)
    for b in range(BANDS):
        lo, hi = edges[b], max(edges[b + 1], edges[b] + RATE / FFT)
        pick = (freqs >= lo) & (freqs < hi)
        bands[:, b] = power[:, pick].mean(axis=1) if pick.any() else power[:, np.argmin(np.abs(freqs - lo))]
    level = 10 * np.log10(power[:, (freqs >= 80) & (freqs < 2500)].sum(axis=1) + 1e-12)
    return 10 * np.log10(bands + 1e-12), level


def events(level, name):
    """Snores: stretches where the level stands well above the quiet of the recording."""
    floor = np.percentile(level, 20)
    smooth = np.convolve(level, np.ones(5) / 5, mode="same")
    loud = smooth > floor + 14
    found, start = [], None
    for i, on in enumerate(np.append(loud, False)):
        if on and start is None:
            start = i
        elif not on and start is not None:
            found.append([start, i])
            start = None
    merged = []
    for a, b in found:
        if merged and a - merged[-1][1] < 0.45 * ROWS:
            merged[-1][1] = b
        else:
            merged.append([a, b])
    merged = [(a, b) for a, b in merged if b - a >= 0.4 * ROWS]
    peaks = [np.sort(level[a:b])[-max(1, (b - a) // 4):].mean() for a, b in merged]
    top = max(peaks)
    return [[round(a / ROWS, 2), round(b / ROWS, 2), round(float(LOUDEST[name] + p - top))] for (a, b), p in zip(merged, peaks)]


def main():
    scenes = {}
    for source in sorted((ROOT / "src/sound").glob("*.oga")):
        name = source.stem
        x = load(source)[int(SKIP.get(name, 0) * RATE):]
        x = x / (np.abs(x).max() + 1e-9) * 0.89
        db, level = spectrum(x)
        above = db - np.median(db, axis=0)
        value = np.clip((above - LOW_DB) / (HIGH_DB - LOW_DB), 0, 1)
        rows = value.shape[0]
        gray = (value * 255).astype(np.uint8)
        png = ROOT / "assets/tape" / f"{name}.png"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{BANDS}x{rows}", "-i", "-", str(png)],
                       input=gray.tobytes(), check=True)
        subprocess.run(["cwebp", "-quiet", "-q", "88", "-m", "6", str(png), "-o", str(png.with_suffix(".webp"))], check=True)
        png.unlink()
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-ar", "24000",
                        "-codec:a", "libmp3lame", "-b:a", "56k", str(ROOT / "assets/sound" / f"{name}.mp3")], input=x.tobytes(), check=True)
        snores = events(level, name)
        length = round(len(x) / RATE, 2)
        # A pause is a silence of ten seconds or more between two snores, as in the app; the recording is played in a
        # loop, so the silence at its end runs on into its beginning.
        pauses = [[a[1], b[0]] for a, b in zip(snores, snores[1:]) if b[0] - a[1] >= 10]
        scenes[name] = {"length": length, "rows": rows, "snores": snores, "pauses": pauses}
        print(name, f"{length} s, {rows} rows, {len(snores)} snores {sorted({s[2] for s in snores})} dB, pauses {pauses}")
    (ROOT / "assets/scenes.js").write_text("/* Written by tools/tape.py: what was found in the recordings. */\nwindow.SCENES = "
                                           + json.dumps(scenes, separators=(",", ":")) + ";\n", encoding="utf-8")


if __name__ == "__main__":
    main()
