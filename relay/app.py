"""EI door · speech relay.

The door page cannot call Google's streaming recognition directly: it is a bidirectional gRPC call and a browser
speaks HTTP and websockets. This relay closes that gap. The page streams microphone frames to it over a websocket,
the relay holds the gRPC stream to Google, and text comes back.

Contract (the door page is the only caller):
  wss://<relay>/stt            binary frames = 16-bit little-endian PCM, mono, 16 kHz
                               text frame {"t":"end"} finishes the stream
  back to the page             {"t":"partial","text":...}
                               {"t":"final","text":...,"conf":0.0,"lang":"en-US"}
                               {"t":"end"}
                               {"t":"error","why":...}
  wss://<relay>/stt?dbg=1      the same, plus {"t":"dbg","step":...} markers
  wss://<relay>/stt?enrol=1    ENROLMENT, not listening: the frames are his voice sample, nothing goes to Google,
                               and the answer is {"t":"voiceprint","ok":true,"v":[...],"secs":..}
  on every final               {"vp":0.0..1.0} - how much this turn sounds like the enrolled voice. The relay only
                               measures; the DOOR decides what to do about it.

English is fixed in the request, not hinted, because the point is that the recogniser may not decide his word was
another language (18 Nov 2026: "da capo from Ace of Base" came back as "カップ from Ace of Base").

Nothing is stored. No audio written, no transcript logged, no body kept. The relay is a pipe. The one exception is
the length of one turn, which is held in memory for the few milliseconds it takes to measure the voice (see
voiceprint.py) and then dropped.

WHY THE GOOGLE CALL RUNS IN A THREAD: the async client's streaming_recognize returns a coroutine that never
returned on the live service (build 00003: it hung after "called" and no words ever came back). The synchronous
client with a blocking request generator is the path Google's own sample uses, so the gRPC stream lives in one
worker thread and results are handed back to the websocket through the event loop.
"""
import asyncio
import json
import os
import queue
import threading
import time
import traceback
from datetime import timedelta

import base64
import urllib.parse

import aiohttp
from aiohttp import web, WSMsgType
from google.cloud import speech_v2
from google.cloud.speech_v2.types import cloud_speech

import voiceprint as vp

PROJECT = os.environ.get("GOOGLE_CLOUD_PROJECT") or os.environ.get("PROJECT_ID") or ""
LOCATION = os.environ.get("STT_LOCATION", "global")
# BUILD 454. MORE THAN ONE LANGUAGE CODE, SO IT CAN BE TESTED RATHER THAN ASSUMED.
# 3 Dec 2026, 21:41: Boss read Google's own table with me, which has no en-ZA row for any model in any
# location, and then said "let's try it". The one locale-shaped question left is whether latest_long
# accepts MORE THAN ONE language code in a single request. Nobody has tried it, and Google's docs do not
# say. So the pin becomes a list: comma-separated in STT_LANGUAGE, sent as the repeated language_codes
# field. The default is one code and behaves exactly as before, so this changes nothing until an
# operator sets two.
# A semicolon separates too, because gcloud reads a comma in --update-env-vars as the start of the next
# variable, so a comma-separated list cannot be set from the command line without escaping it.
_LANGS = [c.strip() for c in os.environ.get("STT_LANGUAGE", "en-US").replace(";", ",").split(",") if c.strip()]
LANGUAGES = _LANGS or ["en-US"]
LANGUAGE = LANGUAGES[0]
MODEL = os.environ.get("STT_MODEL", "latest_long")
SAMPLE_RATE = int(os.environ.get("STT_SAMPLE_RATE", "16000"))
ALLOWED_ORIGIN = os.environ.get("ALLOWED_ORIGIN", "https://door.effectra.ai")
RELAY_TOKEN = os.environ.get("RELAY_TOKEN", "")

# BUILD 470. THE SCRIBE IS HANDED AUDIO THE RELAY ALREADY HAS.
# Boss, 4 Dec 2026 22:07, after build 469 named the cost: of a 2276ms scribe turn, ElevenLabs took 350ms
# and the OTHER 1923ms was the page pushing a 348KB WAV up his own line at about 1.4Mbps. Measured the same
# hour from the engine's side, the identical body reaches the function in 0.22s, so the wait is the burst,
# not the platform and not the model. The relay has been receiving those frames one by one the whole time
# the turn was being spoken, and until now it threw them away after measuring the voiceprint. So the relay
# does the scribe, server to server, and the page sends a flag instead of a file.
# THE KEY IS THE SWITCH: with no ELEVENLABS_API_KEY the relay announces scribe:false and behaves exactly as
# before, so an undeployed key cannot half-break a turn.
ELEVENLABS_KEY = os.environ.get("ELEVENLABS_API_KEY", "")
SCRIBE_MODEL = os.environ.get("SCRIBE_MODEL", "scribe_v2")
SCRIBE_TIMEOUT = float(os.environ.get("SCRIBE_TIMEOUT", "25"))

# BUILD 472. TWO THINGS BOSS ASKED FOR AT 22:38.
# 1. "stop the wrap." ElevenLabs' own parameter list for /v1/speech-to-text has file_format, and its
#    description says of pcm_s16le_16: "the input audio must be 16-bit PCM at a 16kHz sample rate, single
#    channel (mono), and little-endian byte order. Latency will be lower than with passing an encoded
#    waveform." Our frames are already exactly that, so the WAV header we were adding was 44 bytes of
#    container to tell them something they can be told in a field. The wrap goes; the fallback stays,
#    because a rejected format must not cost him a turn.
# 2. "Jhb to 11 labs.. we should confirm that not assume". I said the fixed ~700ms was the Johannesburg to
#    ElevenLabs distance and I had not measured it. It cannot be measured from the engine's sandbox either:
#    from there both api.elevenlabs.io and this relay answer in 54ms, because Cloud Run's anycast edge
#    terminates TLS near the caller, which hides the backbone entirely. Only code running IN Johannesburg
#    can time that path, so the relay now does: /alive?probe=1 times a bare unauthenticated GET to
#    api.elevenlabs.io from here and reports it. A 401 is a perfect result; it still crossed the wire and
#    it costs nothing.
# The relay's OWN revision counter, not the page's, and digits only: a deploy must be provable from
# outside, and the suite pins the mechanism rather than a digit so a letter suffix would defeat it.
# 5 Dec 2026, 19:20: the marker was left at 508 when Dullstroom was added, so a deploy carrying the new keyterm
# would still report 508 and neither Boss nor EI could tell whether it had landed. /alive is the only proof a
# deploy took, so it moves with every change to this file. 519 carries Dullstroom: 19 live keyterms.
BUILD = "521"

# BUILD 476. THE LEG PROBE. The scribe call is made from here, in Johannesburg, and the function that
# used to make it measured 288-577ms for the same model. A bare GET from here to their API alone is
# 435-680ms, so the distance is most of the difference. Before moving the call, measure the leg with a
# turn-sized body: a probe that transcribes nothing costs nothing, and the pad keeps it honest.
VOICE_FN_URL = os.environ.get(
    "VOICE_FN_URL",
    "https://base44.app/api/apps/6a9992461f0a08877ba0f3a1/functions/eiVoiceHear",
)
TURN_BYTES = 348 * 1024
MAX_STREAM_SECONDS = int(os.environ.get("MAX_STREAM_SECONDS", "600"))

# THE DOOR'S OWN WORDS, SO THE RECOGNISER LEANS TOWARD THEM.
# 19 Nov 2026, 01:06: he said "start fresh" and the ear returned "Stored fresh." at 0.669 - above the door's confidence
# line, so nothing caught it and the welcome-back question went unanswered. These are the phrases the door itself uses,
# not a guess at his vocabulary: the two answers to its own question, the two journeys, the payment ask, and the
# sentence he repeats most. A phrase set is a lean, never a rule: he can still say anything he likes.
PHRASES = [
    "start fresh", "carry on", "carry on where we left off", "start a fresh session",
    "make a song", "create a song", "share a song", "make a payment request", "payment request",
    "what is the weather", "what's the weather", "in ballito", "put it on my shelf", "play it",
    "yes please", "no thank you", "that's right", "not that one", "which song", "which one",
    "what should the song say", "what kind of music", "do you want a cover picture",
    "one hundred rand", "two hundred rand", "five hundred rand", "one thousand rand",
    # 19 Nov 2026, 23:4x: he asked about the ATP Finals and the ear returned "80 EP" - an acronym it spells as numbers,
    # because nothing had told it that this acronym is a word he says. The door also puts it back after the fact
    # (repairAcronyms), but a phrase here stops the mishearing happening at all, which is the better place for it.
    "ATP", "ATP Finals", "Nitto ATP Finals", "the ATP Finals", "EI", "Effectra",
    # 5 Dec 2026: same fault as the keyterm above, carried here too so the fallback reader agrees with the live one.
    "Annalize",
    # 20 Nov 2026, 14:58: "Keeps on hearing test as taste!" In South African English "test" and "taste" sit very close
    # together and the recogniser prefers the commoner word, so his own line read "I'm going to taste it on a different
    # version" when he was talking about a test. The door puts it back after the fact (WORD_REPAIRS, build 404), but a
    # phrase here stops the mishearing happening at all, which is the better place for it.
    "test", "test it", "test the door", "test build", "testing",
]
IDLE_SECONDS = int(os.environ.get("IDLE_SECONDS", "30"))
# THE VOICE. 19 Nov 2026, 12:49: "At the end there the engine heard voices... I eventually got it to stand down."
VP_ON = os.environ.get("VP_ON", "1") == "1"
VP_FLOOR = float(os.environ.get("VP_FLOOR", "0.90"))       # the door's line, published so it can be seen
MAX_TURN_AUDIO = SAMPLE_RATE * 2 * 45                      # a turn longer than this is not a turn
SOCKET_IDLE_SECONDS = int(os.environ.get("SOCKET_IDLE_SECONDS", "900"))
# THE VOICE ACTIVITY TIMEOUT. Boss, 3 Dec 2026: "voice_activity_timeout, needs to at last have a value for now."
# The message carries TWO timeouts, and both are set, because they answer the two ways a stream sits idle:
#   speech_end_timeout   - how long after he stops speaking Google closes the stream. The door's own ear closes a
#                          turn at 1.8s of silence, so 10s can never cut a normal turn, and it turns Google's
#                          confused "Stream timed out after receiving no more client requests" abort into a clean end.
#   speech_start_timeout - how long Google waits for speech to start at all. 20s, so a turn opened on a stray frame
#                          closes on its own instead of hanging until the relay's own deadline.
VAD_END_MS = int(os.environ.get("STT_VAD_END_MS", "10000"))
VAD_START_MS = int(os.environ.get("STT_VAD_START_MS", "20000"))
# STEP ONE (Boss's route, 3 Dec 2026 20:37): ask Google for five readings of the same audio instead of one.
# Not a fix and not a guess: it answers whether the language-model prior overwrites the whole beam, or whether
# the right reading is sitting at rank two or three where nobody has ever looked. Strings only - Google puts
# word confidence on the top result alone, so alternatives can never be scored, only compared.
ALTS = int(os.environ.get("STT_ALTS", "5"))


def _duration_ms(ms):
    """A google.protobuf.Duration as proto-plus wants it: seconds and nanos, nothing invented."""
    ms = max(0, int(ms))
    return {"seconds": ms // 1000, "nanos": (ms % 1000) * 1000000}
# THE FALLBACK. A flag Google refuses must never be able to take the ear down: on a refusal the relay logs it and
# the next turn runs on the known-good config. FEATURES_OFF is the switch, and /alive publishes it.
FEATURES_OFF = False


def log(*a):
    print("stt:", *a, flush=True)


def recognizer_path():
    """The v2 API wants the recognizer named. `_` is the built-in default; English is fixed inline below."""
    return "projects/%s/locations/%s/recognizers/_" % (PROJECT, LOCATION)


def sync_client():
    endpoint = None if LOCATION in ("", "global") else "%s-speech.googleapis.com" % LOCATION
    return speech_v2.SpeechClient(client_options={"api_endpoint": endpoint} if endpoint else None)


def streaming_config(extended=None):
    """The recognition config, in two shapes.

    BASE is the known-good shape the relay has run since 20 Nov. EXTENDED adds the three switches Boss ruled on
    3 Dec 2026, and it is what the door uses. `extended=None` means "whichever the relay is currently on", so a
    fallback after a refusal reaches the next turn without anything else changing.

    NOT ADDED, on his own words: transcript_normalization.entries ("so it would manufacture the fault it repairs.
    - Agreed"). A blind search and replace would turn a genuine "sing me a song" into "send me a song", so the
    replacement list stays out of the config entirely.
    """
    if extended is None:
        extended = not FEATURES_OFF
    features = cloud_speech.RecognitionFeatures(enable_automatic_punctuation=True)
    streaming = cloud_speech.StreamingRecognitionFeatures(interim_results=True)
    if extended:
        # word confidence: the doubt moves from the line to the word, so the door can ask about THAT word
        features.enable_word_confidence = True
        # five hypotheses, so the door can see whether the true reading is one of them
        if ALTS > 1:
            features.max_alternatives = ALTS
        # Google's own voice activity: it separates "the audio arrived and nothing was recognised" from
        # "the audio never arrived", which is the silence nobody could prove on 3 Dec
        streaming.enable_voice_activity_events = True
        if VAD_END_MS > 0 or VAD_START_MS > 0:
            # built as a dict because the field is a message of its own, not a bare Duration
            tmo = {}
            if VAD_END_MS > 0:
                tmo["speech_end_timeout"] = _duration_ms(VAD_END_MS)
            if VAD_START_MS > 0:
                tmo["speech_start_timeout"] = _duration_ms(VAD_START_MS)
            streaming.voice_activity_timeout = tmo
    return cloud_speech.StreamingRecognitionConfig(
        config=cloud_speech.RecognitionConfig(
            explicit_decoding_config=cloud_speech.ExplicitDecodingConfig(
                encoding=cloud_speech.ExplicitDecodingConfig.AudioEncoding.LINEAR16,
                sample_rate_hertz=SAMPLE_RATE,
                audio_channel_count=1,
            ),
            language_codes=LANGUAGES,
            model=MODEL,
            features=features,
            adaptation=cloud_speech.SpeechAdaptation(
                phrase_sets=[cloud_speech.SpeechAdaptation.AdaptationPhraseSet(
                    inline_phrase_set=cloud_speech.PhraseSet(
                        phrases=[cloud_speech.PhraseSet.Phrase(value=p, boost=12.0) for p in PHRASES]
                    )
                )]
            ),
        ),
        streaming_features=streaming,
    )


def looks_like_config_refusal(payload):
    """Did Google refuse the CONFIG rather than fail the audio? A refusal names the argument."""
    p = str(payload or "").lower()
    if "stream timed out" in p or "no more client requests" in p:
        return False
    if "invalid_argument" in p or "invalid argument" in p:
        return True
    return ("not supported" in p) or ("unsupported" in p) or ("unknown field" in p)


class StreamCount:
    """What this relay actually received on one stream.

    Boss, 3 Dec 2026: "It is our own relay counting what it received on each stream: bytes in, frames in, first and
    last timestamp - BUT we need to have the rest as well." So the count travels to the door on every turn, empty or
    not: a stream of zero frames is the proof that the audio never left the page, and a stream of 32 seconds that
    produced no words is the proof that the audio arrived and was not recognised. Those are different faults and
    until now they looked identical.
    """
    def __init__(self):
        self.frames = 0
        self.bytes = 0
        self.dropped = 0
        self.first = 0.0
        self.last = 0.0

    def take(self, n):
        now = time.time()
        if not self.first:
            self.first = now
        self.last = now
        self.frames += 1
        self.bytes += int(n or 0)

    def drop(self):
        self.dropped += 1

    def seconds(self):
        return round(self.bytes / float(SAMPLE_RATE * 2), 3) if self.bytes else 0.0

    def frame(self):
        return {"t": "stream", "frames": self.frames, "bytes": self.bytes, "drop": self.dropped,
                "secs": self.seconds(), "first": round(self.first, 3), "last": round(self.last, 3)}


def result_frame(r, vp_score=None, language=LANGUAGE):
    """One result, as the door reads it. Nothing is invented when Google sends nothing."""
    alts = list(getattr(r, "alternatives", None) or [])
    alt = alts[0] if alts else cloud_speech.SpeechRecognitionAlternative()
    frame = {"t": "final" if r.is_final else "partial", "text": alt.transcript}
    if r.is_final and len(alts) > 1:
        # STEP ONE: every reading Google returned, in Google's own order, as plain strings.
        # Deliberately strings and not objects: per-word confidence exists on rank one only, so an object
        # carrying scores would invite a comparison the API cannot support.
        frame["alts"] = [str(getattr(a, "transcript", "") or "") for a in alts]
    stab = getattr(r, "stability", None)
    if stab:
        frame["stab"] = round(float(stab), 3)
    if r.is_final:
        frame["conf"] = round(float(getattr(alt, "confidence", 0.0) or 0.0), 3)
        frame["lang"] = (r.language_code or language)
        words = getattr(alt, "words", None)
        if words:
            frame["words"] = [{"w": w.word, "c": round(float(getattr(w, "confidence", 0.0) or 0.0), 3)}
                              for w in words]
        if "alts" not in frame:
            # one hypothesis still carries the field so the door never has to test for it, but an EMPTY
            # result carries an empty list: [""] would be a reading Google never sent.
            frame["alts"] = [frame["text"]] if alts else []
        if vp_score:
            # the vector travels so the door can compare it with the one it keeps; the relay keeps nothing
            frame["vpv"] = vp_score["v"]
            frame["vps"] = vp_score["secs"]
    return frame


def vad_frame(resp):
    """Google's own voice activity, as one frame. Absent when the response carries no event."""
    t = getattr(resp, "speech_event_type", None)
    if not t:
        return None
    try:
        name = cloud_speech.StreamingRecognizeResponse.SpeechEventType(t).name
    except Exception:
        return None
    event = {"SPEECH_ACTIVITY_BEGIN": "begin", "SPEECH_ACTIVITY_END": "end",
             "END_OF_SINGLE_UTTERANCE": "single"}.get(name)
    if not event:
        return None
    out = {"t": "vad", "event": event}
    off = getattr(resp, "speech_event_offset", None)
    if off is not None:
        try:
            out["off"] = int(round(off.total_seconds() * 1000))
        except Exception:
            pass
    return out


async def leg_probe():
    # BUILD 476. How long a turn-sized body takes to reach eiVoiceHear and come back.
    # Not a transcription: the function answers a ping before it requires audio, so this measures the
    # leg and nothing else - our hop, the function waking, and the reply. Run twice, because the first
    # call may be paying a cold start that a live turn would never pay.
    body = json.dumps({"provider": "ping", "pad": "A" * TURN_BYTES}).encode()
    out = {"ok": False, "bytes": len(body), "url": VOICE_FN_URL}
    t0 = time.time()
    try:
        async with aiohttp.ClientSession() as s:
            async with s.post(VOICE_FN_URL, data=body,
                              headers={"content-type": "application/json"},
                              timeout=aiohttp.ClientTimeout(total=30)) as r:
                d = await r.json(content_type=None)
                status = r.status
        out.update({
            "ok": bool(d.get("ok")),
            "leg_ms": round((time.time() - t0) * 1000),
            "fn_ms": d.get("fn_ms"),
            "via": d.get("via"),
            "pad_bytes": d.get("pad_bytes"),
            "status": status,
        })
    except Exception as e:
        out.update({"why": str(e)[:200], "leg_ms": round((time.time() - t0) * 1000)})
    return out


async def tts(request):
    """BUILD 480. One line in, the same line spoken, as base64 PCM the door's own play path already takes.

    WHAT IT REFUSES, STATED HERE SO IT IS NOT DISCOVERED LATER: no key, no voice, an empty line, or a line over
    TTS_MAX_CHARS is refused with a reason rather than spoken. The text is passed through verbatim - this endpoint
    does not rewrite, summarise or punctuate, because the door has already decided exactly what it wants said.
    """
    if not ELEVENLABS_KEY:
        return web.json_response({"ok": False, "why": "no key on the relay"}, status=503)
    try:
        body = await request.json()
    except Exception:
        return web.json_response({"ok": False, "why": "not json"}, status=400)
    text = str((body or {}).get("text") or "").strip()
    if not text:
        return web.json_response({"ok": False, "why": "nothing to say"}, status=400)
    if len(text) > TTS_MAX_CHARS:
        return web.json_response({"ok": False, "why": "line too long: %d chars, max %d" % (len(text), TTS_MAX_CHARS)},
                                 status=400)
    voice = str((body or {}).get("voice") or TTS_VOICE)
    model = str((body or {}).get("model") or TTS_MODEL)
    url = "https://api.elevenlabs.io/v1/text-to-speech/%s/stream?output_format=%s" % (voice, TTS_FORMAT)
    # BUILD 507. The settings are sent with every line, and speed is the only one: stability, similarity and style
    # are left at the model's own defaults because Boss chose this voice for how it already sounds, and moving them
    # would change the voice he picked rather than the pace he asked for.
    payload = json.dumps({"text": text, "model_id": model,
                          "voice_settings": {"speed": TTS_SPEED}}).encode()
    t0 = time.time()
    ttfb = None
    chunks = []
    try:
        timeout = aiohttp.ClientTimeout(total=30)
        async with aiohttp.ClientSession(timeout=timeout) as sess:
            async with sess.post(url, data=payload,
                                 headers={"xi-api-key": ELEVENLABS_KEY, "content-type": "application/json"}) as r:
                if r.status != 200:
                    detail = (await r.text())[:200]
                    log("tts refused by the voice:", r.status, detail)
                    return web.json_response({"ok": False, "why": "voice refused: %d %s" % (r.status, detail)},
                                             status=502)
                async for chunk in r.content.iter_chunked(4096):
                    if ttfb is None:
                        ttfb = time.time() - t0
                    chunks.append(chunk)
    except Exception as e:
        log("tts failed:", type(e).__name__, str(e)[:160])
        return web.json_response({"ok": False, "why": "%s: %s" % (type(e).__name__, str(e)[:160])}, status=502)
    pcm = b"".join(chunks)
    total = time.time() - t0
    # measured, not assumed: the door logs these beside its own first-word time
    log("tts spoke %d chars in %dms (first byte %dms) as %s" % (
        len(text), int(total * 1000), int((ttfb or total) * 1000), TTS_FORMAT))
    return web.json_response({
        "ok": True,
        "voice": voice,
        "model": model,
        "format": TTS_FORMAT,
        "rate": TTS_RATE,
        "chars": len(text),
        "bytes": len(pcm),
        "ttfb_ms": int((ttfb or total) * 1000),
        "total_ms": int(total * 1000),
        "pcm_b64": base64.b64encode(pcm).decode(),
    })


# BUILD 484. THE RELAY MUST LET THE DOOR'S OWN PAGE READ ITS ANSWER.
# 5 Dec 2026, 01:29: every spoken line in the trace read "mouth.tts.failed Load failed", from build 480 onwards, so
# Chris never spoke once and the model's own voice kept filling in. Measured against the live service: OPTIONS /tts
# answers 405 with "allow: POST", and the POST itself carries no Access-Control-Allow-Origin. The browser therefore
# discards a perfectly good 200, and Safari reports that as "Load failed". The door lives on door.effectra.ai and
# this service on run.app, so every call is cross-origin and every call needs these headers.
ALLOWED_ORIGINS = {
    "https://door.effectra.ai",
    "https://effectraintel.github.io",
}


def origin_allowed(origin):
    if not origin:
        return False
    if origin in ALLOWED_ORIGINS:
        return True
    # any pinned or preview host under the estate's own domain
    return origin == "https://effectra.ai" or origin.endswith(".effectra.ai")


@web.middleware
async def cors(request, handler):
    origin = request.headers.get("Origin", "")
    if request.method == "OPTIONS":
        resp = web.Response(status=204)
    else:
        resp = await handler(request)
    if origin_allowed(origin):
        resp.headers["Access-Control-Allow-Origin"] = origin
        resp.headers["Vary"] = "Origin"
        resp.headers["Access-Control-Allow-Methods"] = "POST, GET, OPTIONS"
        resp.headers["Access-Control-Allow-Headers"] = "content-type"
        resp.headers["Access-Control-Max-Age"] = "600"
    return resp


async def alive(request):
    # BUILD 472: a deploy must be provable from outside, so the revision names itself.
    if request.query.get("leg") == "1":
        first = await leg_probe()
        second = await leg_probe()
        return web.json_response({"build": BUILD, "leg": {"cold": first, "warm": second}})
    if request.query.get("probe") == "1":
        return web.json_response({"build": BUILD, "path": await probe_path()})
    return web.json_response({
        "build": BUILD,
        "ok": bool(PROJECT),
        "project": PROJECT or None,
        "location": LOCATION,
        "recognizer": recognizer_path() if PROJECT else None,
        "language": LANGUAGE,
        "languages": LANGUAGES,
        "model": MODEL,
        "sample_rate": SAMPLE_RATE,
        # the door's phrase set, so a deploy can be seen from outside rather than assumed
        "phrases": len(PHRASES),
        # the voiceprint, so a deploy can be seen from outside rather than assumed
        "voiceprint": VP_ON,
        "vp_floor": VP_FLOOR,
        "vp_dim": 30,
        # the three switches Boss ruled on 3 Dec 2026, published so a deploy can be seen from outside
        "word_confidence": not FEATURES_OFF,
        "voice_activity_events": not FEATURES_OFF,
        "vad_end_ms": VAD_END_MS if not FEATURES_OFF else 0,
        "vad_start_ms": VAD_START_MS if not FEATURES_OFF else 0,
        "features_off": FEATURES_OFF,
        "max_alternatives": ALTS if not FEATURES_OFF else 1,
        # BUILD 470. The scribe, published so a deploy can be seen from outside rather than assumed: if
        # scribe is false the key did not land on the service and the door will use its old HTTP path.
        "scribe": bool(ELEVENLABS_KEY),
        "scribe_model": SCRIBE_MODEL if ELEVENLABS_KEY else None,
        # BUILD 477. The fourth reader, published for the same reason as everything above it: on 4 Dec the
        # deploy was reported as done while the service was still serving 473, and /alive could not tell them
        # apart because I never bumped this marker. It says 477 now, and `live` is the reader itself.
        "live": bool(ELEVENLABS_KEY),
        "live_model": LIVE_MODEL if ELEVENLABS_KEY else None,
        "live_fallback_model": LIVE_FALLBACK_MODEL if ELEVENLABS_KEY else None,
        "live_keyterms": len(KEYTERMS) if ELEVENLABS_KEY else 0,
        # BUILD 520: the library, published because a deploy must be provable from outside. If this reads 0 the
        # file did not land on the image and v3 Live would be running on keyterms alone without saying so.
        "live_library": len(KEYTERM_LIBRARY) if ELEVENLABS_KEY else 0,
        # BUILD 521: a library model with no library is a misconfiguration, not a preference. Said once at boot so
        # the Cloud Run log names it, because /alive can only publish the count and a 0 has more than one cause.
        "live_library_expected": LIVE_MODEL in LIBRARY_MODELS,
        # BUILD 480. The voice, published for the same reason: a deploy must be provable from outside.
        "tts": bool(ELEVENLABS_KEY),
        "tts_voice": TTS_VOICE if ELEVENLABS_KEY else None,
        "tts_model": TTS_MODEL if ELEVENLABS_KEY else None,
        "tts_format": TTS_FORMAT,
        # BUILD 507: the pace, published for the same reason as the voice above it. A deploy that did not land
        # would otherwise look identical from outside.
        "tts_speed": TTS_SPEED if ELEVENLABS_KEY else None,
        "tts_max_chars": TTS_MAX_CHARS,
        "counts": True,
    })


def google_worker(audio, out, loop, cfg):
    """One gRPC stream, one thread, blocking generator. Results go back through the loop."""

    def requests():
        yield cloud_speech.StreamingRecognizeRequest(
            recognizer=recognizer_path(), streaming_config=cfg
        )
        while True:
            chunk = audio.get()
            if chunk is None:
                return
            yield cloud_speech.StreamingRecognizeRequest(audio=chunk)

    try:
        client = sync_client()
        for resp in client.streaming_recognize(requests=requests()):
            loop.call_soon_threadsafe(out.put_nowait, ("resp", resp))
    except Exception as e:
        loop.call_soon_threadsafe(out.put_nowait, ("err", "%s: %s" % (type(e).__name__, str(e)[:300])))
        log("google failed:", type(e).__name__, str(e)[:300])
    finally:
        loop.call_soon_threadsafe(out.put_nowait, ("done", None))


# BUILD 471. ONE TLS SESSION, KEPT OPEN, BECAUSE THE FIRST RELAY TURN PROVED IT COSTS 700ms.
# Measured on Boss's own door, 4 Dec 2026 22:27: the relay carried the turn 1149ms after the ear closed it
# (down from 1741-2276ms when the page uploaded), but `model_ms` inside the relay read 1293ms where the same
# ElevenLabs call from a warm client reads 288-577ms. The audio was smaller than before, so the work cannot
# be the difference: the difference is that scribe_turn opened a NEW aiohttp session per turn, paying DNS and
# a TLS handshake to api.elevenlabs.io from africa-south1 every time. One session, kept alive, pays it once.
# The session is per process, which is what Cloud Run gives us; if it dies it is rebuilt on the next turn.
_SCRIBE_SESSION = None


def scribe_session():
    global _SCRIBE_SESSION
    if _SCRIBE_SESSION is None or _SCRIBE_SESSION.closed:
        _SCRIBE_SESSION = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=SCRIBE_TIMEOUT))
        log("opened the scribe session")
    return _SCRIBE_SESSION


def wav_bytes(pcm, rate=SAMPLE_RATE, channels=1, width=2):
    """The turn as a WAV, built here so nothing has to travel to build it."""
    import struct
    return (b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt "
            + struct.pack("<IHHIIHH", 16, 1, channels, rate,
                          rate * channels * width, channels * width, width * 8)
            + b"data" + struct.pack("<I", len(pcm)) + pcm)


async def scribe_turn_wrapped(pcm, t0):
    """The old shape, kept only as the fallback for a refused file_format. Costs one extra request."""
    form = aiohttp.FormData()
    form.add_field("file", wav_bytes(pcm), filename="turn.wav", content_type="audio/wav")
    form.add_field("model_id", SCRIBE_MODEL)
    sess = scribe_session()
    async with sess.post("https://api.elevenlabs.io/v1/speech-to-text",
                         headers={"xi-api-key": ELEVENLABS_KEY}, data=form) as r:
        body = await r.text()
        if r.status != 200:
            return {"ok": False, "why": "scribe wrapped %d: %s" % (r.status, body[:160]),
                    "model_ms": int((time.time() - t0) * 1000)}
        d = json.loads(body or "{}")
        text = str(d.get("text") or "").strip()
        return {"ok": bool(text), "text": text, "why": None if text else "scribe returned no words",
                "model_ms": int((time.time() - t0) * 1000), "wrapped": True,
                "bytes": len(pcm), "secs": round(len(pcm) / (SAMPLE_RATE * 2), 2)}


async def probe_path():
    """BUILD 472. How far away is ElevenLabs, measured from Johannesburg rather than assumed.
    A bare unauthenticated GET: no audio, no model, no credits. A 401 is the expected answer and still
    proves the round trip, which is the whole question."""
    t0 = time.time()
    out = {"from": "africa-south1", "target": "api.elevenlabs.io"}
    try:
        timeout = aiohttp.ClientTimeout(total=20)
        async with aiohttp.ClientSession(timeout=timeout) as sess:
            t1 = time.time()
            async with sess.get("https://api.elevenlabs.io/v1/models") as r:
                t2 = time.time()
                await r.text()
                t3 = time.time()
                out.update({"ok": True, "status": r.status,
                            "headers_ms": int((t2 - t1) * 1000),
                            "total_ms": int((t3 - t0) * 1000)})
    except Exception as e:
        out.update({"ok": False, "why": "%s: %s" % (type(e).__name__, str(e)[:160]),
                    "total_ms": int((time.time() - t0) * 1000)})
    return out


async def scribe_turn(pcm):
    """Hand this turn's own bytes to ElevenLabs. Never raises: a refusal is a returned fact."""
    t0 = time.time()
    if not ELEVENLABS_KEY:
        return {"ok": False, "why": "no ELEVENLABS_API_KEY on the relay"}
    if not pcm:
        return {"ok": False, "why": "the turn held no audio"}
    try:
        form = aiohttp.FormData()
        # RAW PCM, NO CONTAINER. These bytes are already 16-bit little-endian mono at 16kHz.
        form.add_field("file", pcm, filename="turn.pcm", content_type="application/octet-stream")
        form.add_field("model_id", SCRIBE_MODEL)
        form.add_field("file_format", "pcm_s16le_16")
        sess = scribe_session()
        async with sess.post("https://api.elevenlabs.io/v1/speech-to-text",
                             headers={"xi-api-key": ELEVENLABS_KEY}, data=form) as r:
            body = await r.text()
            if r.status != 200:
                # A refused format must not cost him a turn: one retry, wrapped, only for a 4xx.
                if 400 <= r.status < 500:
                    log("pcm refused (%d), retrying wrapped: %s" % (r.status, body[:120]))
                    return await scribe_turn_wrapped(pcm, t0)
                return {"ok": False, "why": "scribe %d: %s" % (r.status, body[:160]),
                        "model_ms": int((time.time() - t0) * 1000)}
            d = json.loads(body or "{}")
            text = str(d.get("text") or "").strip()
            return {"ok": bool(text), "text": text,
                    "why": None if text else "scribe returned no words",
                    "model_ms": int((time.time() - t0) * 1000),
                    # BUILD 473. THIS LINE SAID len(wav) AND wav NO LONGER EXISTED.
                    # 472 stopped building the WAV but left this reference, so every scribe call raised
                    # NameError AFTER the HTTP request had already returned a good transcript. The turn was
                    # then carried by the ear, which is why Boss saw no silence and no wrong words: the
                    # safety net held while the reader was dead. Found in the trace at 20:43:55, 20:44:09
                    # and 20:44:36, all three reading "NameError: name 'wav' is not defined".
                    "bytes": len(pcm), "secs": round(len(pcm) / (SAMPLE_RATE * 2), 2)}
    except Exception as e:
        return {"ok": False, "why": "%s: %s" % (type(e).__name__, str(e)[:160]),
                "model_ms": int((time.time() - t0) * 1000)}


# -----------------------------------------------------------------------------------------------------------
# BUILD 477. THE FOURTH READER: LIVE. Boss approved it on 4 Dec 2026 23:43 after the measurement showed
# scribe_v2_realtime beating batch scribe_v2 on BOTH accuracy and speed on his own two clips - but only
# with keyterms. Without them realtime scored 0/4 names on both clips ("Neo Bethesda", "Umlalile", "Meer
# Nguto"); with our name list it got Nieu-Bethesda, Nquthu and Bambatha on every run, where batch never
# gets the first two at all. Cost after speech ends: 102-259ms against batch's 451-796ms from the sandbox.
#
# WHY IT IS FASTER IS STRUCTURAL, NOT A TUNING TRICK. Batch is handed the whole turn after he stops and
# must transcribe all of it. This one is handed the audio while he is still speaking, so by the time he
# stops only the commit is left. That is also why it must be streamed live rather than posted at the end:
# posting it at the end would be batch with a different model name.
#
# IT IS OFF UNLESS ASKED. The page sends {t:'reader', reader:'live'} at turn start and the end frame
# carries the reader; a turn that did not ask never opens a socket, so the toggle keeps its promise and
# nothing is spent on a reader he is not using.
LIVE_MODEL = os.environ.get("LIVE_MODEL", "scribe_v2_realtime")

# BUILD 480. THE DOOR'S VOICE IS SPOKEN BY ELEVENLABS, THROUGH HERE.
# Boss, 5 Dec 2026 00:43: "This one T720RsqorTx4ZZWohrNN" - Katie. The door cannot call ElevenLabs itself: it is a
# static page, so a key in it would be public to anyone with the URL and a TTS-only key still lets a stranger spend
# his credits. A Base44 function is no good either, because Johannesburg to Base44 already measures 1220ms and that
# would eat the whole saving. So the relay proxies it: it already runs in africa-south1, it is the same distance
# from him as his browser is, and it already holds the key.
# Boss settled the voice on Chris at 01:05. This default was Katie until then, which made /alive publish a voice
# the door does not use: the page sends its own id, so the record was the only thing wrong. A record that names
# the wrong voice is the built-versus-written-down split in miniature.
TTS_VOICE = os.environ.get("TTS_VOICE", "iP95p4xoKVk53GoZ742B")
TTS_MODEL = os.environ.get("TTS_MODEL", "eleven_flash_v2_5")
# PCM, NOT MP3, BECAUSE THE DOOR ALREADY HAS ONE PLACE A WORD IS HEARD. playPcm(b64, "audio/pcm;rate=24000") is
# that place (BUILD 410) and it takes base64 Int16 PCM, so the same bytes feed the echo guard, the first-word log,
# the rate handling and the accent capture with nothing changed on that side.
TTS_FORMAT = os.environ.get("TTS_FORMAT", "pcm_24000")
TTS_RATE = int(TTS_FORMAT.rsplit("_", 1)[-1]) if TTS_FORMAT.startswith("pcm") else 24000
# BUILD 507. THE VOICE IS SLOWED, AND IT IS SLOWED HERE BECAUSE ONLY HERE CAN IT BE.
# Boss, 5 Dec 2026 12:36: "When the voice starts reading numbers it sound like he is rushing and almost like he have
# couple of drinks in... like slightly drunk person speaking." Measured against ElevenLabs with his own voice: the
# money line takes 12.2s as digits and 15.4s as words, so digits alone are read about 21% fast. Page 507 hands the
# voice words instead of digits; this setting is the other half of his instruction ("Slower with words so both B and
# C"). It is here and not on the page for the same reason the key is: a static page cannot hold a secret, and speed
# is a synthesis setting, not something a caller should be able to push around.
# ElevenLabs' own scale is 0.7-1.2 with 1.0 the default. 0.9 measured 14.07s on the money line against 12.17s at
# 1.0, and the pitch is preserved because it is a time stretch, not a resample. Env-overridable so Boss can move it
# without a code edit: --update-env-vars TTS_SPEED=0.85.
TTS_SPEED = float(os.environ.get("TTS_SPEED", "0.9"))
# 600 was the limit while every line was sent as written. A spoken form is longer than its digits - the money line
# goes from 149 characters to 310 - so the ceiling moves with it, and page 507 keeps its own spoken form under 580
# so nothing is ever refused for length.
TTS_MAX_CHARS = int(os.environ.get("TTS_MAX_CHARS", "1200"))

# The name list is the whole reason realtime is usable. Kept beside the ear's phrase list but deliberately
# NOT the same thing: PHRASES biases Google's decoder toward what he says, while these are the proper nouns
# the reader must spell. Env-overridable so the list can move to the estate's record later without a deploy.
KEYTERMS = [k.strip() for k in (os.environ.get("LIVE_KEYTERMS") or "").split("|") if k.strip()] or [
    # 5 Dec 2026, 17:35: he tested 507 and the one fault he could find was his sister's name - "Annalize"
    # came back as "Annalise". Both are real names and the recogniser prefers the commoner one, so the only
    # cure is to tell it the spelling. A keyterm is exactly that instruction, and it costs nothing per turn.
    "Annalize", "Aletta van Zyl", "Nadia van Zyl", "Marinda van Zyl", "Jacques Oosthuizen", "Pierre Oosthuizen",
    "Nieu-Bethesda", "Nquthu", "uMhlali", "Umhlali", "Bambatha", "Simbithi", "Ballito", "Umhlanga",
    "Bloemfontein", "Kimberley", "Effectra", "Static Atrium",
    # 5 Dec 2026, 18:54: he asked why his words printed "Dallstrom" while the voice said "Dullstroom". The relay
    # carried that turn and wrote "Dallstrom" twice; the model, knowing the town, wrote it right in its answer.
    # Same cure as Annalize: the recogniser cannot know a place it was never told.
    "Dullstroom",
]


# -----------------------------------------------------------------------------------------------------------
# BUILD 520. THE KEYTERM LIBRARY, AND THE MODEL THAT CAN HOLD IT.
# Boss picked this first on 5 Dec 2026 ("Try Scribe v3 Live") after the design was verified. ElevenLabs' own docs
# settle what the verification could not: the realtime keyterm cap is 100 terms / 1,000 characters on BOTH Scribe
# v3 Live and v2 Realtime, but v3 Live alone accepts a KEYTERM LIBRARY of up to 10,000 terms (50 characters each,
# 2 MB total), sent as keyterm_library in the FIRST input_audio_chunk of a session. So the fifty-times cap gap
# that forced a two-tier split is not a permanent property of the reader; it is a property of the model we were on.
#
# THE LIBRARY IS GENERATED, NEVER TYPED - which was Boss's whole objection to keyterms ("will take a lifetime and
# we will still get it wrong"). relay/keyterm_library.json is built from the GeoNames ZA dump's primary/ascii names,
# with three filters that all earned their place:
#   1. THE COLLISION FILTER. No name under five letters, no name that is a common English word, and no name whose
#      sound skeleton collides with one. That is exactly the damage "what's"->"Whites" and "can--"->"Cane" taught.
#   2. ONE SPELLING PER SOUND. GeoNames holds variants as separate real entries - Umhali and Umhlali share a
#      skeleton, and a library carrying both asks the reader to choose. 3,288 names collapsed this way.
#   3. THE ESTATE'S OWN SPELLING WINS ITS SOUND outright, because his spelling is the authority and not the dump's.
# Big cities are deliberately absent: the recogniser already knows Johannesburg, so biasing it only invites capture.
#
# A BAD LIBRARY KILLS A SESSION, so it is validated here before it is ever sent. ElevenLabs closes the connection
# with input_error if the library breaks a limit, and that would cost a whole turn rather than a whole deploy.
_LIBRARY_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "keyterm_library.json")


def _load_library():
    if (os.environ.get("LIVE_LIBRARY") or "1").strip() == "0":
        return []
    try:
        with open(_LIBRARY_PATH, encoding="utf-8") as f:
            raw = json.load(f)
        terms = [str(t).strip() for t in (raw.get("terms") or [])]
        terms = [t for t in terms if t and len(t) <= 50]
        if len(terms) > 10000:
            terms = terms[:10000]
        if sum(len(t) for t in terms) > 2_000_000:
            log("keyterm library refused: over the 2MB the server allows")
            return []
        return terms
    except FileNotFoundError:
        log("keyterm library absent, so v3 Live runs on keyterms alone")
        return []
    except Exception as e:
        log("keyterm library not loaded:", type(e).__name__, str(e)[:120])
        return []


KEYTERM_LIBRARY = _load_library()
# v3 Live is the only model that takes a library. Set LIVE_MODEL=scribe_v3_live to try it; the fallback below keeps
# a model that is not on the account from costing him a turn.
LIVE_FALLBACK_MODEL = os.environ.get("LIVE_FALLBACK_MODEL", "scribe_v2_realtime")
LIBRARY_MODELS = {"scribe_v3_live"}


def _lib_key(w):
    """The same sound skeleton the index uses, here only so a test can prove no two library terms collide."""
    import re as _re
    x = _re.sub(r"[^a-z]", "", str(w or "").lower())
    if not x:
        return ""
    x = (x.replace("ph", "f").replace("ck", "k").replace("q", "k").replace("x", "ks")
          .replace("z", "s").replace("v", "f").replace("d", "t").replace("b", "p")
          .replace("g", "k").replace("y", "i").replace("h", ""))
    x = _re.sub(r"[aeiou]", "", x)
    return _re.sub(r"(.)\1+", r"\1", x)


def library_for(model, frames):
    """The library rides the session's FIRST chunk and no other.

    ElevenLabs accepts keyterm_library in the first input_audio_chunk and returns input_error and closes the
    connection if it arrives in a later one, so this is a function rather than an `if` inside the frame loop:
    a rule that costs a session when it is wrong should be provable without a socket."""
    if frames == 0 and model in LIBRARY_MODELS and KEYTERM_LIBRARY:
        return KEYTERM_LIBRARY
    return None


def live_url(model=None):
    """The realtime session's address, built once here so it can be asserted without a network call."""
    q = [("model_id", model or LIVE_MODEL), ("audio_format", "pcm_16000"), ("commit_strategy", "manual")]
    for k in KEYTERMS:
        q.append(("keyterms", k))
    return "wss://api.elevenlabs.io/v1/speech-to-text/realtime?" + urllib.parse.urlencode(q)


async def live_open(session, model=None):
    """One realtime session per turn. Opened on the first frame of a live turn, never before there is audio.

    BUILD 520: it now returns the model it actually got. Trying v3 Live must not be able to cost him a turn, so a
    refused model falls back to the one already proved, and the trace says which was used rather than leaving the
    difference invisible."""
    # A PLAIN NUMBER, DELIBERATELY. requirements.txt pins aiohttp==3.10.9 and aiohttp.ClientWSTimeout only
    # exists from 3.11, so the first live turn on the deployed image died on AttributeError while the same
    # code passed here on 3.14.4 - the exact class of fault as build 472's len(wav), and it cost a deploy.
    # The numeric form is accepted by every version, so the relay cannot drift from its own pin.
    want = model or LIVE_MODEL
    try:
        ws = await session.ws_connect(
            live_url(want),
            headers={"xi-api-key": ELEVENLABS_KEY},
            timeout=20,
        )
    except Exception as e:
        if want == LIVE_FALLBACK_MODEL:
            raise
        log("live model %s refused (%s: %s), falling back to %s"
            % (want, type(e).__name__, str(e)[:120], LIVE_FALLBACK_MODEL))
        want = LIVE_FALLBACK_MODEL
        ws = await session.ws_connect(
            live_url(want),
            headers={"xi-api-key": ELEVENLABS_KEY},
            timeout=20,
        )
    # the session announces itself before it will take audio; reading it here keeps the first frame from
    # being swallowed as the handshake reply
    first = await asyncio.wait_for(ws.receive(), timeout=10)
    if first.type == WSMsgType.TEXT:
        try:
            d = json.loads(first.data)
            if d.get("message_type") != "session_started":
                log("live opened with something other than session_started:", str(first.data)[:160])
            else:
                seen = (d.get("config") or {}).get("keyterms")
                log("live session started, keyterms=%s" % (len(seen) if isinstance(seen, list) else "?"))
        except Exception:
            pass
    return ws, want


async def live_finish(ws, t0):
    """Commit the turn and return the committed transcript.

    `model_ms` is measured from the commit, not from the turn's start, because that is the part he actually
    waits for: everything before it was transcribed while he was still talking."""
    if ws is None:
        return {"ok": False, "why": "no live socket for this turn"}
    try:
        await ws.send_str(json.dumps({
            "message_type": "input_audio_chunk", "audio_base_64": "",
            "sample_rate": SAMPLE_RATE, "commit": True,
        }))
    except Exception as e:
        return {"ok": False, "why": "commit failed: %s" % str(e)[:120]}
    last = ""
    while True:
        try:
            msg = await asyncio.wait_for(ws.receive(), timeout=10)
        except asyncio.TimeoutError:
            return {"ok": bool(last.strip()), "text": last, "model_ms": round((time.time() - t0) * 1000),
                    "why": "no commit arrived before the timeout"}
        if msg.type != WSMsgType.TEXT:
            if msg.type in (WSMsgType.CLOSE, WSMsgType.CLOSED, WSMsgType.ERROR):
                return {"ok": bool(last.strip()), "text": last, "model_ms": round((time.time() - t0) * 1000),
                        "why": "the live socket closed before the commit"}
            continue
        try:
            d = json.loads(msg.data)
        except Exception:
            continue
        mt = d.get("message_type") or ""
        if mt == "partial_transcript":
            last = d.get("text") or last
        elif mt == "committed_transcript":
            return {"ok": True, "text": d.get("text") or last,
                    "model_ms": round((time.time() - t0) * 1000), "model": LIVE_MODEL}
        elif mt.endswith("error") or mt == "error":
            return {"ok": False, "why": str(d)[:200], "model_ms": round((time.time() - t0) * 1000)}


async def stt(request):
    origin = request.headers.get("Origin", "")
    if ALLOWED_ORIGIN and origin and origin != ALLOWED_ORIGIN:
        return web.Response(status=403, text="origin not allowed")
    if RELAY_TOKEN and request.query.get("t") != RELAY_TOKEN:
        return web.Response(status=403, text="token refused")
    if not PROJECT:
        return web.Response(status=500, text="no project set on the service")

    ws = web.WebSocketResponse(heartbeat=20.0, max_msg_size=4 * 1024 * 1024)
    await ws.prepare(request)
    dbg = request.query.get("dbg") == "1"
    enrol = request.query.get("enrol") == "1"
    loop = asyncio.get_running_loop()

    async def say(obj):
        try:
            await ws.send_str(json.dumps(obj))
        except Exception:
            pass

    try:
        cfg = streaming_config()
    except Exception as e:
        log("config failed", type(e).__name__, str(e)[:200])
        await say({"t": "error", "why": "config: %s: %s" % (type(e).__name__, str(e)[:180])})
        await ws.close()
        return ws

    log("open recognizer=%s" % recognizer_path())
    await say({"t": "dbg", "step": "open", "recognizer": recognizer_path(),
                   "scribe": bool(ELEVENLABS_KEY), "scribe_model": SCRIBE_MODEL})

    # ONE SOCKET, MANY TURNS. The door keeps this connection for the whole sitting and marks the end of each
#       utterance with {"t":"end"}; the relay finishes that turn's gRPC stream, says {"t":"end"} back, and waits for
#       the next one on the same socket.
    # BUILD 477. ONE LIVE SOCKET PER SITTING, NOT PER TURN. Build 471 already paid for this lesson on the batch
    # path: a fresh connection per turn spends a handshake (200-400ms from here) to save a few hundred ms, which
    # is a net loss. The session is opened on the first frame of the first live turn and reused, because manual
    # commit lets one session carry many utterances.
    live_ws = None
    live_model = LIVE_MODEL
    live_session = None          # one aiohttp session per sitting, so no connector is leaked on every reopen
    live_frames = 0

    while not ws.closed:
        audio = queue.Queue(maxsize=400)
        out = asyncio.Queue()
        worker = None
        closed = False
        heard = bytearray()          # this turn's sound, for the voiceprint and the scribe; dropped at turn end
        want_scribe = False          # set only by an end frame that asks; a timeout or a closed socket leaves it False
        want_live = False            # BUILD 477: set only by the page's reader frame, sent at turn start
        counts = StreamCount()       # what this relay actually received this turn, sent back even when it is nothing
        cfg = streaming_config()     # rebuilt per turn so a refused flag falls back on the next one
        # read his frames until he finishes this turn. NO STREAM UNTIL THERE IS AUDIO: Google aborts a stream that
        # sits with nothing on it ("409 Stream timed out after receiving no more client requests"), and that abort
        # used to reach the page as if the ear had refused something he said.
        while True:
            try:
                msg = await asyncio.wait_for(ws.receive(), timeout=SOCKET_IDLE_SECONDS)
            except asyncio.TimeoutError:
                closed = True
                break
            if msg.type == WSMsgType.BINARY:
                # The turn is kept when it might be handed to the scribe as well as measured, because the
                # relay cannot know at frame time whether this turn will be scribed - the flag arrives with
                # the end frame, after the audio. MAX_TURN_AUDIO still bounds it.
                if (VP_ON or ELEVENLABS_KEY) and len(heard) < MAX_TURN_AUDIO:
                    heard.extend(msg.data)
                if enrol:
                    continue          # an enrolment is measured here and never sent to Google
                if worker is None:
                    worker = threading.Thread(target=google_worker, args=(audio, out, loop, cfg), daemon=True)
                    worker.start()
                counts.take(len(msg.data))
                try:
                    audio.put_nowait(msg.data)
                except queue.Full:
                    counts.drop()
                if want_live:
                    # THE WHOLE POINT: the audio leaves for the reader while he is still talking, so at turn
                    # end only the commit remains. A failure here turns the turn back into an ordinary one
                    # rather than losing it - he has already spoken and the ear still has his words.
                    try:
                        # the declaration already opened this turn's session; if it is gone, say so rather
                        # than silently streaming into nothing
                        if live_ws is None or live_ws.closed:
                            raise RuntimeError("live session is not open for this turn")
                        chunk = {
                            "message_type": "input_audio_chunk",
                            "audio_base_64": base64.b64encode(msg.data).decode(),
                            "sample_rate": SAMPLE_RATE,
                            "commit": False,
                        }
                        # BUILD 520. THE LIBRARY GOES ON THE FIRST CHUNK AND ONLY THERE. ElevenLabs accepts
                        # keyterm_library in the session's first input_audio_chunk and rejects it in any later
                        # one, closing the connection - so this is keyed on the frame count, not on a flag that
                        # could drift out of step with the socket.
                        _lib = library_for(live_model, live_frames)
                        if _lib:
                            chunk["keyterm_library"] = _lib
                            log("keyterm library sent: %d terms" % len(_lib))
                        await live_ws.send_str(json.dumps(chunk))
                        live_frames += 1
                    except Exception as e:
                        log("live frame failed:", type(e).__name__, str(e)[:160])
                        # SAID OUT LOUD, ONCE. A live turn that quietly becomes an ear turn is how 477
                        # reached a deployed image and did nothing for a whole deploy: /alive proved the
                        # revision, the turn proved nothing, and the cause was invisible from outside.
                        await say({"t": "dbg", "step": "live.fail",
                                   "why": "%s: %s" % (type(e).__name__, str(e)[:160])})
                        want_live = False
                        try:
                            if live_ws is not None:
                                await live_ws.close()
                        except Exception:
                            pass
                        live_ws = None
            elif msg.type == WSMsgType.TEXT:
                try:
                    frame = json.loads(msg.data or "{}")
                except Exception:
                    continue
                if frame.get("t") == "reader":
                    # Declared at turn START, because a turn can only be streamed live if we know before the
                    # audio whether to stream it. A turn that never declared is never opened.
                    want_live = str(frame.get("reader") or "") == "live" and bool(ELEVENLABS_KEY)
                    if want_live:
                        # ONE SESSION PER TURN, OPENED HERE. I argued for one per sitting and Boss's own run
                        # proved me wrong on 5 Dec 2026: after a commit ElevenLabs ends the session, and the
                        # dead transport still reported closed=False, so the next turn sent into it and lost
                        # the reader. The handshake costs ~200-400ms and happens while he is still talking,
                        # so it is hidden - which is exactly why the 471 lesson does not apply here.
                        try:
                            if live_session is None or live_session.closed:
                                live_session = aiohttp.ClientSession()
                            live_ws, live_model = await live_open(live_session)
                            live_frames = 0
                            log("live turn declared, fresh session on %s" % live_model)
                        except Exception as e:
                            log("live open failed:", type(e).__name__, str(e)[:160])
                            await say({"t": "dbg", "step": "live.fail",
                                       "why": "open: %s: %s" % (type(e).__name__, str(e)[:140])})
                            want_live = False
                    continue
                if frame.get("t") == "end":
                    want_scribe = bool(frame.get("scribe"))
                    break
            else:
                closed = True
                break
        if enrol:
            # ENROLMENT. He has read the line and stopped; the sound of it becomes the record of his voice.
            sig = None
            try:
                whole = vp.signature(bytes(heard))
                half = len(heard) // 2
                parts = [whole]
                if half > 0:
                    parts.append(vp.signature(bytes(heard[:half])))
                    parts.append(vp.signature(bytes(heard[half:])))
                parts = [p for p in parts if p]
                if parts:
                    sig = {"v": vp.centroid_of(parts), "secs": whole["secs"] if whole else 0.0}
            except Exception as e:
                log("enrol measure failed:", type(e).__name__, str(e)[:200])
            if sig and sig.get("v"):
                await say({"t": "voiceprint", "ok": True, "v": sig["v"], "secs": sig["secs"],
                           "vp_dim": len(sig["v"])})
                log("enrolled a voiceprint: %ss" % sig["secs"])
            else:
                await say({"t": "voiceprint", "ok": False,
                           "why": "that was too short or too quiet to measure"})
                log("enrolment refused: nothing measurable")
            heard = bytearray()
            await say({"t": "end"})
            if closed:
                break
            continue
        if worker is None:
            # he marked the end of a turn in which nothing was said: nothing to ask Google, nothing to say back.
            # The count still travels, because "no frames arrived" and "frames arrived and nothing was heard" are
            # two different faults and the door must be able to tell them apart.
            await say(counts.frame())
            await say({"t": "end"})
            if closed:
                break
            continue
        try:
            audio.put_nowait(None)
        except queue.Full:
            pass
        # THE VOICE IS MEASURED ONCE, HERE, BEFORE GOOGLE'S WORDS GO BACK. It costs a few milliseconds and it is
        # attached to every final of this turn, so the door can decide whether this was him or the room.
        vp_score = None
        if VP_ON and heard:
            try:
                sig = vp.signature(bytes(heard))
                if sig:
                    vp_score = {"secs": sig["secs"], "voiced": sig["voiced"]}
                    vp_score["v"] = sig["v"]
            except Exception as e:
                log("measure failed:", type(e).__name__, str(e)[:160])
        # START THE SCRIBE BEFORE GOOGLE'S FINALS GO BACK, so the ElevenLabs call overlaps the flush
        # instead of queueing behind it. This is the whole latency argument: the model costs 350ms, and it
        # should be spent while something else is happening.
        scribe_audio = bytes(heard) if want_scribe else b""
        scribe_task = asyncio.create_task(scribe_turn(scribe_audio)) if scribe_audio else None
        # BUILD 477. The commit goes out the moment he stops, in parallel with the ear's remaining results,
        # because the ear's tail is not something he should be made to wait behind twice.
        live_task = asyncio.create_task(live_finish(live_ws, time.time())) if want_live else None
        heard = bytearray()
        # forward what Google made of it, then close the turn
        turn_deadline = time.time() + 12
        while True:
            try:
                kind, payload = await asyncio.wait_for(out.get(), timeout=6)
            except asyncio.TimeoutError:
                break
            if kind == "done":
                break
            if kind == "err":
                # A stream Google aborts because nothing was said on it is not a refusal of anything he said.
                quiet = "no more client requests" in payload or "Stream timed out" in payload
                if quiet:
                    log("stream idle abort, ignored:", payload[:120])
                    break
                # A FLAG GOOGLE REFUSES MUST NOT TAKE THE EAR DOWN. Say so once, put the relay back on the
                # known-good config, and let the next turn run on it.
                global FEATURES_OFF
                if not FEATURES_OFF and looks_like_config_refusal(payload):
                    FEATURES_OFF = True
                    log("config refused, falling back to the base config:", payload[:200])
                    await say({"t": "dbg", "step": "config.fallback", "why": payload[:160]})
                await say({"t": "error", "why": payload})
                closed = True
                break
            resp = payload
            if dbg:
                await say({"t": "dbg", "step": "resp", "results": len(resp.results)})
            # Google's own voice activity, so the door can tell "he spoke and nothing was recognised" from
            # "nothing arrived at all". This is the silence that could not be proved on 3 Dec.
            v = vad_frame(resp)
            if v:
                await say(v)
            for r in resp.results:
                if not r.alternatives:
                    continue
                await say(result_frame(r, vp_score))
            if time.time() > turn_deadline:
                break
        await say(counts.frame())
        await say({"t": "end"})
        # THE TURN IS CLOSED BEFORE THE SCRIBE ANSWERS, so the ear's clock never waits on the scribe. The
        # page settles the turn on {"t":"end"} exactly as before and takes the words when this lands.
        if live_task is not None:
            got = await live_task
            await say({"t": "scribe", "reader": "live", "frames": live_frames,
                       "bytes": len(scribe_audio), "model": LIVE_MODEL, **got})
            # ALWAYS CLOSED, NEVER REUSED. ElevenLabs ends the session at the commit, so the socket that
            # just answered is finished whether or not it said so; the next turn opens its own. Leaving it
            # open is what lost Boss's second turn on 5 Dec: the transport was closing while closed read
            # False, so the next turn's audio went into a dead socket and the reader silently stood down.
            try:
                if live_ws is not None:
                    await live_ws.close()
            except Exception:
                pass
            live_ws = None
        if scribe_task is not None:
            got = await scribe_task
            await say({"t": "scribe", "reader": "scribe", "model": SCRIBE_MODEL, **got})
        if closed:
            break
    if live_ws is not None:
        try:
            await live_ws.close()
        except Exception:
            pass
    if live_session is not None:
        try:
            await live_session.close()
        except Exception:
            pass
    try:
        await ws.close()
    except Exception:
        pass
    return ws


def main():
    if not PROJECT:
        log("WARNING: GOOGLE_CLOUD_PROJECT is not set; every stream will refuse")
    app = web.Application(middlewares=[cors])
    app.router.add_get("/alive", alive)
    app.router.add_get("/stt", stt)
    app.router.add_post("/tts", tts)
    web.run_app(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8080")), print=None)


if __name__ == "__main__":
    main()
