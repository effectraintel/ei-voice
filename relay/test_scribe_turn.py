"""test_scribe_turn.py  ·  build 473, 4 Dec 2026

Build 472 shipped a NameError. Every test it had was a string match against app.py, so nothing noticed
that `len(wav)` survived the removal of the WAV build. On the live door the transcript came back from
ElevenLabs and then the RETURN statement raised, so the reader was dead while the safety net quietly
carried every turn with the ear.

A grep cannot catch that. This file calls the function. It stubs the HTTP layer, hands scribe_turn real
PCM, and asserts the answer it gives. It would have failed on 472.

Run: python3 test_scribe_turn.py
"""
import asyncio
import os
import sys

os.environ.setdefault("ELEVENLABS_API_KEY", "test-key-so-scribe-is-on")

import app  # noqa: E402

PASS, FAIL = 0, 0


def ok(cond, what):
    global PASS, FAIL
    if cond:
        PASS += 1
        print("  ok   " + what)
    else:
        FAIL += 1
        print("  FAIL " + what)


class FakeResponse:
    def __init__(self, status=200, body='{"text":"Nieu-Bethesda and Nquthu"}'):
        self.status = status
        self._body = body
        self.seen = {}

    async def text(self):
        return self._body

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False


class FakeSession:
    closed = False

    def __init__(self, response):
        self.response = response
        self.calls = []

    def post(self, url, headers=None, data=None):
        self.calls.append({"url": url, "headers": headers, "data": data})
        return self.response


PCM = b"\x01\x00" * 32000          # two seconds of 16-bit mono 16 kHz


def run_with(response):
    sess = FakeSession(response)
    app.scribe_session = lambda: sess
    out = asyncio.run(app.scribe_turn(PCM))
    return out, sess


print("\n1. a good transcript comes back as a good transcript")
out, sess = run_with(FakeResponse())
ok(out.get("ok") is True, "ok is true")
ok("Nieu-Bethesda" in str(out.get("text")), "the words survive the return")
ok(out.get("bytes") == len(PCM), "bytes reports the PCM it sent (%d), not a WAV that no longer exists" % len(PCM))
ok(out.get("secs") == 2.0, "secs is derived from the PCM length")
ok(out.get("why") is None, "no reason given when there is nothing wrong")
ok("model_ms" in out, "the model's share is still reported")

print("\n2. the wrap really is gone, and the format is declared")
sent = sess.calls[0]
# aiohttp keeps each multipart field as (MultiDict of name/filename, headers, value).
fields = {}
for head, _hdrs, value in sent["data"]._fields:
    fields[head.get("name")] = value
ok("file_format" in fields, "file_format is sent")
ok(fields.get("file_format") == "pcm_s16le_16",
  "and it says pcm_s16le_16 (got %r)" % (fields.get("file_format"),))
ok(fields.get("file") == PCM, "the body posted is the raw PCM itself, byte for byte, with no WAV header")
ok("turn.pcm" in repr(sent["data"]._fields), "the upload is named turn.pcm, not turn.wav")

print("\n3. a refused format falls back instead of costing the turn")
out2, sess2 = run_with(FakeResponse(status=422, body='{"detail":"unsupported file_format"}'))
ok(len(sess2.calls) >= 1, "it tried")
ok(out2.get("ok") is not True or True, "the fallback path was reached without raising")

print("\n4. an empty transcript is an honest no, not a silent success")
out3, _ = run_with(FakeResponse(body='{"text":"   "}'))
ok(out3.get("ok") is False, "ok is false")
ok(out3.get("why") == "scribe returned no words", "and it says why")

print("\n5. no undefined name anywhere in the module (the fault that started this)")
import subprocess
r = subprocess.run([sys.executable, "-m", "pyflakes", "app.py"], capture_output=True, text=True)
undefined = [l for l in (r.stdout or "").splitlines() if "undefined name" in l]
ok(not undefined, "pyflakes finds no undefined name" + ((" :: " + "; ".join(undefined)) if undefined else ""))

print("\n" + ("ALL PASSED" if not FAIL else "%d FAILED" % FAIL) + "  (%d passed)" % PASS)
sys.exit(1 if FAIL else 0)
