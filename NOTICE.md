# Astraman source and credits

Astraman is distributed under the [GNU Affero General Public License, version 3 or later](LICENSE). The release dated 29 December 2026 adds a hosted edition, browser speech, a separate local API, direct browser access with optional encrypted key storage, a separate personal OpenAI companion and a restricted live editor around the Strudel packages. The [complete project](https://github.com/eerolag/astraman) contains the application, tests, build scripts, dependency lock and third-party notices. The source link appears in the studio header and under Settings → General. Redistributors should point it to the corresponding source of their running version.

## Software

- [Strudel](https://codeberg.org/uzu/strudel) 1.3.0 by the Strudel contributors. Astraman uses core, pattern, mini and draw under AGPL-3.0-or-later. See the [integration notes](https://strudel.cc/technical-manual/project-start/).
- [Runtime packages, fonts and icons](public/licenses/THIRD-PARTY.txt). Font files retain the SIL Open Font License. Run `node tools/licenses.mjs` after changing dependencies.
- The optional [Astraman Link download](tools/build-link.mjs) contains the OpenAI JavaScript SDK (Apache-2.0), ws and Zod (MIT). Their licenses and the AGPL are included in the ZIP. [Desktop entry point](server/link-node.ts) · [Personal Worker](server/link-worker.ts) · [Setup and access model](README.md#astraman-link).
- [eSpeak NG 1.52.0 source archive](https://github.com/espeak-ng/espeak-ng/archive/4870adfa25b1a32b4361592f1be8a40337c58d6c.tar.gz) by the eSpeak NG contributors, GPL-3.0-or-later. The [license directory](public/licenses) includes its notices, Unicode terms and the Emscripten license. Astraman builds the upstream library with Finnish and English data, plus a small [PCM bridge](tools/robot.c). The rest of the upstream language data, external engines and platform audio backends are omitted. See the [complete recipe](tools/build-voice.sh). To regenerate `src/voice/vendor/robot.mjs` and `robot.wasm`, activate Emscripten 4.0.23, install CMake 3.31, Ninja and a native C compiler, then run `bash tools/build-voice.sh`. Regular app builds use the bundled module.

## Music and data

- [Sample credits](public/banks/sources.html) and the [per-file manifest](public/banks/manifest.json) identify the source recordings and modifications. Of 393 sounds, 326 are CC0. The Salamander Grand Piano V3 samples by Alexander Holm are CC BY 3.0. The Mridangam samples by Arthur Carabott, performed by Harishankar V Menon, are CC BY-SA 4.0. The latter two packs require manual selection. Review the applicable terms when sharing your recordings.
- The [Strudel study manifest](public/strudel/manifest.json) lists the CC0 dedication, artist, original URL and digest of each of the 28 studies. Their code is read as data.
- The [dataset credits](public/banks/sources.html) cover the Free Music Archive features and aggregate rhythm profiles from the John Walsh collection.
- Original demos and screenshots are in [demo](demo/). Narration in the voice examples is synthetic. The license of a bundled third-party work stays with that work.
