"""EI door · the voiceprint.

19 Nov 2026, 12:49, his report: *"At the end there the engine heard voices... I eventually got it to stand down."*
The ear had no idea whose voice it was, so a television or someone beside him was a finished utterance like any
other and the door answered the room.

This module measures the sound of one turn and reduces it to a short vector: where the voice sits in frequency (mel
cepstra), how much it moves, how low it is (pitch), how bright it is (centroid and rolloff). Two vectors from the same
voice land close together; two from different voices do not. The comparison is a cosine, so it is a number between
-1 and 1 and needs no training and no model file.

What this is, and what it is not:

  · It IS a courtesy gate. A room voice is not answered, which is what he asked for.
  · It is NOT a lock. A cold, a headset, or a different room moves a voice more than a stranger moves it, so the
    door must fail OPEN: no enrolment, a turn too short to measure, or a missing score all mean the turn is
    answered. The lock is the passkey; this only decides whether to spend attention.

The relay holds the audio of one turn in memory long enough to measure it and drops it at the end of that turn.
Only numbers leave, and they are the door's to keep, not the relay's.
"""
import numpy as np

SR = 16000
FRAME = 400          # 25 ms
HOP = 160            # 10 ms
NFFT = 512
NMEL = 26
NCEPS = 13
FMIN = 60.0
MIN_SECONDS = 0.45   # shorter than this is not measured at all


def _hz2mel(f):
    return 2595.0 * np.log10(1.0 + np.asarray(f, dtype=float) / 700.0)


def _mel2hz(m):
    return 700.0 * (10.0 ** (np.asarray(m, dtype=float) / 2595.0) - 1.0)


def _filterbank():
    pts = _mel2hz(np.linspace(_hz2mel(FMIN), _hz2mel(SR / 2.0), NMEL + 2))
    bins = np.floor((NFFT + 1) * pts / SR).astype(int)
    fb = np.zeros((NMEL, NFFT // 2 + 1))
    for i in range(NMEL):
        a, b, c = bins[i], bins[i + 1], bins[i + 2]
        if b <= a:
            b = a + 1
        if c <= b:
            c = b + 1
        for k in range(a, min(b, fb.shape[1])):
            fb[i, k] = (k - a) / float(b - a)
        for k in range(b, min(c, fb.shape[1])):
            fb[i, k] = (c - k) / float(c - b)
    return fb


FB = _filterbank()
WINDOW = np.hamming(FRAME)
DCT = np.cos(np.pi / NMEL * np.outer(np.arange(NCEPS), np.arange(NMEL) + 0.5)) * np.sqrt(2.0 / NMEL)


def pcm_to_float(pcm):
    """16-bit little-endian mono PCM, exactly what the door streams."""
    b = bytes(pcm)
    if len(b) % 2:
        b = b[:-1]
    return np.frombuffer(b, dtype='<i2').astype(np.float64) / 32768.0


def frames(x):
    if x.size < FRAME:
        return np.zeros((0, FRAME))
    n = 1 + (x.size - FRAME) // HOP
    idx = np.arange(FRAME)[None, :] + HOP * np.arange(n)[:, None]
    return x[idx]


def _pitch(frame):
    """A crude but honest F0: the lag with the strongest normalised autocorrelation in the speech range."""
    f = frame - frame.mean()
    e = float(np.dot(f, f))
    if e <= 1e-9:
        return 0.0
    lo, hi = int(SR / 350.0), int(SR / 60.0)
    hi = min(hi, len(f) - 1)
    if hi <= lo:
        return 0.0
    ac = np.correlate(f, f, mode='full')[len(f) - 1:]
    seg = ac[lo:hi]
    if not seg.size:
        return 0.0
    k = int(np.argmax(seg)) + lo
    if ac[k] / (ac[0] + 1e-9) < 0.3:
        return 0.0
    return SR / float(k)


def _unit(a):
    a = np.asarray(a, dtype=float)
    n = float(np.linalg.norm(a))
    return a / n if n > 1e-9 else a


# Each block is normalised on its own before they are joined. Without this the cepstral means, which are large
# numbers, swamp every other block and two different voices score 0.99 (measured on the first draft of this file).
# The weights say how much each part of the sound is trusted: the shape of the voice most, the room least.
W_MEAN, W_STD, W_ENERGY, W_PITCH, W_BRIGHT = 1.0, 0.5, 0.4, 1.2, 0.3


def signature(pcm):
    """The vector for one turn of speech, or None when there is not enough of it to measure."""
    x = pcm_to_float(pcm)
    if x.size < int(SR * MIN_SECONDS):
        return None
    fr = frames(x)
    if fr.shape[0] < 8:
        return None
    energy = np.sqrt((fr ** 2).mean(axis=1) + 1e-12)
    # Only the frames where he is actually speaking carry his voice; silence is the room, not him.
    floor = max(float(np.percentile(energy, 55)), 0.004)
    keep = energy >= floor
    voiced = fr[keep]
    if voiced.shape[0] < 6:
        return None
    spec = np.abs(np.fft.rfft(voiced * WINDOW, n=NFFT)) ** 2
    mel = np.log(spec @ FB.T + 1e-10)
    ceps = (mel @ DCT.T)[:, 1:]              # c0 is loudness, and loudness is the room, not the voice
    mag = np.sqrt(spec)
    freqs = np.arange(spec.shape[1]) * (SR / float(NFFT))
    tot = mag.sum(axis=1) + 1e-12
    centroid = (mag * freqs).sum(axis=1) / tot
    f0 = np.array([_pitch(f) for f in voiced])
    f0 = f0[f0 > 0]
    parts = np.concatenate([
        W_MEAN * _unit(ceps.mean(axis=0)),                       # where the voice sits
        W_STD * _unit(ceps.std(axis=0)),                         # how much it moves
        W_ENERGY * _unit([energy[keep].mean(), energy[keep].std()]),
        W_PITCH * _unit([float(np.median(f0)) if f0.size else 0.0,
                         float(np.std(f0)) if f0.size else 0.0]),
        W_BRIGHT * _unit([centroid.mean()]),
    ]).astype(float)
    if not np.all(np.isfinite(parts)):
        return None
    v = _unit(parts)
    if not np.any(v):
        return None
    return {
        "v": [round(float(t), 6) for t in v],
        "secs": round(x.size / float(SR), 2),
        "voiced": int(voiced.shape[0]),
    }


def centroid_of(sigs):
    """An enrolment is several samples of the same voice: the mean direction is the voice."""
    vecs = [np.asarray(s["v"], dtype=float) for s in sigs if s and s.get("v")]
    if not vecs:
        return None
    m = np.mean(np.stack(vecs), axis=0)
    n = float(np.linalg.norm(m))
    if n <= 1e-9:
        return None
    return [round(float(t), 6) for t in (m / n)]


def score(a, b):
    """Cosine between two vectors. 1 is the same voice, near 0 is a different one."""
    try:
        x = np.asarray(a, dtype=float)
        y = np.asarray(b, dtype=float)
        if x.shape != y.shape or not x.size:
            return None
        nx, ny = float(np.linalg.norm(x)), float(np.linalg.norm(y))
        if nx <= 1e-9 or ny <= 1e-9:
            return None
        return round(float(np.dot(x, y) / (nx * ny)), 4)
    except Exception:
        return None
