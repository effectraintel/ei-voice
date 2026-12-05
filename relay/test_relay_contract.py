"""The relay's contract with the door, written before the change.

Boss, 3 Dec 2026, 16:25, five instructions in his own words:
  1) transcript_normalization.entries - "so it would manufacture the fault it repairs. - Agreed."
     So the replacement list is NOT added, and this test holds it out.
  2) enable_word_confidence - "Definitive yes, for now we need to log it and have it available in our traces
     so that we can troubleshoot and train against it."
  3) stability - "Also log it in our traces" (it already arrives on every result and the relay throws it away).
  4) enable_voice_activity_events - "Yes enable", and voice_activity_timeout "needs to at last have a value for now".
  5) the relay's own count of what it received on each stream, "BUT we need to have the rest as well."

WHAT THIS TEST IS FOR: the flags are only worth anything if the frames carrying them reach the door, and a
rejected flag must never be able to take the ear down. So it checks the config, the frames, and the fallback.

Run: python3 test_relay_contract.py
"""
import sys
from datetime import timedelta

import app as relay
from google.cloud.speech_v2.types import cloud_speech

FAILS = []
CHECKS = [0]


def ok(name, cond, detail=""):
    CHECKS[0] += 1
    if not cond:
        FAILS.append("%s%s" % (name, (" - " + detail) if detail else ""))


# ---------- 1. the config we already had must not change ----------
base = relay.streaming_config(extended=False)
ok("base: interim results still on", base.streaming_features.interim_results is True)
ok("base: automatic punctuation still on", base.config.features.enable_automatic_punctuation is True)
ok("base: model unchanged", base.config.model == relay.MODEL, base.config.model)
ok("base: language fixed", list(base.config.language_codes) == [relay.LANGUAGE])
ok("base: no word confidence", base.config.features.enable_word_confidence is False)
ok("base: no voice activity events", base.streaming_features.enable_voice_activity_events is False)

# ---------- 2. the extended config, which is what the door will use ----------
ext = relay.streaming_config(extended=True)
ok("ext: word confidence ON (his 'definitive yes')", ext.config.features.enable_word_confidence is True)
ok("ext: voice activity events ON (his 'yes enable')",
   ext.streaming_features.enable_voice_activity_events is True)
ok("ext: automatic punctuation still on", ext.config.features.enable_automatic_punctuation is True)
ok("ext: interim results still on", ext.streaming_features.interim_results is True)
ok("ext: model unchanged", ext.config.model == relay.MODEL)
ok("ext: language fixed", list(ext.config.language_codes) == [relay.LANGUAGE])

# the timeout must exist, be sane, and be longer than the door's own 1.8s end so it can never cut a normal turn
# the message carries two timeouts: end (after he stops) and start (if he never begins)
has_tmo = ext.streaming_features.HasField("voice_activity_timeout") if hasattr(
    ext.streaming_features, "HasField") else True
ok("ext: the voice activity timeout is set at all", has_tmo)
end_tmo = ext.streaming_features.voice_activity_timeout.speech_end_timeout
start_tmo = ext.streaming_features.voice_activity_timeout.speech_start_timeout
ok("ext: speech_end_timeout has a value", end_tmo.total_seconds() > 0, "it is %r" % (end_tmo,))
ok("ext: speech_end_timeout cannot cut the door's own 1.8s end", end_tmo.total_seconds() > 1.8,
   "%.1fs" % end_tmo.total_seconds())
ok("ext: speech_end_timeout is not absurd", end_tmo.total_seconds() <= 30, "%.1fs" % end_tmo.total_seconds())
ok("ext: speech_start_timeout has a value", start_tmo.total_seconds() > 0, "it is %r" % (start_tmo,))
ok("ext: speech_start_timeout is not absurd", start_tmo.total_seconds() <= 60, "%.1fs" % start_tmo.total_seconds())

# ---------- 3. the replacement list is held out, deliberately ----------
for label, cfg in (("base", base), ("ext", ext)):
    has = cfg.config.HasField("transcript_normalization") if hasattr(cfg.config, "HasField") else False
    ok("%s: no replacement entries (he agreed they manufacture the fault)" % label, not has)

# ---------- 4. what one result hands the door ----------
def result(text, final, stability=None, words=None, conf=0.9):
    alt = cloud_speech.SpeechRecognitionAlternative(transcript=text, confidence=conf)
    if words:
        for w, c in words:
            alt.words.append(cloud_speech.WordInfo(word=w, confidence=c))
    r = cloud_speech.StreamingRecognitionResult(
        alternatives=[alt], is_final=final, language_code="en-US")
    if stability is not None:
        r.stability = stability
    return r

fin = relay.result_frame(result("send people to the moon", True, 0.97,
                                [("send", 0.94), ("people", 0.91), ("moon", 0.88)]))
ok("frame: a final still carries text", fin.get("text") == "send people to the moon")
ok("frame: a final still carries conf", isinstance(fin.get("conf"), float))
ok("frame: a final carries stability", fin.get("stab") == 0.97, repr(fin.get("stab")))
ok("frame: a final carries the word scores", isinstance(fin.get("words"), list) and len(fin["words"]) == 3,
   repr(fin.get("words")))
if isinstance(fin.get("words"), list) and fin["words"]:
    ok("frame: a word score is word + confidence", fin["words"][0].get("w") == "send"
       and abs(float(fin["words"][0].get("c")) - 0.94) < 1e-6, repr(fin["words"][0]))

part = relay.result_frame(result("send people to the", False, 0.42))
ok("frame: a partial carries stability", part.get("stab") == 0.42, repr(part.get("stab")))
ok("frame: a partial carries no word scores", part.get("words") is None)

# a result with no words and no stability must not invent either
bare = relay.result_frame(result("hello", True, None, None))
ok("frame: nothing invented when Google sends nothing",
   bare.get("words") is None and bare.get("stab") is None, repr(bare))

# ---------- 5. the voice activity events ----------
begin = relay.vad_frame(cloud_speech.StreamingRecognizeResponse(
    speech_event_type=cloud_speech.StreamingRecognizeResponse.SpeechEventType.SPEECH_ACTIVITY_BEGIN,
    speech_event_offset=timedelta(milliseconds=120)))
ok("vad: begin is named", begin and begin.get("event") == "begin", repr(begin))
end = relay.vad_frame(cloud_speech.StreamingRecognizeResponse(
    speech_event_type=cloud_speech.StreamingRecognizeResponse.SpeechEventType.SPEECH_ACTIVITY_END,
    speech_event_offset=timedelta(milliseconds=3400)))
ok("vad: end is named", end and end.get("event") == "end", repr(end))
ok("vad: the offset travels", end and end.get("off") == 3400, repr(end))
none = relay.vad_frame(cloud_speech.StreamingRecognizeResponse())
ok("vad: a response with no event says nothing", none is None, repr(none))

# ---------- 6. the relay's own count of what it received ----------
c = relay.StreamCount()
ok("count: starts at nothing", c.frames == 0 and c.bytes == 0)
c.take(3200)
c.take(3200)
c.take(1600)
ok("count: frames counted", c.frames == 3, str(c.frames))
ok("count: bytes counted", c.bytes == 8000, str(c.bytes))
ok("count: seconds are measured from the bytes", abs(c.seconds() - 0.25) < 1e-6, str(c.seconds()))
sf = c.frame()
ok("count: the frame carries frames", sf.get("frames") == 3, repr(sf))
ok("count: the frame carries bytes", sf.get("bytes") == 8000, repr(sf))
ok("count: the frame carries the seconds", abs(float(sf.get("secs", 0)) - 0.25) < 1e-6, repr(sf))
ok("count: the frame carries first and last", "first" in sf and "last" in sf, repr(sf))
empty = relay.StreamCount().frame()
ok("count: an empty stream still reports, with zeros", empty.get("frames") == 0 and empty.get("bytes") == 0,
   repr(empty))


def multi_result(texts, final=True, words=None, conf=0.9):
    """A result carrying several hypotheses, the way Google sends them when max_alternatives is asked for."""
    alts = []
    for i, t in enumerate(texts):
        a = cloud_speech.SpeechRecognitionAlternative(transcript=t, confidence=conf)
        if words and i == 0:
            for w, c in words:
                a.words.append(cloud_speech.WordInfo(word=w, confidence=c))
        alts.append(a)
    return cloud_speech.StreamingRecognitionResult(
        alternatives=alts, is_final=final, language_code="en-US")


# ---------- 7. a refused flag must not take the ear down ----------
ok("fallback: a config refusal is recognised",
   relay.looks_like_config_refusal("INVALID_ARGUMENT: enable_word_confidence not supported for model")
   is True)
ok("fallback: an ordinary failure is not a config refusal",
   relay.looks_like_config_refusal("Stream timed out after receiving no more client requests") is False)
ok("fallback: the relay starts extended", relay.FEATURES_OFF is False)


# ---------- 8. STEP ONE: the alternatives, asked for and carried (Boss's route, 3 Dec 2026 20:37) ----------
# "One: ask for the alternatives. max_alternatives = 5, log the strings. One line on the relay, one trace
# facility, no audio kept, no new model. It settles something we cannot currently know: whether all five
# hypotheses share 'a letter' because the prior is that strong, or whether 'Aletta van Zyl' sits at rank three."
ext = relay.streaming_config(extended=True)
ok("alts: the extended config asks for five hypotheses",
   ext.config.features.max_alternatives == relay.ALTS, str(ext.config.features.max_alternatives))
ok("alts: five is the number asked for", relay.ALTS == 5, str(relay.ALTS))
ok("alts: the base config still asks for one, so nothing changes when the door falls back",
   base.config.features.max_alternatives in (0, 1), str(base.config.features.max_alternatives))

five = relay.result_frame(multi_result(
    ["a letter from sale", "a letter van sale", "Aletta van Zyl", "a letter from sell", "aletta van zyl"],
    True, [("a", 0.95), ("letter", 0.89), ("from", 0.75), ("sale", 0.37)]))
ok("alts: a final carries every hypothesis Google sent",
   isinstance(five.get("alts"), list) and len(five["alts"]) == 5, repr(five.get("alts")))
ok("alts: they are strings, not objects", all(isinstance(x, str) for x in (five.get("alts") or [])),
   repr(five.get("alts")))
ok("alts: the order is Google's order, rank one first",
   (five.get("alts") or [None])[0] == "a letter from sale", repr(five.get("alts")))
ok("alts: rank one is the same string as the text the door already reads",
   (five.get("alts") or [None])[0] == five.get("text"), repr(five.get("text")))
ok("alts: the name appears where the door can find it, at rank three",
   "Aletta van Zyl" in (five.get("alts") or []), repr(five.get("alts")))
ok("alts: NO per-word scores ride inside the alternatives, because Google puts them on the top result only",
   not any(isinstance(x, (dict, list)) for x in (five.get("alts") or [])), repr(five.get("alts")))
ok("alts: the top result still carries its own word scores",
   isinstance(five.get("words"), list) and len(five["words"]) == 4, repr(five.get("words")))

one = relay.result_frame(multi_result(["only one reading"], True))
ok("alts: a single hypothesis still carries the field, so the door never has to test for it",
   one.get("alts") == ["only one reading"], repr(one.get("alts")))

none = relay.result_frame(cloud_speech.StreamingRecognitionResult(
    alternatives=[], is_final=True, language_code="en-US"))
ok("alts: no alternatives does not crash the relay", none.get("alts") == [], repr(none.get("alts")))
ok("alts: and nothing is invented when Google sends nothing", none.get("text") == "", repr(none.get("text")))

part = relay.result_frame(multi_result(["a letter from", "a letter for"], False))
ok("alts: a partial carries no alternatives, because they populate on finals",
   part.get("alts") is None, repr(part.get("alts")))

# BUILD 454. THE LOCALE QUESTION BOSS SAID "LET'S TRY IT" TO, 3 Dec 2026 21:41.
# Google's table has no en-ZA row for any model in any location, so the only locale-shaped question left
# is whether latest_long accepts MORE THAN ONE language code at once. These hold the shape of that test:
# one code must behave exactly as it always did, and two codes must reach the request as two.
ok("lang: a single pin is still a one-item list", relay.LANGUAGES == ["en-US"], repr(relay.LANGUAGES))
ok("lang: LANGUAGE stays the first code, so nothing downstream moved", relay.LANGUAGE == "en-US")
ok("lang: the request carries exactly the list", list(base.config.language_codes) == relay.LANGUAGES)

import importlib, os as _os
_prev = _os.environ.get("STT_LANGUAGE")
try:
    _os.environ["STT_LANGUAGE"] = "en-US,en-GB"
    two = importlib.reload(relay)
    ok("lang: two codes split on the comma", two.LANGUAGES == ["en-US", "en-GB"], repr(two.LANGUAGES))
    ok("lang: and both reach the request", list(two.streaming_config().config.language_codes) == ["en-US", "en-GB"],
       repr(list(two.streaming_config().config.language_codes)))
    _os.environ["STT_LANGUAGE"] = "en-US;en-GB"
    semi = importlib.reload(relay)
    ok("lang: a semicolon works too, so gcloud cannot eat the list", semi.LANGUAGES == ["en-US", "en-GB"],
       repr(semi.LANGUAGES))
    _os.environ["STT_LANGUAGE"] = " en-US , , af-ZA "
    three = importlib.reload(relay)
    ok("lang: spaces and empty items are dropped, not sent as blanks",
       three.LANGUAGES == ["en-US", "af-ZA"], repr(three.LANGUAGES))
finally:
    if _prev is None:
        _os.environ.pop("STT_LANGUAGE", None)
    else:
        _os.environ["STT_LANGUAGE"] = _prev
    importlib.reload(relay)

# ---------------------------------------------------------------------------------------------------
# BUILD 476. THE LEG PROBE. Boss agreed to measure the relay-to-here leg before moving the scribe call,
# so the instrument itself has to be held to something: it must send a TURN-SIZED body (a small probe
# would flatter the leg), it must ask for a ping rather than a transcription (so it can never cost a
# model call), and the function must answer it BEFORE it requires audio (so a ping can never reach a
# provider even if one is named by accident).
import inspect
import re

ok("a leg probe exists", hasattr(relay, "leg_probe"))
ok("the function url is configured", "eiVoiceHear" in relay.VOICE_FN_URL, relay.VOICE_FN_URL)
ok("the probe sends a turn-sized body", relay.TURN_BYTES >= 300 * 1024, str(relay.TURN_BYTES))

_src = inspect.getsource(relay.leg_probe)
ok("the probe asks for a ping", '"provider": "ping"' in _src)
ok("the probe pads to turn size", '"pad": "A" * TURN_BYTES' in _src)
ok("the probe reports the leg", '"leg_ms"' in _src)
ok("the probe reports the function's own time", '"fn_ms"' in _src)

_alive = inspect.getsource(relay.alive)
ok("alive answers leg=1", 'get("leg") == "1"' in _alive)
ok("the leg probe runs twice, cold then warm", _alive.count("await leg_probe()") == 2)
ok("the leg branch comes before the elevenlabs probe",
   _alive.index('get("leg")') < _alive.index('get("probe")'))

# the function side: the ping must sit before the audio requirement, or a ping could reach a model
_fn = open("/app/conversations/6a9992aa180e3a24469c27de/functions/eiVoiceHear.ts", encoding="utf-8").read()
ok("the function answers a ping", "=== 'ping'" in _fn)
if "=== 'ping'" in _fn and "const b64 = String(body.audio_base64" in _fn:
    ok("the ping returns before audio is required",
       _fn.index("=== 'ping'") < _fn.index("const b64 = String(body.audio_base64"))

# ---------------------------------------------------------------------------------------------------
# BUILD 477. THE FOURTH READER. The toggle promises that a reader he did not pick costs nothing, so the
# contract is: the session is addressed correctly, the name list travels with it (without keyterms realtime
# scored 0/4 on his own clips), the commit is what is measured, and a dead socket refuses instead of hanging.
import asyncio
import inspect as _inspect
import json
import time as _time
import aiohttp
from aiohttp import WSMsgType

ok("a live reader exists", hasattr(relay, "live_finish") and hasattr(relay, "live_open"))
ok("the name list is not empty", len(relay.KEYTERMS) >= 5, str(len(relay.KEYTERMS)))
ok("the name list carries his people", any("van Zyl" in k for k in relay.KEYTERMS))

_u = relay.live_url()
ok("the session names the realtime model", ("model_id=" + relay.LIVE_MODEL) in _u, _u[:120])
ok("the session commits manually", "commit_strategy=manual" in _u)
ok("the session declares 16 kHz pcm", "audio_format=pcm_16000" in _u)
ok("every keyterm travels", _u.count("keyterms=") == len(relay.KEYTERMS),
   "%d in url vs %d in list" % (_u.count("keyterms="), len(relay.KEYTERMS)))
ok("the names are not silently dropped as phrases",
   "Nieu-Bethesda" in _u.replace("+", " ") or "Nieu-Bethesda" in _u, _u[-160:])


class _Msg:
    def __init__(self, kind, data):
        self.type, self.data = kind, data


class _StubLive:
    def __init__(self, messages):
        self.messages = [_Msg(k, d) for k, d in messages]
        self.sent, self.closed = [], False

    async def send_str(self, s):
        self.sent.append(s)

    async def receive(self):
        return self.messages.pop(0)


def _run_live(messages):
    ws = _StubLive(messages)
    return asyncio.run(relay.live_finish(ws, _time.time())), ws


_got, _ws = _run_live([
    (WSMsgType.TEXT, json.dumps({"message_type": "partial_transcript", "text": "Nieu-Bethesda on Thursday"})),
    (WSMsgType.TEXT, json.dumps({"message_type": "committed_transcript",
                                 "text": "Nieu-Bethesda on Thursday and Nquthu"})),
])
ok("the commit produces words", _got.get("ok") is True and "Nquthu" in _got.get("text", ""), str(_got)[:160])
ok("the commit names its model", _got.get("model") == relay.LIVE_MODEL)
ok("the commit is timed", isinstance(_got.get("model_ms"), int))
_sent = json.loads(_ws.sent[0])
ok("the commit frame asks to commit", _sent.get("commit") is True, str(_sent)[:120])
ok("the commit frame sends no more audio", _sent.get("audio_base_64") == "")
ok("the commit declares the rate", _sent.get("sample_rate") == relay.SAMPLE_RATE)

_died, _ = _run_live([(WSMsgType.CLOSE, None)])
ok("a socket that dies before the commit refuses honestly", _died.get("ok") is False and "why" in _died,
   str(_died)[:160])

_none = asyncio.run(relay.live_finish(None, _time.time()))
ok("no socket is a refusal, not a crash", _none.get("ok") is False and "why" in _none)

_stt = _inspect.getsource(relay.stt)
ok("the turn accepts a reader declaration", 'frame.get("t") == "reader"' in _stt)
ok("a turn is only streamed when it declared live", 'want_live = str(frame.get("reader")' in _stt)
# Source order is not the property that matters here (the binary branch is written above the text branch), so
# these assert the shape that makes streaming possible: the flag is reset per turn, and the socket outlives a turn.
ok("the live flag is reset on every turn", _stt.index("want_live = False") > _stt.index("while not ws.closed"))
ok("the live socket outlives a turn", _stt.index("live_ws = None") < _stt.index("while not ws.closed"))
ok("a dead socket is reopened rather than reused", "live_ws is None or live_ws.closed" in _stt)
ok("a live turn commits when he stops", "live_finish(live_ws" in _stt)
ok("the live answer uses the frame the page already listens for",
   '"t": "scribe", "reader": "live"' in _stt)
ok("the sitting closes its own session", "live_session.close()" in _stt)

# BUILD 477. A DEPLOY MUST BE PROVABLE FROM OUTSIDE. On 4 Dec the deploy was reported done while the service
# was still serving 473, and /alive could not tell the two revisions apart because the marker was never bumped.
# So the response itself is executed here and asked what it is.
class _AliveReq:
    query = {}


_alive = json.loads(asyncio.run(relay.alive(_AliveReq())).text)
# BUILD 507. THIS ASSERTED A FROZEN NUMBER ("480") AND SO FAILED ON EVERY LATER BUMP, which is a test measuring the
# calendar rather than the contract. The contract is that /alive names the revision THIS CODE is, so it is asked of
# the module instead of being written down twice.
ok("the revision names itself", _alive.get("build") == relay.BUILD, str(_alive.get("build")))
ok("it publishes the pace it speaks at", _alive.get("tts_speed") == relay.TTS_SPEED, str(_alive.get("tts_speed")))
ok("it publishes the length it will accept", _alive.get("tts_max_chars") == relay.TTS_MAX_CHARS,
   str(_alive.get("tts_max_chars")))
ok("the pace is the one Boss asked for, not the default", abs(relay.TTS_SPEED - 0.9) < 1e-9, str(relay.TTS_SPEED))
ok("the response carries the live reader", "live" in _alive)
ok("it names the live model", _alive.get("live_model") == relay.LIVE_MODEL, str(_alive.get("live_model")))
ok("it counts the keyterms it will send", _alive.get("live_keyterms") == len(relay.KEYTERMS),
   "%s vs %s" % (_alive.get("live_keyterms"), len(relay.KEYTERMS)))
ok("the batch reader is still reported beside it", _alive.get("scribe_model") == relay.SCRIBE_MODEL)

# BUILD 477b. THE GUARD FOR THE FAULT THAT COST A DEPLOY. requirements.txt pins aiohttp==3.10.9, but the
# sandbox runs 3.14.4, so aiohttp.ClientWSTimeout existed here and did not exist on the deployed image: the
# first live turn died on AttributeError inside a bare `except`, and the reader silently became the ear.
# /alive proved the revision and the turn proved nothing. So the suite now executes live_open itself and
# checks every aiohttp name the relay touches, which is why it must be run in the PINNED venv as well.
import ast as _ast

# PARSED, NOT GREPPED. A comment naming a missing API is not a fault, so the check walks the syntax tree
# rather than the text: only real aiohttp.<attribute> references count.
_tree = _ast.parse(open("app.py", encoding="utf-8").read())
_used = sorted({n.attr for n in _ast.walk(_tree)
                if isinstance(n, _ast.Attribute)
                and isinstance(n.value, _ast.Name) and n.value.id == "aiohttp"})
_missing = [n for n in _used if not hasattr(aiohttp, n)]
ok("every aiohttp name the relay uses exists in THIS version", not _missing,
   "missing on aiohttp %s: %s" % (aiohttp.__version__, ", ".join(_missing) or "none"))


class _FakeSession:
    def __init__(self):
        self.kwargs = None

    async def ws_connect(self, url, **kw):
        self.kwargs = kw
        return _StubLive([(WSMsgType.TEXT, json.dumps({"message_type": "session_started"}))])


_sess = _FakeSession()
_live_ws = asyncio.run(relay.live_open(_sess))
ok("live_open executes on this version", _live_ws is not None)
ok("the live socket is opened with a plain timeout", isinstance(_sess.kwargs.get("timeout"), (int, float)),
   repr(_sess.kwargs.get("timeout")))
ok("the live socket carries the key", _sess.kwargs.get("headers", {}).get("xi-api-key") == relay.ELEVENLABS_KEY)
ok("it addresses the realtime endpoint", "speech-to-text/realtime" in relay.live_url())

_stt2 = _inspect.getsource(relay.stt)
ok("a live failure is reported, not swallowed", '"step": "live.fail"' in _stt2)

# BUILD 477c. ONE SESSION PER TURN, AND IT IS CLOSED AFTERWARDS. Boss's own run on 5 Dec proved one socket
# per sitting cannot work: ElevenLabs ends the session at the commit, and the dead transport still reported
# closed=False, so the next turn sent into it and the reader stood down silently. Proved by driving two
# commits on one socket: the second send raised ClientConnectionResetError "Cannot write to closing transport"
# while ws.closed was False. So the declaration opens the turn's own session, and the commit always closes it.
_stt3 = _inspect.getsource(relay.stt)
_decl = _stt3[_stt3.index('frame.get("t") == "reader"'):_stt3.index('frame.get("t") == "end"')]
ok("the declaration opens the turn's own session", "live_open(live_session)" in _decl)
ok("it does so before any audio of that turn", "live_open(live_session)" in _decl and "continue" in _decl)
ok("a session that cannot open stands the reader down and says so", '"step": "live.fail"' in _decl)
_fin = _stt3[_stt3.index("if live_task is not None:"):]
ok("the commit always closes the session", "await live_ws.close()" in _fin.split("if scribe_task")[0])
ok("and never reuses it", "live_ws = None" in _fin.split("if scribe_task")[0])
# the frame path must never open its own socket: the declaration owns that, so a dead session is refused
ok("the per-frame path refuses a dead session instead of opening one",
   'raise RuntimeError("live session is not open for this turn")' in _stt3)

# BUILD 480. THE DOOR'S VOICE IS PROXIED HERE, so the key never reaches a public page. These assertions are about
# the two things that would be silent failures: a route that is not registered, and a response that leaks the key.
ok("the voice endpoint is registered", 'add_post("/tts", tts)' in open("app.py", encoding="utf-8").read())
_alive2 = json.loads(asyncio.run(relay.alive(_AliveReq())).text)
ok("it publishes the voice it will speak with", _alive2.get("tts_voice") == relay.TTS_VOICE, str(_alive2.get("tts_voice")))
ok("and the model", _alive2.get("tts_model") == relay.TTS_MODEL, str(_alive2.get("tts_model")))
ok("and it speaks PCM, which is the only thing the door's play path takes",
   str(_alive2.get("tts_format", "")).startswith("pcm"), str(_alive2.get("tts_format")))
ok("the rate is read off the format rather than assumed", relay.TTS_RATE == int(relay.TTS_FORMAT.rsplit("_", 1)[-1]))
_tts_src = _inspect.getsource(relay.tts)
ok("it refuses a line it was not given", '"nothing to say"' in _tts_src)
ok("it refuses a line longer than it will speak", "TTS_MAX_CHARS" in _tts_src)
ok("it refuses plainly when the key is missing", '"no key on the relay"' in _tts_src)
ok("THE KEY IS NEVER IN A RESPONSE", '"xi-api-key"' not in _tts_src.split("return web.json_response")[-1])
ok("the text is passed through verbatim, never rewritten",
   '"text": text' in _tts_src and ".replace(" not in _tts_src)

print("\n%d checks, %d failed" % (CHECKS[0], len(FAILS)))
for f in FAILS:
    print("  FAIL:", f)
sys.exit(1 if FAILS else 0)
