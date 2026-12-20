# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.5.5", "scipy==1.18.1", "soundfile==0.14.0", "pyloudnorm==0.2.0"]
# ///
"""Original instrumental score and foley for Regicida. Run with uv run tools/sound/render.py."""
from pathlib import Path
import subprocess

import numpy as np
import pyloudnorm
import soundfile as sf
from scipy import signal

OUT = Path(__file__).resolve().parents[2] / "native" / "assets" / "audio"
HZ = 44100
TAU = 2 * np.pi
rng = np.random.default_rng(33244)
meter = pyloudnorm.Meter(HZ)


def time_axis(seconds):
    return np.arange(round(seconds * HZ)) / HZ


def freq(midi):
    return 440 * 2 ** ((midi - 69) / 12)


def ramp(t, duration):
    return np.sin(np.clip(t / duration, 0, 1) * np.pi / 2) ** 2


def noise(t, band):
    filt = signal.butter(2, band, "bandpass", fs=HZ, output="sos")
    raw = signal.sosfilt(filt, rng.standard_normal(len(t)))
    return raw / np.std(raw)


def place(bus, when, sample, gain=1., pan=0.):
    """Add a voice. Wrap tails into the first bar for a seamless score."""
    if bus.ndim == 2:
        angle = (1 + pan) * np.pi / 4
        sample = sample[:, None] * np.array([np.cos(angle), np.sin(angle)])
    start = round(when * HZ) % len(bus)
    n = min(len(sample), len(bus) - start)
    bus[start:start + n] += gain * sample[:n]
    if n < len(sample):
        bus[:len(sample) - n] += gain * sample[n:]


def room(track, rt60, wet, *, loop=False):
    """A filtered room impulse, with early echoes and a diffuse field."""
    t = time_axis(rt60)
    impulse = (noise(t, [120, 4600]) * .65 + noise(t, [170, 1350]) * .35)
    impulse *= np.exp(-7 * t / rt60) * ramp(t - .03 * rt60, .04 * rt60)
    impulse /= np.linalg.norm(impulse)
    for offset, level in [(0.014, .39), (0.026, -.22), (0.039, .26), (0.05, .16)]:
        impulse[round((offset + rng.uniform(0, .005)) * HZ)] += level
    tail = signal.oaconvolve(track, impulse)
    place(track, 0, tail if loop else tail[:len(track)], wet)


def write(name, x, peak, lufs=None):
    # For the short foley, use peak calibration to preserve the transient.
    if x.ndim == 1:
        room(x, .205, .115)
        x *= ramp(time_axis(len(x) / HZ)[::-1], .014)
        # Round the spikiest transients, without hard clipping the body.
        x = np.tanh(x * 1.32 / np.max(abs(x)))
    x *= 10 ** (peak / 20) / np.max(abs(x))
    if lufs is not None:
        x *= min(1., 10 ** ((lufs - meter.integrated_loudness(x)) / 20))
    if name.endswith(".ogg"):
        subprocess.run([
            "ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(HZ),
            "-ac", "2", "-i", "-", "-c:a", "libvorbis", "-q:a", "5",
            "-fflags", "+bitexact", "-flags:a", "+bitexact", str(OUT / name),
        ], input=x.astype("<f4").tobytes(), check=True)
    else:
        sf.write(OUT / name, x, HZ, subtype="PCM_16")
    audio, rate = sf.read(OUT / name)
    assert rate == HZ and x.shape == audio.shape
    assert np.all(np.isfinite(audio)) and np.max(abs(audio)) < .9
    if audio.ndim == 2:
        # A seam no larger than a single ordinary sample transition.
        assert abs(audio[0] - audio[-1]).max() < np.std(np.diff(audio, axis=0)) * 4
    else:
        assert max(abs(audio[0]), abs(audio[-1])) < .001
    padded = np.pad(audio, (0, max(HZ // 2 - len(audio), 0))) if x.ndim == 1 else audio
    print(f"{name:15} {len(x)/HZ:6.2f}s  {20*np.log10(abs(audio).max()):5.1f} dBFS"
          f"  {meter.integrated_loudness(padded):5.1f} LUFS")


def strike(pitch=1., body=1.):
    """A small hardwood tile against a larger hollow tabletop."""
    t = time_axis(.147)
    x = .54 * np.exp(-1230*t) * noise(t, [1350, 8000])
    for hz, volume, decay in [(152, .69, 47), (295, .44, 67), (544, .23, 110),
                              (823, .47, 116), (1380, .48, 188), (2360, .24, 202),
                              (3680, .16, 295)]:
        gain = body if hz < 600 else 1.
        f = hz * (pitch if hz >= 600 else 1.) * rng.uniform(.94, 1.06)
        x += gain * volume * np.sin(TAU*f*t + rng.uniform(0, 1)) * np.exp(-decay*t)
    return x * ramp(t, .00018) * ramp(t[::-1], .013)


def slide(length, gain=1.):
    t = time_axis(length)
    grain = noise(t, [300, 1700]) + .35 * noise(t, [2400, 5800])
    pressure = .9 + .25 * np.sin(230*t + 540*t*t) + .17 * np.sin(87*t)
    air = noise(t, [95, 570])
    return (gain * pressure * grain + air) * np.sin(np.pi * t / length) ** 1.6


def foley():
    pick = np.zeros(round(.29 * HZ))
    place(pick, .001, strike(1.67, .16))
    place(pick, .022, strike(1.49, .2), .37)
    write("select.wav", pick, -10)

    move = np.zeros(round(.43 * HZ))
    place(move, 0, slide(.32, .54))
    place(move, .014, strike(1.23, .44), .95)
    write("move.wav", move, -19)

    drop = np.zeros(round(.36 * HZ))
    for when, gain in [(.002, 1.), (.011, .43), (.038, .26), (.054, .12)]:
        place(drop, when, strike(.93), gain)
    place(drop, .04, slide(.056), .062)
    write("drop.wav", drop, -5)

    flip = np.zeros(round(.61 * HZ))
    place(flip, .004, strike(1.62, .32), .65)
    place(flip, .022, slide(.289, .24), .16)
    place(flip, .303, strike(1.21, .66))
    place(flip, .327, strike(.87), .87)
    place(flip, .344, strike(1.), .33)
    write("flip.wav", flip, -6)

    shuffle = np.zeros(round(1.72 * HZ))
    for start in [.01, .46, .91]:
        place(shuffle, start, slide(.405, 1.2), .13)
        for i in range(12):
            at = start + .035 + .027*i + rng.uniform(-.01, .01)
            place(shuffle, at, strike(rng.uniform(.85, 1.6), .33), rng.uniform(.16, .47))
        place(shuffle, start+.38, strike(.9), .69)
        place(shuffle, start+.412, strike(1.), .41)
    place(shuffle, 1.421, strike(.87))
    write("shuffle.wav", shuffle, -6, -20)


def bell(midi):
    t = time_axis(2.6)
    x = np.zeros_like(t)
    for partial, gain, decay in [(1, 1, 2.6), (1.003, .6, 2.8), (2.012, .5, 3.9),
                                 (2.76, .17, 4.4), (4.81, .13, 6), (5.26, .14, 9)]:
        x += gain * np.sin(TAU*freq(midi)*partial*t) * np.exp(-decay*t)
    return x * ramp(t, .005) * ramp(t[::-1], .1)


def lute(midi):
    """A double course with independent detuning and damped inharmonic partials."""
    t = time_axis(3.7)
    x = .075 * noise(t, [930, 4650]) * np.exp(-122*t)
    for cents in (-3., 3.):
        f = freq(midi + cents / 100)
        pick = rng.uniform(.14, .26)
        offset = rng.uniform(.001, .003)
        p = TAU*f*(t + .00014 * (1 - np.exp(-18*t)) + offset)
        for k in range(1, 12):
            a = np.sin(np.pi*pick*k) / k ** 1.33
            x += a * np.sin(k*p*(1+.00006*k*k)) * np.exp(-(1.5 + k**1.3 * .33)*t)
    return x * ramp(t, .003) * ramp(t[::-1], .18)


def viol(midi, length, reed=False):
    """Gradual bow or breath, with pitch wander and a changing overtone mix."""
    t = time_axis(length)
    phase = rng.uniform(0, TAU)
    vibrato = np.sin(TAU*rng.uniform(4.4, 5.3)*t + phase) * ramp(t, .61)
    drift = .0022 * vibrato + .002 * np.sin(4*t+phase) - .008 * np.exp(-16*t)
    p = TAU*freq(midi) * np.cumsum(1 + drift) / HZ
    x = np.sin(p)
    harmonics = [.17, .1, .02, .027] if reed else [.54, .37, .22, .14, .1, .075, .04, .03]
    for k, gain in enumerate(harmonics, 2):
        x += np.sin(k*p + k*.53) * gain * (1 + .22*np.sin(k*2*t + phase))
    x += .025 * noise(t, [430, 2600] if reed else [270, 1600])
    x *= (.96 + .05 * vibrato + .07 * np.sin(7*t + phase))
    return x * ramp(t, .27 if reed else .6) * ramp(t[::-1], min(.88, length*.39))


def cue(name, notes, length, peak, lufs, chime=0.):
    x = np.zeros(round(HZ*length))
    for start, key, gain in notes:
        place(x, start, lute(key)[:len(x) - round(start * HZ)], gain)
        if length > 2:
            place(x, start, viol(key - 12, length - start - .54), gain * .32)
    if chime:
        place(x, .016, bell(chime)[:len(x)], .25)
    room(x, min(length, 1.35), .32)
    x *= ramp(time_axis(length)[::-1], .36)
    write(name+".wav", x, peak, lufs)


def cues():
    cue("turn", [(0, 62, .52), (.08, 69, .42)], 1.27, -11, -24, 81)
    cue("crown", [(0, 50, .92), (.14, 57, .7), (.26, 62, .7),
                  (.41, 65, .86), (.42, 69, .72)], 2.62, -7, -20, 74)
    cue("victory", [(0, 50, .9), (.07, 57, .81), (.24, 62, .77),
                    (.45, 64, .59), (.62, 66, .64), (.95, 69, .71),
                    (1, 74, .45)], 3.85, -6, -19, 81)
    cue("defeat", [(0, 53, .76), (.07, 60, .58), (.19, 65, .6),
                   (.53, 64, .58), (.93, 50, .8), (.99, 62, .71)], 3.65, -8, -21)


def court():
    """Sixteen bars in 6/8, eighth note = 90. Modal ground with four variations."""
    mix = np.zeros((64*HZ, 2))
    # Bass, inner voice, and two courses on the lute.
    bars = [
        (38,45,53,64), (36,43,52,60), (35,42,50,57), (33,40,55,62),
        (38,45,53,60), (41,48,57,64), (31,38,53,59), (33,40,52,60),
        (34,41,50,57), (36,43,52,62), (38,45,53,60), (33,40,55,64),
        (31,38,53,59), (36,43,52,60), (33,40,55,62), (33,40,52,57),
    ]
    for i, (bass, fifth, third, colour) in enumerate(bars):
        t = 4*i
        place(mix, t-.44, viol(bass, 4.94), .24, -.18)
        place(mix, t-.18, viol(fifth, 4.55), .12, .32)
        if i in (0, 4, 8, 12):
            place(mix, t+.12, bell(colour+12), .047, .42)
        pattern = [
            [(0,0), (.065,1), (2,2), (3.5,1)],
            [(0,0), (1,1), (3,2), (4,1), (5,0)],
            [(0,0), (.09,1), (1.5,2), (3,3), (5,2)],
            [(0,0), (1,1), (2,2), (3,1)],
        ][(i + i//4) % 4]
        for beat, voice in pattern:
            key = (fifth+12, third+12, colour, colour+7)[voice]
            at = t + beat*2/3 + rng.uniform(-.022, .022)
            place(mix, at, lute(key), rng.uniform(.19, .29), -.43 + .14*voice)
    # Leave space between the two responses and the closing cadence.
    for when, key, length in [(5.26,69,1.5), (6.4,67,1.56), (7.75,66,2.7),
                              (10.1,64,2.04), (11.9,62,2.24), (15.9,65,2.28),
                              (18.,64,1.14), (18.96,60,2.7), (22.7,62,2.51),
                              (25.1,59,1.74), (26.65,57,2.77), (32.7,65,2.25),
                              (34.77,69,1.71), (36.4,67,2.66), (39.04,64,1.32),
                              (40.,65,3.3), (43.23,64,1.77), (44.78,60,2.25),
                              (49.3,62,1.75), (50.83,59,1.4), (52.15,60,2.55),
                              (54.52,64,1.97), (56.15,62,3.), (59.,57,2.55)]:
        place(mix, when, viol(key, length, True), .124, .28)
    for channel in range(2):
        room(mix[:, channel], 3.84, .72, loop=True)
    write("court.ogg", mix, -6, -24.5)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True, parents=True)
    foley()
    cues()
    court()
