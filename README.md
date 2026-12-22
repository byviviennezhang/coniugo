<img align="right" src="public/coniugo-icon-192.png" alt="Coniugo’s C-shaped cornetto" width="112" height="112">

# Coniugo

Practice Italian conjugations one flashcard at a time. Read the person and tense, try the form aloud or type it, then reveal the answer. For example, **lei / lui · passato prossimo** with **andare** gives **è andata / andato**.

## Watch the demo

https://github.com/user-attachments/assets/c825c1a0-73ab-4da9-a3d0-0c0152f2dd4f

[Open the 30-second video separately](https://github.com/viviennezhangx/coniugo/raw/refs/heads/main/docs/Coniugo-Porti-Cornetti.mp4)

## Study

- Choose A2, B1 or your own mix of tenses. The [A2 guide](docs/A2-GUIDE.md) suggests where to start.
- Automatic study introduces three new verbs a day by default. Set the pace from 1 to 30 or pause introductions. Each verb can produce several cards.
- **Again** and **Got it** schedule each form with FSRS. Extra practice leaves review dates intact.
- Browse 12,825 dictionary entries under **Verbs**. Of these, 12,347 have supported practice forms. Missing forms stay blank.

In **Guide → Congiuntivo presente**, tap **One condition…** to finish the invitation. Regular flashcards keep the single-word layout. The demo adds sentence captions for the walkthrough.

## What to install

| Where you study | What you need |
| --- | --- |
| Mac browser | [Node.js](https://nodejs.org/) 22.13+ with npm. Python 3 runs the dictionary check. SQLite comes with Node. |
| iPhone Home Screen | The running Mac server, [Tailscale](https://tailscale.com/download) on both devices and Safari for installation. |
| Italian pronunciation on the Home Screen | NVIDIA Magpie on the Mac. The phone plays the resulting audio. |
| Optional native preview | [Expo Go](https://expo.dev/go) compatible with SDK 57 and the packages in `mobile/`. This preview uses the device’s Italian voice through `expo-speech`. |

For the cornetto Home Screen icon and Magpie, follow the web setup below. You can skip Expo entirely.

## Run locally

Use Node.js 22.13 or newer and Python 3. From the repository root run

```sh
npm ci
npm run check:data
npm run build
npm test
npm start
```

Open [Coniugo on localhost](http://127.0.0.1:4322). The build writes the web app and its separately cached dictionary to `dist/`. Allow the first dictionary download to finish. Updates reuse a verified copy when available. The server stores reviews in `private/verb.sqlite`. Set `VERB_DATA_DIR` to isolate a development instance.

## Italian pronunciation on an Apple silicon Mac

Coniugo uses **Sofia** from [NVIDIA MagpieTTS Multilingual](https://huggingface.co/nvidia/magpie_tts_multilingual_357m) for Italian. [NeMo-Speech.cpp v0.2.0](https://github.com/NVIDIA/NeMo-Speech.cpp/releases/tag/v0.2.0) runs the model locally with Metal. Model files and credentials stay on the Mac.

**Already running Magpie?** Point `VERB_VOICE_CONFIG_FILE` at your existing private configuration before starting Coniugo. Skip the new installation below. Coniugo keeps its own pronunciation cache.

**New installation** — Download the macOS aarch64 Metal archive from the NVIDIA release above, verify its checksum against the release and extract it. From the repository root, set the path to the extracted executable and download the model, tokenizer and codec.

```sh
export NEMO="/absolute/path/to/bin/nemo-speech"
export NEMO_SPEECH_MODEL_DIR="$PWD/private/nemo-speech/models"
mkdir -p "$NEMO_SPEECH_MODEL_DIR" private/voice
"$NEMO" pull magpie
```

Create the local configuration once. This generates a random key without printing it and refuses to overwrite an existing file.

```sh
node --input-type=module <<'NODE'
import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
const config = {
  url: 'http://127.0.0.1:4320',
  model: 'nvidia/magpie_tts_multilingual_357m-v2607-f16',
  voice: 'Sofia',
  key: randomBytes(32).toString('hex')
}
writeFileSync('private/voice/local.json', JSON.stringify(config), {flag:'wx',mode:0o600})
NODE
```

Start the voice service in that terminal and keep it running. Only Coniugo should connect to this port. Keep the key out of Expo, Git and screenshots.

```sh
export NEMO_SPEECH_HTTP_API_KEY="$(node -p "require('./private/voice/local.json').key")"
"$NEMO" serve --host 127.0.0.1 --port 4320 --tts-model magpie --device metal --no-ui --threads 2 --write-timeout 60
```

With the web server running in a separate terminal, reveal a flashcard and tap its speaker. No rating is needed. The first request can take longer as the model loads. The server caches WAV files in `private/voice/`. If you use a custom `VERB_DATA_DIR`, point `VERB_VOICE_CONFIG_FILE` at the configuration created above.

## Install on iPhone

1. Connect the Mac and iPhone to the same private Tailscale network. Enable HTTPS for the network. Keep the Mac awake.
2. Stop the local Coniugo process before restarting it with an owner check. Create `private/owner.json` with `{"user":"your-login@example.com"}`, replacing the example with the exact Tailscale login. From the repository root run `VERB_IDENTITY_FILE="$PWD/private/owner.json" npm start`.
3. In another terminal run `tailscale serve status`. Pick an unused HTTPS port. For example, if 8443 is free, run `tailscale serve --bg --https=8443 http://127.0.0.1:4322`. Use [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) and leave public Funnel disabled. Only expose the web server.
4. Open the HTTPS address printed by Serve in Safari on the iPhone. Choose **Share → Add to Home Screen**, enable **Open as Web App** if offered, then tap **Add**. Launch Coniugo from the cornetto icon.

The owner check requires the identity header from Serve. A direct localhost request will return 403 while that check is enabled. If a saved card opens but audio fails, check the phone’s Tailscale connection, then the Mac server and Magpie.

## Optional Expo preview

From the repository root run the following on the Mac.

```sh
cd mobile
npm ci
npm run typecheck
npm start
```

Use a compatible [Expo Go development setup](https://docs.expo.dev/get-started/start-developing/) and scan the QR code on the same trusted network. Progress stays local unless you set `EXPO_PUBLIC_VERB_API_BASE` to the private HTTPS origin before launch. Only put the origin in this public variable.

For an existing private Expo proxy, the script `scripts/private-expo-verb.mjs` expects an Expo login, `CONIUGO_HOST` set to the Mac’s Tailscale IPv4 address and the API origin above. It starts Metro on localhost port 18084 and advertises port 8084. The private proxy from 8084 to 18084 must be configured separately.

## Credits

Inspired by [Ultimate Italian Conjugation](https://ankiweb.net/shared/info/1891639832) and the [KOFI method](https://www.asiteaboutnothing.net/w_ultimate_italian_conjugation.php), created by **Andy (Lisardo)**. Coniugo uses its own cards and retains these links in **Settings → Credits**.

The full Italian collection is imported from Ian Hamlin’s pinned [verb-data](https://github.com/ian-hamlin/verb-data) snapshot. The 686 previously refreshed dictionary tables retain their exact Wiktionary revisions; the remaining tables come from the pinned dataset and have not all been refreshed against today’s dictionary. The adapted bank is CC BY-SA 4.0; its gloss seed is CC BY-SA 3.0. See [data attribution and rebuilding](data/CATALOG-LICENSE.md). Unsupported forms remain empty. All original 1,466 card identities and answer alternatives are preserved.

The app foundation is [ItaloVerse](https://github.com/viviennezhangx/italoverse), whose README credits [giorgiomartini0's Hanziverse](https://github.com/giorgiomartini0/hanziverse). Verb keeps its own learning history and does not import the Library's fitted vocabulary weights.

Italian forms were cross-checked against the existing ItaloVerse Morph-it! verb index, with dictionary checks for corpus gaps and irregulars. Morph-it! 0.48 by Marco Baroni and Eros Zanchetta is dual-licensed CC BY-SA 2.0 / LGPL; its original corpus is not distributed in this app. See [Morph-it!](https://docs.sslmit.unibo.it/doku.php?id=resources:morph-it), [bere](https://it.wiktionary.org/wiki/Appendice:Coniugazioni/Italiano/bere) and [volere](https://it.wiktionary.org/wiki/Appendice:Coniugazioni/Italiano/volere). Wikizionario contributor material is CC BY-SA 4.0. This app contains factual inflection forms and links to the dictionary; it does not quote dictionary prose.

## Project attribution

Coniugo was created by **Vivienne Zhang**. The demo uses *Electric Checkout — Bright Funk Product Reveal* by FrameOne and Italian pronunciation from NVIDIA MagpieTTS (Sofia). The music is subject to [ElevenLabs Music Marketplace terms](https://elevenlabs.io/music-marketplace-addendum).

## Documentation license

**Coniugo project documentation © Vivienne Zhang** is licensed under [Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)](https://creativecommons.org/licenses/by-sa/4.0/).

This license covers Vivienne Zhang’s original text in this README and the [A2 guide](docs/A2-GUIDE.md). When sharing or adapting it, credit Vivienne Zhang, link to [Coniugo](https://github.com/viviennezhangx/coniugo) and the license, and indicate any changes. Share adaptations under the same or a compatible license.

This notice excludes app code, artwork, the demo, audio and third-party contributions. The verb bank retains its [separate attribution and license](data/CATALOG-LICENSE.md).
