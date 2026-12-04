"""Prove the relay's OWN live code against the real endpoint, not against stubs.

COSTS ONE TRANSCRIPTION AND NEEDS ELEVENLABS_API_KEY, so it is run by hand, never by the suite.

  python3 live_probe.py [clip.wav]

This runs live_open() and live_finish() exactly as Cloud Run will, streams a real clip at realtime pace, and
prints the words and the commit cost. It is the built-versus-written-down check: the contract suite proves the
shape, this proves the shape works on the wire."""
import asyncio, json, sys, time, wave
sys.path.insert(0, "/app/conversations/6a9992aa180e3a24469c27de/eiv/relay")
import aiohttp
import app as relay

CLIP = "/app/conversations/6a9992aa180e3a24469c27de/ear-test/rudi-za.wav"
NAMES = ["Nieu-Bethesda", "Nquthu", "uMhlali", "Bambatha"]

def score(t):
    t = (t or "").lower().replace("-", "").replace(" ", "")
    return sum(1 for n in NAMES if n.lower().replace("-", "").replace(" ", "") in t)

async def main():
    w = wave.open(CLIP); rate = w.getframerate(); pcm = w.readframes(w.getnframes())
    step = rate * 2 * 100 // 1000
    frames = [pcm[i:i + step] for i in range(0, len(pcm), step)]
    print("key present:", bool(relay.ELEVENLABS_KEY), "| keyterms:", len(relay.KEYTERMS))
    print("url:", relay.live_url()[:110] + "...")
    async with aiohttp.ClientSession() as session:
        ws = await relay.live_open(session)
        print("session opened:", not ws.closed)
        for fr in frames:
            await ws.send_str(json.dumps({
                "message_type": "input_audio_chunk",
                "audio_base_64": __import__("base64").b64encode(fr).decode(),
                "sample_rate": relay.SAMPLE_RATE, "commit": False}))
            await asyncio.sleep(0.1)
        print("streamed %d frames (%ss of audio)" % (len(frames), round(len(pcm) / (rate * 2), 2)))
        got = await relay.live_finish(ws, time.time())
        await ws.close()
    print("\nok:", got.get("ok"))
    print("text:", repr(got.get("text")))
    print("commit cost:", got.get("model_ms"), "ms after speech")
    print("names:", score(got.get("text")), "of 4")
    print("why:", got.get("why"))

asyncio.run(main())
