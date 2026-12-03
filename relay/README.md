# ei-stt-relay

The ear. One WebSocket endpoint that carries the door's microphone to Google Cloud Speech-to-Text v2
`StreamingRecognize` and hands the results back. It decides nothing: no intent, no act, no money, no
record. It is the microphone-to-transcript path and nothing else.

Boss's ruling, 3 Dec 2026: this source lives here so a deploy is a `git pull`, not a zip hunt.

## Deploy

From Cloud Shell, once:

```
git clone https://github.com/effectraintel/ei-voice.git
cd ei-voice/relay
gcloud run deploy ei-stt-relay --source . --region africa-south1 --project gen-lang-client-0203357167
```

After that, every time:

```
cd ei-voice && git pull && cd relay
gcloud run deploy ei-stt-relay --source . --region africa-south1 --project gen-lang-client-0203357167
```

The `Dockerfile` in this directory is what Cloud Run builds, so run the command from inside `relay/`.
Running it from the repo root would try to package the whole door site.

Then prove it landed, from outside rather than from the console:

```
curl -s https://ei-stt-relay-347691905240.africa-south1.run.app/alive
```

`/alive` reports every switch, so a deploy that did not take is visible as the old numbers.

## Test

```
python3 test_relay_contract.py
```

It needs `google-cloud-speech` installed. It checks the config the relay builds, the frames it emits,
the fallback when Google refuses a flag, and that a refused flag cannot take the ear down. It is written
to fail before a change, not after.

## The switches

All are environment variables, so a change is a deploy flag rather than a code edit where possible.

| Variable | Default | What it does |
|---|---|---|
| `GOOGLE_CLOUD_PROJECT` / `PROJECT_ID` | none | the project the recognizer lives in |
| `STT_LOCATION` | `global` | recognizer location. `global` is required for `latest_long` |
| `STT_LANGUAGE` | `en-US` | pinned on purpose. `en-ZA` is refused by `latest_long` in global |
| `STT_MODEL` | `latest_long` | the only model that takes both a boosted phrase set and a score worth reading |
| `STT_SAMPLE_RATE` | `16000` | linear16, mono |
| `STT_ALTS` | `5` | hypotheses asked for. Step one of Boss's route |
| `STT_VAD_END_MS` | `10000` | Google's own speech-end timeout |
| `STT_VAD_START_MS` | `20000` | Google's own speech-start timeout |
| `VP_ON` | `1` | the voiceprint check |
| `VP_FLOOR` | `0.90` | the floor that labels a reading uncertain. `0.55` shuts |
| `RELAY_TOKEN` | none | the door's token |
| `ALLOWED_ORIGIN` | `https://door.effectra.ai` | the only origin served |

## Two rules this file must not break

**Rank one feeds the turn.** The alternatives are evidence, never a correction. A mishearing is repaired
by asking Boss, never by rewriting what he said (doctrine v7). So `result_frame` emits every hypothesis
as a plain string for the trace, and the door reads `text` exactly as before.

**Strings only.** Google puts per-word confidence on the top result alone, so an alternative can never be
scored, only compared. Emitting objects with scores would invite a comparison the API cannot support.

## What is not here

No audio is kept. The relay holds frames for the length of a stream and no longer. No transcript is
written anywhere. Nothing about money, identity or records passes through this service.
