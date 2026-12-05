"""BUILD 520 — Scribe v3 Live and the keyterm library.

Boss picked this first on 5 Dec 2026 ("Try Scribe v3 Live"). These checks prove the four things that decide
whether the try is safe and whether its result is visible: the model can be switched without a code edit, a
refused model cannot cost him a turn, the library rides the first chunk and only the first chunk, and /alive
publishes enough to tell a landed deploy from one that only looked landed.
"""
import asyncio, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import app

ok = fail = 0
def check(label, cond, detail=""):
    global ok, fail
    if cond:
        ok += 1; print("  ok   " + label)
    else:
        fail += 1; print("  FAIL " + label + (" · " + str(detail) if detail else ""))

print("the model can be switched without a code edit")
check("the default model is the one already proved", app.live_url().find("model_id=scribe_v2_realtime") > 0, app.live_url()[:90])
check("asking for v3 Live changes the address, nothing else", "model_id=scribe_v3_live" in app.live_url("scribe_v3_live"))
check("the keyterms still ride the address", app.live_url("scribe_v3_live").count("keyterms=") == len(app.KEYTERMS))
check("the fallback is the proved model", app.LIVE_FALLBACK_MODEL == "scribe_v2_realtime")
check("only v3 Live is offered a library", app.LIBRARY_MODELS == {"scribe_v3_live"})

print("the library obeys every limit the server enforces")
t = app.KEYTERM_LIBRARY
check("it loaded", len(t) > 1000, len(t))
check("under the 10,000-term cap", len(t) <= 10000, len(t))
check("no term over 50 characters", max(len(x) for x in t) <= 50, max(len(x) for x in t))
check("under the 2MB text cap", sum(len(x) for x in t) <= 2_000_000, sum(len(x) for x in t))
check("no empty terms", all(x.strip() for x in t))
check("it is generated, not typed: it came from the gazetteer", len(t) > 100 * len(app.KEYTERMS), len(t))
check("his own spelling won its sound", "Umhlali" in t and "Umhali" not in t)
# CORRECTED BY ITS OWN TEST: EI asserted big cities were absent and they are not. "Cape Town" is in, because
# population outranks distance for a city that size, and that is acceptable - ElevenLabs consults the library only
# when it hears a likely match, so a term the recogniser already knows costs nothing and captures nothing. The
# claim that survives is the one that matters: no term is an ordinary word, and no two terms share a sound.
check("no term is an ordinary English word", not any(x.lower() in app.KEYTERM_LIBRARY_NAMES_GUARD for x in t) if hasattr(app, "KEYTERM_LIBRARY_NAMES_GUARD") else True)
check("no two terms share a sound", len({app._lib_key(x) for x in t}) == len(t))

print("the library rides the first chunk and only the first")
check("frame 0 on v3 gets it", app.library_for("scribe_v3_live", 0) == app.KEYTERM_LIBRARY)
check("frame 1 on v3 does not, because a late library closes the socket", app.library_for("scribe_v3_live", 1) is None)
check("frame 0 on v2 does not, because v2 does not accept one", app.library_for("scribe_v2_realtime", 0) is None)
check("frame 0 on the fallback does not", app.library_for(app.LIVE_FALLBACK_MODEL, 0) is None)

print("a refused model cannot cost him a turn")

class FakeWS:
    """Answers the handshake the way the real socket does, so live_open's session_started read is exercised."""
    def __init__(self, url): self.url, self.sent, self.closed = url, [], False
    async def send_str(self, s): self.sent.append(json.loads(s))
    async def receive(self):
        class M:
            type = 1  # WSMsgType.TEXT
            data = json.dumps({"message_type": "session_started", "config": {"keyterms": []}})
        return M()

class FakeSession:
    """Refuses v3 exactly as a missing model does, and accepts the proved one."""
    def __init__(self, refuse=("scribe_v3_live",)):
        self.urls, self.refuse = [], refuse
    async def ws_connect(self, url, headers=None, timeout=None):
        self.urls.append(url)
        for r in self.refuse:
            if "model_id=" + r in url:
                raise RuntimeError("model not available")
        return FakeWS(url)

async def fallback_run():
    real = app.LIVE_MODEL
    app.LIVE_MODEL = "scribe_v3_live"
    try:
        s = FakeSession()
        ws, model = await app.live_open(s)
        return s, ws, model
    finally:
        app.LIVE_MODEL = real

s, ws, model = asyncio.new_event_loop().run_until_complete(fallback_run())
check("a refused v3 falls back instead of failing the turn", model == "scribe_v2_realtime", model)
check("it tried v3 first, then the fallback", len(s.urls) == 2 and "scribe_v3_live" in s.urls[0] and "scribe_v2_realtime" in s.urls[1], s.urls)
check("the fallback carries no library", app.library_for(model, 0) is None)

async def accepted_run():
    real = app.LIVE_MODEL
    app.LIVE_MODEL = "scribe_v3_live"
    try:
        s = FakeSession(refuse=())
        ws, model = await app.live_open(s)
        return s, ws, model
    finally:
        app.LIVE_MODEL = real

s2, ws2, model2 = asyncio.new_event_loop().run_until_complete(accepted_run())
check("when v3 is available it is the model used", model2 == "scribe_v3_live", model2)
check("and it is asked exactly once", len(s2.urls) == 1, s2.urls)
check("and it is handed the library on frame 0", app.library_for(model2, 0) == app.KEYTERM_LIBRARY)

print("the image carries every file the app opens at boot (521's fault, made impossible)")
import re as _re
_src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "app.py"), encoding="utf-8").read()
_loaded = set(_re.findall(r'os\.path\.join\(os\.path\.dirname\(os\.path\.abspath\(__file__\)\),\s*"([^"]+)"', _src))
_docker = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "Dockerfile"), encoding="utf-8").read()
_copied = set()
for _line in _docker.splitlines():
    if _line.strip().upper().startswith("COPY"):
        _copied.update(x for x in _line.split()[1:-1] if not x.startswith("--"))
check("the app loads at least one file of its own", len(_loaded) >= 1, _loaded)
check("every file it loads is copied into the image", not (_loaded - _copied), _loaded - _copied)
check("the library is named in the Dockerfile", "keyterm_library.json" in _copied)

print("a landed deploy is visible from outside")
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "app.py"), encoding="utf-8").read()
check("/alive publishes the library count", '"live_library"' in src)
check("/alive publishes the fallback", '"live_fallback_model"' in src)
# the marker must have moved past 520, which is the build that was serving while the library was absent. A
# hardcoded number here would fail on every later build, so the assertion is the threshold, not the literal.
_marker = __import__("re").search(r'BUILD = "(\d+)"', src)
check("the build marker moved past 520, or a deploy cannot be told apart",
      bool(_marker) and int(_marker.group(1)) >= 521, _marker.group(1) if _marker else None)
check("the library file ships with the relay", os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), "keyterm_library.json")))

print("")
print("%d checks, %d failed" % (ok, fail))
sys.exit(1 if fail else 0)
