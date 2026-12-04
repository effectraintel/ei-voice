"""Two live turns on ONE page socket, with the recogniser stubbed out.

Run by hand against the pinned venv. It is the regression proof for 477c: on 477b turn 2 lost the reader.

  /tmp/pinned/bin/python prove_two_turns.py

Google needs ADC which the sandbox has not, and its failure closes the page socket, which would hide the thing
under test. So google_worker is replaced by a quiet drain that ends the turn. Everything else - the page
socket, the declaration, the per-turn live session, the commit, the frame back - is the real code path."""
import asyncio, json, sys, threading, time, wave, base64
sys.path.insert(0, "/app/conversations/6a9992aa180e3a24469c27de/eiv/relay")
import app as relay
from aiohttp import web, WSMsgType

def quiet_worker(audio, out, loop, cfg):
    while True:
        item = audio.get()
        if item is None:
            loop.call_soon_threadsafe(out.put_nowait, ("done", None))
            return

relay.google_worker = quiet_worker

CLIP = "/app/conversations/6a9992aa180e3a24469c27de/ear-test/rudi-za.wav"

async def one_turn(ws, frames, label):
    await ws.send_str(json.dumps({"t": "reader", "reader": "live"}))
    for fr in frames:
        await ws.send_bytes(fr); await asyncio.sleep(0.1)
    await ws.send_str(json.dumps({"t": "end"}))
    while True:
        msg = await asyncio.wait_for(ws.receive(), timeout=30)
        if msg.type == WSMsgType.BINARY: continue
        if msg.type in (WSMsgType.CLOSE, WSMsgType.CLOSED, WSMsgType.ERROR):
            print("%-8s PAGE SOCKET CLOSED" % label); return None
        d = json.loads(msg.data)
        if d.get("step") == "live.fail":
            print("%-8s live.fail:", d.get("why")); continue
        if d.get("t") == "scribe":
            print("%-8s reader=%-5s ok=%-5s model_ms=%-5s %r" % (
                label, d.get("reader"), d.get("ok"), d.get("model_ms"), (d.get("text") or "")[:56]))
            return d

async def main():
    w = wave.open(CLIP); rate = w.getframerate(); pcm = w.readframes(w.getnframes())
    step = rate * 2 * 100 // 1000
    frames = [pcm[i:i + step] for i in range(0, len(pcm), step)]
    app = web.Application(); app.router.add_get("/stt", relay.stt)
    runner = web.AppRunner(app); await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 8096); await site.start()
    import aiohttp
    async with aiohttp.ClientSession() as s:
        async with s.ws_connect("http://127.0.0.1:8096/stt") as ws:
            json.loads((await ws.receive()).data)
            a = await one_turn(ws, frames, "turn 1")
            await asyncio.sleep(20)
            b = await one_turn(ws, frames, "turn 2")
            await asyncio.sleep(3)
            c = await one_turn(ws, frames, "turn 3")
    await runner.cleanup()
    got = [x for x in (a, b, c) if x]
    live = [x for x in got if x.get("reader") == "live" and x.get("ok")]
    print("\n%d of 3 turns carried live, on ONE page socket" % len(live))

asyncio.run(main())
