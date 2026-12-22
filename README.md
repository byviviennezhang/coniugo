<img align="right" src="public/coniugo-icon-192.png" alt="Coniugo’s C-shaped cornetto" width="112" height="112">

# Coniugo

Practice Italian conjugations one flashcard at a time. Read the person and tense, try the form aloud or type it, then reveal the answer. For example, **lei / lui · passato prossimo** with **andare** gives **è andata / andato**.

## Study

- Choose A2, B1 or your own mix of tenses. The [A2 guide](docs/A2-GUIDE.md) suggests where to start.
- Automatic study introduces three new verbs a day by default. Set the pace from 1 to 30 or pause introductions. Each verb can produce several cards.
- **Again** and **Got it** schedule each form with FSRS. Extra practice leaves review dates intact.
- Browse 12,825 dictionary entries under **Verbs**. Of these, 12,347 have supported practice forms. Missing forms stay blank.

## Run locally

Use Node.js 22.13 or newer and Python 3. From the repository root run

```sh
npm ci
npm run check:data
npm run build
npm test
npm start
```

Open [Coniugo on localhost](http://127.0.0.1:4322). The build bundles the pinned dictionary and writes the web app to `dist/`. The server stores reviews in `private/verb.sqlite`. Set `VERB_DATA_DIR` to isolate a development instance.

## Private hosting and audio

Keep the server on loopback. For a Home Screen install, serve it through private Tailscale HTTPS and set `VERB_IDENTITY_FILE` to an owner configuration with a `user` field matching the Tailscale login. The proxy must supply the authenticated identity header.

The web speaker uses ItaloVerse’s local Magpie service. Set `VERB_VOICE_CONFIG_FILE` to a private JSON file with `url` (loopback HTTP), `key`, `model` and `voice`. It defaults to the repository’s `private/voice/local.json`. A saved flashcard can open offline while a new pronunciation still needs the server.

## Expo preview

In `mobile/`, run `npm ci`, then `npm run typecheck` and `npm start`. The preview stores progress locally. Set `EXPO_PUBLIC_VERB_API_BASE` to the private HTTPS origin to enable sync. For a private Expo proxy on port 8084, set `CONIUGO_HOST` to its Tailscale IPv4 address and run `node scripts/private-expo-verb.mjs` from the repository root with the API origin set.

## Credits

Inspired by [Ultimate Italian Conjugation](https://ankiweb.net/shared/info/1891639832) and the [KOFI method](https://www.asiteaboutnothing.net/w_ultimate_italian_conjugation.php), created by **Andy (Lisardo)**. Coniugo uses its own cards and retains these links in **Settings → Credits**.

The full Italian collection is imported from Ian Hamlin’s pinned [verb-data](https://github.com/ian-hamlin/verb-data) snapshot. The 686 previously refreshed dictionary tables retain their exact Wiktionary revisions; the remaining tables come from the pinned dataset and have not all been refreshed against today’s dictionary. The adapted bank is CC BY-SA 4.0; its gloss seed is CC BY-SA 3.0. See [data attribution and rebuilding](data/CATALOG-LICENSE.md). Unsupported forms remain empty. All original 1,466 card identities and answer alternatives are preserved.

The app foundation is [ItaloVerse](https://github.com/viviennezhangx/italoverse), whose README credits [giorgiomartini0's Hanziverse](https://github.com/giorgiomartini0/hanziverse). Verb keeps its own learning history and does not import the Library's fitted vocabulary weights.

Italian forms were cross-checked against the existing ItaloVerse Morph-it! verb index, with dictionary checks for corpus gaps and irregulars. Morph-it! 0.48 by Marco Baroni and Eros Zanchetta is dual-licensed CC BY-SA 2.0 / LGPL; its original corpus is not distributed in this app. See [Morph-it!](https://docs.sslmit.unibo.it/doku.php?id=resources:morph-it), [bere](https://it.wiktionary.org/wiki/Appendice:Coniugazioni/Italiano/bere) and [volere](https://it.wiktionary.org/wiki/Appendice:Coniugazioni/Italiano/volere). Wikizionario contributor material is CC BY-SA 4.0. This app contains factual inflection forms and links to the dictionary; it does not quote dictionary prose.
