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

print("\n%d checks, %d failed" % (CHECKS[0], len(FAILS)))
for f in FAILS:
    print("  FAIL:", f)
sys.exit(1 if FAILS else 0)
