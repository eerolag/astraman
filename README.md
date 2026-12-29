# Astraman

[Play in your browser](https://astraman.framian.workers.dev/) · [Soita suomeksi](#soita-suomeksi) · [How Local plays](#how-local-plays) · [Use your own OpenAI project](#your-openai-key) · [Local setup](#local-setup) · [Source and credits](NOTICE.md)

Start with one bar, ask for a bass line and build a whole arrangement. Astraman is a conversational live musician built with Strudel and Web Audio. Type a request, move the controls inside the score, or let Astraman improvise. Record the session as a stereo WAV.

![Astraman live studio with transport, Strudel score, mixer and conversation](demo/Web-studio.png)

The **web studio** runs the built-in musician and robot voice in your browser. Try “add bass”, “32 bars of deep house” and “more texture”. No account or API key is needed. Imported audio, edits, history and recordings stay in browser storage for this site. Optional dictation may use your browser provider’s speech service. The browser requests the app and its instruments from Cloudflare.

For optional GPT chat, voice calls and paid narration, use [your own API key](#your-openai-key) under **Settings → OpenAI**, choose [Astraman Link](#astraman-link) or install the [full local app](#local-setup). The public deployment has no shared key. Choose Astra 6.3 or GPT-6 Luna for the music independently in [chat and calls](#choose-the-music-model). The name Astraman is a nod to GPT Astra.

## Listen

Listen to [Copper Halo](demo/Copper-Halo.mp3), a 24-bar disco arrangement, or [Night Ferry](demo/Night-Ferry.mp3), a 32-bar deep house piece. Both are playable under **Library → Songs**.

[Four Palettes](demo/Four-Palettes.mp3) plays the same original four-bar pattern with four different sets of sounds from [Astraman Kit](demo/Astraman-Kit). The recording changes from Solar to Glacier, Cinder and Dune at 0, 8, 16 and 24 seconds.

[Orbit Shift](demo/Orbit-Shift.mp3) grows from a solo kick into a groove with 808 drums, fretless bass, electric piano and marimba. The first four bars add one part at a time. At 16 seconds the sound changes using a Free Music Archive profile. A new marimba phrase uses rhythmic statistics from a Walsh dance. The lows drop out at 24 seconds and return at 28 seconds. [Paste the full groove into Live code](demo/Orbit-Shift.txt) or import it in Songs.

[Phase Lines](demo/Phase-Lines.mp3), [Gate Shift](demo/Gate-Shift.mp3) and [Glass Garden](demo/Glass-Garden.mp3) start from the same kick and offbeat hi-hat pattern. Astraman wrote new parts using the instrumentation and transitions it found in three [Strudel studies](#strudel-source-library). The examples are 24 bars at 124 BPM, 24 at 112 BPM and 16 at 105 BPM respectively. Playback levels are matched for comparison.

[Strudel-kirjasto](demo/Strudel.png) · [Livekoodi](demo/Livekoodi.png) · [Esikuvat](demo/Esikuvat.png) · [Livemikseri](demo/Livemikseri.png) · [Samplekirjasto](demo/Kirjasto.png)

[Night Flight](demo/Night-Flight.mp3) is a 32-bar arrangement captured with **Record**. [Yökiito](demo/Yokiito.mp3) demonstrates Finnish narration and the vocoder. The music is original. The voice on Yökiito is computer-generated.

[First Light](demo/First-Light.mp3) pairs a soft electric piano and a quiet FM bell with a short sub bass. [Open its score](demo/First-Light.txt) to play the same 16 bars or use the loop as your own starting point.

[Soittimet ja tähditetyt kuviot](demo/Soittimet.png) · [English studio](demo/Studio.png) · [Suomenkielinen sovitus](demo/Sovitus.png) · [Puheasetukset](demo/Puhe.png) · [Marin, suomenkielinen tekoääninäyte](demo/Marin-fi.wav)

## Start playing

Open the [web studio](https://astraman.framian.workers.dev/) or [run it on your computer](#local-setup). **Settings → General → Suomi** switches to Finnish. This choice stays in the current browser.

Press **Play**, Space or a suggestion to unlock the browser audio. Try “more texture”, “change instruments” or “32 bars of deep house”. Select a track name to toggle it, or drag its level. **Improvise** makes a variation every eight bars. **Undo** takes you back one edit.

**New session** starts with a one-bar beat randomly chosen from twelve options. No two consecutive starts in the same tab are identical. Begin with just the kick, or a kick with one other drum. The suggestion buttons consider the gaps between hits, note density, current tempo and arrangement section. Each musical edit applies locally and has its own Undo step. An optional OpenAI narration can still use the API.

## Soita suomeksi

[Selainversiossa](https://astraman.framian.workers.dev/) voit tehdä musiikkia, kuunnella roboselostusta ja tallentaa jamin ilman tiliä tai API-avainta. GPT-chat, GPT-Live ja OpenAI:n puheäänet ovat maksullisia lisätoimintoja.

**Asetukset → OpenAI** avaa kentän omalle OpenAI-projektiavaimellesi. Valitse **Käytä tässä välilehdessä** ja sen jälkeen **Ota GPT-chat käyttöön**, **GPT-Liven asetukset** tai **Selostus ja puheäänet**. Yhteys käyttää maksullista APIa suoraan selaimesta. Oletuksena avain katoaa, kun katkaiset yhteyden, suljet välilehden tai lataat sivun uudelleen.

**Tallenna salattuna tähän selaimeen** on vapaaehtoinen. Valitse erillinen, pitkä salasana, jota et käytä muualla. Tarvitset sen avataksesi avaimen uudelleen. **Lukitse avain** lopettaa käytön tässä välilehdessä. **Poista tallennettu avain** poistaa salatun kopion tältä sivustolta tässä selainprofiilissa. OpenAI:ssa avain säilyy voimassa. Jos unohdat salasanasi, poista tallennettu kopio ja syötä avain uudelleen. Suosi rajattua projektiavainta. Salattu tallennus suojaa levyllä olevaa kopiota. Haitallinen sivukoodi tai selainlaajennus voisi saada käytössä olevan avaimen.

Jos haluat pitää avaimesi selaimen ulkopuolella, **Asetukset → OpenAI → Astraman Link → Tämä kone** tarjoaa [Astraman Linkin](https://astraman.framian.workers.dev/astraman-link.zip). Pura ZIP ja käynnistä ohjelma Node.js 24.11:llä tai uudemmalla. Avaa Macissa `Start.command`, Windowsissa `Start.cmd` tai suorita päätteessä `node astraman-link.cjs`. Syötä oma OpenAI-projektiavaimesi vain päätteen piilotettuun kyselyyn. Paina studiossa **Yhdistä OpenAI** ja kirjoita päätteen kertakoodi osoitteen `http://127.0.0.1:5188` ikkunaan. Hyväksy vain itse avaamasi yhteys. Jätä pääte ja lupaikkuna auki. Valitse **Ota GPT-chat käyttöön** tai aloita puhelu. Lupa koskee yhtä välilehteä ja kestää enintään 30 minuuttia. Lupaikkunan sulkeminen katkaisee yhteyden.

Voit myös käyttää [omaa Cloudflare Workeriasi](#personal-cloudflare-worker) tai [asentaa koko studion](#local-setup). Älä syötä avainta chattiin, koodinäkymään tai Linkin lupaikkunaan. Selainversiolla ja omalla asennuksella on erilliset historiat. Lataa tärkeät tallenteet talteen ennen selaintietojen tyhjentämistä.

Avaa **Settings → General → Suomi**. Kokeile ”vaihda soundeja”, ”lisää äänimattoa” ja ”128 BPM”. Lyhyt pyyntö ”tee kahden tahdin breikki” tuo kompin automaattisesti takaisin. Pitkä sovitus syntyy vaikkapa pyynnöllä ”tee kahden minuutin trancebiisi”. Osat voi nimetä itse, esimerkiksi ”4 tahdin intro, 8 tahdin nousu, 4 tahdin breikki, 12 tahdin droppi ja 4 tahdin outro”.

- Osapalkista voit hypätä toiseen osaan. Toistopainike käynnistää valitun osan myös soiton päätyttyä. Rasti jatkaa nykyisellä loopilla. Sovitus päättyy viimeisen osan jälkeen, ellet muokkaa viimeistä osaa chatissa, koodissa tai soitinvalikossa. Silloin osa jää soimaan. Valitse **Soita loppuun** vapauttaaksesi toiston tai **Soita alusta** palataksesi ensimmäiseen tahtiin.
- **Uusi sessio** arpoo yhden tahdin kompin. Bassorummun rinnalla voi soida esimerkiksi hi-hat tai taputus. Valitse chatin alta musiikkiin sopiva seuraava muutos. Kumoa vie edelliseen versioon.
- **Livekoodi** näyttää säädettävät arvot suoraan riveillä. Vaihda kuvaajaa sen nimestä tai piilota säätimet yläreunan aaltokuvakkeesta. Kokeile editorissa `.acidenv(slider(0.3))` ja `._pianoroll()`.
- **Kirjasto → Biisit → Strudel** avaa 28 lähdekoodia. Valitse biisi, tutki rakennetta tai siirry tehosteesta sen koodiriville. Kokeile ”Milloin Nitrofonkin saksofoni tulee mukaan?”, ”Sovita Nitricityn rakenne 32 tahtiin” ja ”Näytä sen koodi”. Saat kaikki lähteet myös [ZIP-pakettina](public/strudel/Strudel-CC0.zip).
- **Kirjasto** sisältää kahdeksan valmista äänipakettia. Kokeile ”lisää sello” tai ”kokeile 808-rumpuja”. Valitse **Biisit → Ota idea** sovittaaksesi esikuvan rytmiä tai sointiväriä omaan musiikkiisi. Vain Astramanin omilla sovituksilla ja yhteensopivilla tuomillasi kuvioilla on soittopainike. [Lähteet ja käyttöehdot](public/banks/sources.html).
- Kokeile ”lisää duckia”, ”vähemmän duckia”, ”ducking bassolle 70 %” tai ”poista ducking”. Vaimennus seuraa bassorummun iskuja. Se toimii erillään selostuksen aikaisesta vaimennuksesta. Näihin komentoihin ei tarvita GPT-vastausta. Jos olet valinnut maksullisen selostusäänen, sen käyttö jatkuu normaalisti.
- **Historia** avautuu ja sulkeutuu Astraman-logon vieressä olevasta sivupalkkipainikkeesta. Leveällä näytöllä palkki pysyy soittimen vieressä, pienellä näytöllä se avautuu vasemmalta. **Kuviot** tallentaa versiot selaimeen automaattisesti. Napsauta kuviota soittaaksesi sen. Kolmen pisteen takaa voit nimetä tai poistaa version. Sovituksen aikana **Tallenna tämä looppi** ottaa juuri soivan kuvion talteen.
- Valitse **Kirjasto → Samplet → Tuo kansio**. Astraman käy alikansiot läpi ja käsittelee äänet selaimessa. Samasta kansiosta voi tuoda uusia tiedostoja myöhemmin. Kopiot ohitetaan. Kolmiosta kuulet näytteen ja **Käytä** vaihtaa sen raidalle. Hae esimerkiksi ”napakka”, ”leveä” tai ”kirkas”. **Poimi soundit** valitsee ääniä vain näkyvän haun ja kansiorajauksen sisältä. Avaa rivi, jos haluat korjata sävelen, tempon, roolin tai soittotavan.
- Kokeile valitsemalla [demo/Astraman-Kit](demo/Astraman-Kit). Kansion 26 alkuperäistä WAV-tiedostoa sisältävät neljä kuuden raidan soundisarjaa ja kaksi hi-hat-looppia. Hae ”Solar” ja valitse **Poimi soundit**. Kokeile samaa hakusanoilla ”Glacier”, ”Cinder” ja ”Dune”. [Kuuntele vertailu](demo/Four-Palettes.mp3).
- **Autovalinta** hyödyntää sopivia sampleja ja esikuvia uusissa muunnelmissa. Kokeile ”käytä omia sampleja”, ”vaihda soundeja” tai ”ota idea kirjastosta”. Jos poistat autovalinnan käytöstä, jo valitut äänet jäävät soimaan. Samplet ja analyysit tallentuvat tähän selaimeen. GPT-tilassa ehdokkaista välitetään vain musiikilliset tiedot.
- **Kirjasto → Biisit** sisältää 12 omaa esimerkkisovitusta. Kolmio soittaa sovituksen alusta ja **Ota idea** soveltaa sen piirteitä nykyiseen biisiin. **Tuo biisejä** hyväksyy omia äänitteitä ja Strudel-koodeja. Tässä näkymässä lyhytkin äänite tuodaan esikuvaksi. Äänitteistä säilytetään analyysi. Strudel-tekstiä käsitellään suorittamatta ohjelmakoodia. **Vain piirteet** tarkoittaa, että esikuvaa voi hyödyntää ilman suoraa toistoa.
- **Mikseri → Auto** liikuttaa mattoa, murtosointua, suodinta, tilaa, kaikua ja säröä soiton mukana. Vedä säädintä ylös tai sivulle. Tällöin se lukittuu käsisäätöön. Lukko tai kaksoisnapsautus vapauttaa sen. Pysäytä liike painamalla **Auto** ja käynnistä se uudelleen painamalla **Käsin**. Matto ja murtosointu seuraavat Soinnut-raitaa. Kokeile ”lisää äänimattoa ja kaikua” tai ”avaa filtteri 70 %”.
- **Mikseri → Soittimet** tarjoaa 260 sävelsoundia ja erilliset rumpuvalinnat. Valitse ensin raita. Hae esimerkiksi ”napakka basso” tai ”pehmeä sähköpiano”. Pieni kipinä merkitsee Astramanin suositusta. Kuuntele näyte kolmiosta tai ota ääni käyttöön nimestä. Näyte ja sen spektrogrammi eivät keskeytä esitystä. Näyte jää tallenteen ulkopuolelle.
- Kokeile paikallisesti ”yhdistä sähköpiano ja kello”, ”tee oma soundi bassolle” tai ”lisää leveät jouset”. Sävelsoittimen vaihto säilyttää nuotit ja tehosteet. Soittimen vaihto viimeisessä osassa jää toistamaan sitä.
- **Historia → Kuviot** sisältää tähden jokaisen version vieressä. Merkitse mieluisa versio ja valitse **Käytä ideaa**. Klikkaamalla yläreunan tähtilukua näet omat esikuvasi. Kokeile ”mitä opit tähdistä?”, ”ota idea tähdistä”, **Yllätä minut** tai **Improvisoi**. Paikallinen muunnelma pysyy nykyisen kappaleen tempossa. Tarkempi toiminta ja tietosuoja on kuvattu alla.
- Analyysi tehdään selaimessa. GPT-chatissa ja GPT-Livessä OpenAI saa nykyisen soittotilanteen lisäksi korkeintaan kolmen tähditetyn esikuvan musiikilliset yhteenvedot. Esikuvista ei liitetä mukaan nimiä, nuottirivejä tai äänitteitä. Aktiivisen kappaleen koodi ja keskustelu kuuluvat silti nykyiseen soittotilanteeseen. Tähden poistaminen jättää esikuvan pois tulevista yhteenvedoista. Jo lähetettyyn tietoon se ei vaikuta.
- **Tallenna** aloittaa stereoäänityksen ja tarvittaessa myös soiton. Painamalla punaista pysäytyspainiketta saat WAV-tiedoston. Musiikin pysäyttäminen jättää tallennuksen päälle. **Historia → Tallenteet** sisältää kuunneltavat otot ja lataukset. Oma mikrofonisi ei päädy niihin.
- **Vie WAV** tekee koko sovituksesta tai kahdeksan tahdin loopista erillisen musiikkitiedoston ilman puhetta.
- **Selostus** avaa puheäänen, tehosteet, esikuuntelun ja oman voimakkuussäätimen suoraan chatissa. **Puhe** kytkee selostuksen päälle. **Kaiku** toistaa puhetta tahdissa ja **Vocoder** seuraa tavuja syntikalla. Kokeile ”laula yö vaihtuu valoon”. Paikallinen roboääni toimii ilman API-kuluja. OpenAI-äänillä näytteen ja selostuksen teksti lähetetään maksulliseen APIin myös paikallistilassa. Saman äänen näyte samalla kielellä säilyy välilehden muistissa sivun lataamiseen asti.
- **Omalla koneella** valinta **Asetukset → OpenAI API -avain** näyttää avaimen tilan ja antaa lisätä tai vaihtaa oman OpenAI-avaimen. Valitse Astramanin nimen alta **Paikallinen → GPT-chat** vapaata keskustelua varten. **Yllätä minut** pyytää uutta muunnelmaa. Voit pyytää pidempää sovitusta erikseen. **Puhu** avaa GPT-Liven asetukset. Valitse puheluääni ennen yhteyden avaamista. Sekä GPT-chat että GPT-Live käyttävät maksullista APIa.
- **Asetukset → Keskustelutila → Chatin musiikkimalli** vaihtaa tekstichatin säveltäjän. **Asetukset → GPT-Live ja sanelu → Liven musiikkimalli** valitsee puhelun säveltäjän ennen soittoa. Valittavissa ovat Astra 6.3 ja edullisempi GPT-6 Luna. Puheäänellä ja säveltäjällä on omat valintansa. Myös puhelun aikana kirjoitetut vapaat toiveet menevät Livelle.
- **Hyräily ja taputus tähän puheluun** on Astran erillinen lisävalinta. Kun otat sen käyttöön, Astra saa sille ohjatun pyynnön mukana enintään 15 sekuntia viimeisimmän puheenvuorosi lopusta. Kokeile esimerkiksi ”Tee tästä bassorytmi” ja taputa oma rytmi saman puheenvuoron aikana. Asetus palautuu pois päältä puhelun jälkeen. Ääni ja mallin käyttö maksavat erikseen.

## Arrange a piece

Try "Arrange 32 bars", "A two minute house track", or "4 bars of intro, 8 bars of build, 4 bars of break, 12 bars of drop and 4 bars of outro". A duration is rounded to a whole four-beat bar. Forms have up to 12 sections and 128 bars. Longer requests are limited to that range. The local arranger uses the current patterns or a requested style. It adds rhythmic fills, changes the register, opens filters and creates an ending. A GPT arrangement can also include custom patterns per section. The browser plays the complete form from one request.

- Click a section to jump there at the next available bar. Repeat holds that section. The × button continues with the current pattern as a loop.
- The arrangement plays once by default. A chat, instrument or code edit to its final section keeps that section looping so you can hear the change. **Finish arrangement** releases it. **Play from start** returns to the first bar. After the piece ends, **Loop this section** immediately starts the last section again. Asking for the next section at the end wraps around to the first one.
- Track and code edits apply to the selected section. Tempo applies to the whole piece. Starting a new genre or using Improvise moves back to a loop. A temporary break leaves the arrangement for a loop.
- Local commands recognize disco, house, deep house, organic house, techno, trance, lo-fi, ambient, dub, garage, rock, trap and drum and bass. Choose GPT chat for more unusual requests.

## Finding and designing sounds

Open **Mixer → Instruments**. Select Bass, Chords, Lead or Drums. The small sparkle marks a recommendation. Search in English or Finnish. For example, try “short bass”, “warm electric piano”, “wide strings” or “kalimba”. Play previews without changing the music, the history or a recording. The small spectrogram follows only the preview. Time moves right, frequency rises vertically, and brighter pixels indicate stronger frequency bands. Click a name to change the instrument. A melodic sound change preserves the current notes and rhythm. Drums replace the sounds on their assigned track while retaining the rhythm.

Astraman synthesizes 32 instrument families in eight colors each, plus four classic waveforms, for 260 melodic presets. These are synthetic interpretations, including the acoustic instrument names. The six tracks also accept sounds from your local library. The picker ranks sounds using musical role, the requested character, note range, tempo, note density, what is already playing and starred examples. Ranking uses dry reference measurements. GPT receives three recommendations per melodic role with their attack, duration, spectral centroid, bass energy and stereo balance. GPT can also choose any other family or combine voices. The lookup is a musical heuristic. A preview is the best way to judge a particular choice.

- Ask for “blend an electric piano and bell”, “design a custom bass sound” or “add a bright flute”. Local mode supports short, direct requests. Complex instructions are best handled by GPT chat.
- In the editor try `.s("epiano")`, `.s("epiano_velvet")` or `.s("epiano_velvet__bell")`. The latter plays a quieter bell along with the main voice. A preset can take one secondary family. Use an uncolored family as the second layer. The four basic waveforms play on their own. Available suffixes are `velvet`, `snap`, `shine`, `hollow`, `wide`, `swell` and `motion`. Preview a sound to see its exact identifier.
- Use `bd` on kick. For the snare track use `sd cp rim ht mt lt cb` for snare, clap, rim, high to low toms and cowbell. On hats use `hh oh shaker tb rd cr` for closed or open hi-hat, shaker, tambourine, ride and crash.

## Bundled sounds

**Library → Samples** includes 393 locally served FLAC files. Use the source filter for Strudel selections from VCSL, Salamander Grand and Mridangam or Tidal recordings of the TR-808, fretless bass, bowed and plucked cello and ukulele. Try “808 drums”, “add a cello”, “add marimba” or “use fretless bass”. The browser decodes the clips needed for the score on demand. A mixed drum part such as `[hh hh oh hh]*4` can use both articulations of a kit. When a recording exists in several registers the instrument plays the nearest one for each note.

Of the bundled sounds, 326 are CC0. The automatic picker uses a subset that fits common roles and can leave a synth in place. The other 67 need credit and are selectable individually. Review [sources, changes and terms](public/banks/sources.html) and the [per-file manifest](public/banks/manifest.json) before sharing music that uses those sounds. Removing personal imports leaves these packs in place.

## Your sample and song library

Open **Library → Samples → Import folder**. To try the importer without finding a sample pack first, select the [Astraman-Kit](demo/Astraman-Kit) folder inside demo. It contains 24 original one-shots and two hi-hat loops. Filter by Solar, Glacier, Cinder or Dune and click **Pick sounds**.

Select the top-level folder once. The browser supplies its contents and [relative subfolder paths](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/webkitdirectory). The file button alongside it adds individual files. You can close Library and keep playing while the analysis runs. **Stop** leaves completed items in place. Select the folder again after changing its contents. Astraman recognizes byte-identical copies by a local content hash. It skips unrelated files, hidden paths, `node_modules` and macOS resource files.

- Play a preview with the triangle. **Use** puts the sound on its suggested track at the next bar, starting playback if necessary. Click **In use** to return to the built-in instrument. A preview is routed only to the monitor. Active samples are part of Record and Export WAV.
- Open a row to inspect the waveform, measured envelope, spectral balance and stereo width. Search by name, subfolder, pitch, tempo, role, or tone such as “punchy”, “wide” or “bright”. **Pick sounds** chooses compatible instruments from the filtered results. Clear the filters to use the whole collection. Correct the role, root note (C4, F#2, Bb3), loop mode or BPM if the estimate is off.
- **Auto-pick** starts enabled. It considers compatible sounds and reference ideas in new variations. “Use my samples” explicitly requests your sounds. “Change instruments” keeps the notes and swaps sounds. Recent choices are downranked within each role. Switching off Auto-pick leaves current assignments and manual choices intact. Starred patterns have their own opt-in.
- Melodic one-shots follow the notes of the part. Automatic matching considers tuning, rhythm, attack, duration and register. It avoids unpitched melodic shots and keeps melodic loops available for manual assignment. Drum loops close to the track tempo can be picked automatically. Loops use playback-rate synchronization, so changing tempo also changes their pitch. One-shots are usually the best choice for an editable bass line or chord progression.
- File decoding depends on the browser. The importer accepts WAV, AIFF, FLAC, MP3, Ogg, Opus, M4A, AAC, WebM and CAF extensions, up to 96 MiB each. Uncompressed AIFF has a local decoder fallback. A 24 kHz analysis pass uses the folder names, pitch and tempo hints, signal level, attack, estimated fundamental, rhythmic onsets, frequency distribution and stereo balance. Long tracks are sampled across up to 90 seconds of audio. The estimates can be wrong, especially on chords, syncopated loops and detuned sounds.

### Studying songs

**Library → Songs** includes [12 original Strudel pieces](src/bank/editions.ts) with 16–32 bar arrangements. Select the triangle to play a score from the beginning. **Use idea** adapts an aspect of the reference to the current music. “Try a library idea” lets Astraman choose. You can also import your own audio or Strudel text using **Import songs**. All audio imported here becomes a reference, even a short clip already used as a sample.

Filter the Songs tab by **Free Music Archive** for 70 sound profiles or **John Walsh** for 153 historical rhythm profiles. “Try an FMA idea” and “Try a Walsh idea” select a close match. The former adapts brightness, dynamics and effects using published FMA features for CC0 entries. The latter uses aggregate statistics from dance books printed around 1709 and 1740. Astraman writes a response in the current key and tempo. These two collections contain measurements only. The originals and credits are linked in the library.

During a general folder import, recordings longer than 32 seconds and non-loop recordings longer than eight seconds in a song folder such as `Songs` or `Mixdowns` become references. Audio references influence pulse, texture, width and effect levels. The library stores a summary and a coarse waveform, so this kind of entry has no play button.

### Strudel source library

Open **Library → Songs → Strudel**. The [offline catalogue](public/strudel/index.html) and [ZIP](public/strudel/Strudel-CC0.zip) include 28 CC0 sources by seven creators. Each [manifest entry](public/strudel/manifest.json) links the original code and license evidence and gives the exact byte count and SHA-256 digest. The sources are inert text. The archive excludes external recordings and sample packs. Those can have separate terms.

**Structures** shows 13 projects with timed changes. **Sketches** shows 15 further examples without a detected multi-part form. Search in English or Finnish by title, composer, instrument, bank, role or technique, for example `kalimba`, `tr909`, `dukk` or `delay`.

- Open **Nitricity** and click a column. The numbers are bar counts. A brighter block means a stronger presence or more overlapping layers in that role. The row below identifies the bar range and changes. Click a line number to read the source.
- **Tracks & FX** shows the original sounds, their nearest local instruments and the estimated bars in which each layer appears. Click an effect to jump to its use in the code. **Try** adapts a single layer. **Code** lets you copy or save the complete text.
- **Use sounds** preserves the rhythm of active parts and adds missing parts in the current key. **Effects only** keeps the instruments. **Apply structure** follows the entrances, contrasts and section lengths, using the current tempo and Astraman’s own arrangement engine. The resulting music can be edited, undone, saved, recorded and exported. Moving a programmed filter or level manually takes control of that parameter for the current section.
- Try “How is Discovery Squad structured?”, “Use the structure of Waves”, “Borrow the effects from Melanko” or “Ota Nitricityn rakenne”. The source link in the reply opens the project. Named actions also work with Auto-pick off. With Auto-pick on, style, instrumentation and tempo guide the choice of technique for new ideas.
- Ask “When does the saxophone enter in Nitrofonk?” to see the inferred bar ranges and the line in the original code. “Use its saxophone” adapts the sound to your current melody. “Use the delay on the kalimba in Sunbeams” changes that effect alone. Each local instrument is an approximation. For example, the saxophone uses a reed and brass combination.
- “Adapt the structure of Nitricity to 32 bars” also works with short follow-ups such as “Use the same structure in 16 bars” or “Show its code”. Resizing preserves two- or four-bar phrases when possible. A request shorter than the number of sections samples the form from start to finish.

The three recordings above use Nitricity, Nitrofonk and Sunbeams of Concrete Canopy in that order. To try the same starting point, enter `kick: s("bd*4").gain(0.86)` and `hats: s("[~ hh]*4").gain(0.36)` on separate lines, set the tempo and request the desired form length. The studio creates the harmony and note patterns locally. Only the arrangement cues, instruments and production techniques are taken from the studies.

You can bring in your own Strudel files up to 128 KiB each (`.strudel`, `.str`, `.std`, `.strdl`, `.js`, `.mjs`, `.txt`, and fenced JS or Strudel in `.md`). The built-in, validated Astraman grammar remains playable. For other scripts a bounded [static reader](src/bank/score-reader.ts) follows simple declarations, labels, helper returns, stacks, arrangements, gain curves and masks. It never evaluates scripts or follows sample URLs. The reader can miss dynamic constructs and may infer roles incorrectly. Where possible a simpler feature summary is available as a fallback. Only add material you have the right to use.

A Strudel cycle maps to one bar here. Independent cycles are shown over the longest detected window, which can be shorter than a full repeat. [The form reader](src/bank/score-form.ts) rounds fractional boundaries and reduces complex forms to at most 12 sections and 128 bars. It retains within-section changes in filter cutoff and layer strength. Astraman maps these to its six roles, available instruments and supported effects. A source synth, bank or effect can sound different from the local approximation. The original source itself is never played.

To rebuild the bundled feature index offline, run `npm run scores` with the reviewed files in `public/strudel`. Run `python3 tools/archive-scores.py` to update the static HTML and ZIP. The normal player needs no Python installation. The original creators and CC0 links are also listed in the [CSV](public/strudel/index.csv).

### Storage and privacy

IndexedDB stores local copies of playable samples and newly imported source texts, relative file names and analysis. Reimport a script from older releases once to add the missing source text. History keeps the sound IDs and mix settings. Removing an import leaves the original files on disk intact. Patterns use their fallback instruments when a sample is unavailable. Reimporting the same bytes restores the reference. Browser profile, site address and port matter. Clearing site data or running out of browser storage can affect the library. Keep your source files and export important takes.

Local import and analysis work without an OpenAI key. With **Auto-pick** on, GPT chat and GPT-Live can receive anonymous musical measurements for up to two compatible sample candidates per track and compact reference summaries, including one matching Strudel study. The latter uses a closed vocabulary of roles, waves, techniques, effect amounts, moving parameters and section statistics. These summaries condition a response at play time. Astraman resolves the selected slots locally. The library supplies no file names, paths, sample IDs, source scripts, images or audio to the model. The usual active score, sampled track roles, conversation and any words you type or speak still apply. Model weights remain unchanged.

## Live mixer

The opening beat leaves room to add layers. Ask for “more texture” or a style to build up the six tracks. A soft sustained stereo layer and syncopated arpeggio follow the chord notes. Both follow the Chords fader, mute and kick ducking. A sweep on the hats bus marks selected transitions. Try “more texture and echo”, “filter 60%”, “more drive” and “less reverb”.

**Auto** moves the six controls with the beat and arrangement. Texture and Arp set the two backing layers. Filter shapes melodic tracks. Space and Echo feed reverb and tempo-synced repeats. Drive adds parallel saturation. The movement is scheduled locally on the audio clock. GPT may choose their base settings. The live mixer shows the actual audio controls. Record captures your gestures, while Export WAV uses the saved settings and their programmed movement.

Drag upwards or right to increase a value. Hold Shift to fine-tune or use arrow keys. This locks only that knob. Click its lock, double-click the knob, or press Delete to release. **Auto** freezes the mix at its current position. **Manual** restarts movement and releases all locks.

The score's `// @mix` line and `.sample("u_…")` are Astraman extensions. An ID resolves in the current browser's library. The main instrument on the same line serves as a backup. These controls are specific to this studio and its restricted editor. See the [Strudel REPL](https://strudel.cc/technical-manual/repl/) and [sample documentation](https://strudel.cc/learn/samples/) for Strudel's own controls and sample loading.

## Starred patterns

Select a star in **History → Patterns** to opt a version into the example library. The star count filters to your examples and reveals short musical descriptions. **Use this idea** adapts a part to your current music. Restoring a version by clicking its name plays the saved score. Try “What did you learn from my starred patterns?”, “Try a starred idea”, **Surprise me** or **Improvise**. The first two text commands and the history button work locally. The GPT chat version of **Surprise me** can make one paid request.

The browser studies eight cycles of a loop or every bar of a saved arrangement. It measures rhythmic density, bass and kick alignment, chord sizes and lengths, offbeat onsets, ducking, timbres and contrasts between sections. Local variations use these features to generate fresh material in the current key. This is inference from selected references. There is no model training step.

GPT chat and GPT-Live receive summaries of up to three distinct starred examples closest in tempo to the current jam. The summary format excludes titles, note sequences, saved code, identifiers, audio and images. The active score and recent messages are sent as usual, including anything you actively restore or type into chat. Unstarring or deleting a version removes it from future summaries. It does not recall earlier requests or clear the current conversation. Recording and browsing the library do not send takes to the model.

## History, Record and Export

The sidebar button by the Astraman logo toggles **History**. At 1,200 pixels and wider, History sits next to the player. Narrower screens use a drawer from the left. The desktop layout, voice choices, speech level and language stay in this browser. The current tab and pattern search survive collapsing and reopening the sidebar.

**History → Patterns** keeps named versions for this browser, profile and local address. Drum fills and playback alone do not add copies. Dragging a fader groups consecutive changes. Click a version to play it. Open its three-dot menu to rename or delete it. During an arrangement **Save this loop** keeps a separate version. New session clears the chat and undo stack. Saved versions stay available.

**Record** captures the live stereo mix before monitor volume. It includes pattern edits, pauses, narration, effects, and received GPT-Live audio. The microphone is never connected to the recording bus. If the transport is stopped, Record starts it. Stopping music or a call does not end recording. Click the red stop square next to the recording clock to finish and download a 16-bit stereo WAV. The sample rate follows the browser audio device. Allow about 11.5 MB per minute at 48 kHz. Disk space, browser storage quota and WAV's 4 GiB limit apply. Half-second PCM blocks are committed to IndexedDB while recording. Older recordings stored as Blobs remain readable. A tab closing unexpectedly can lose the last block.

**History → Recordings** lists takes with duration and date. Click a row to listen. Open the three-dot menu to download or delete a take. Export your favorites before clearing site data or using a private window. Audio and patterns stay in the current browser. No cloud backup is included. Closing the page clears chat messages.

**Export WAV** renders the full programmed arrangement with 1.75 s of tail or an eight-bar loop. It uses 44.1 kHz stereo. It omits narration, mic, conversation, pauses and live transport moves.

## How Local plays

**Local** is a music engine in the browser. You can play and edit the music without running a language model. The same studio also accepts changes from GPT when you opt in.

1. [Start a jam](src/music/starters.ts) and you get a small randomized drum pattern. The [score](src/music/score.ts) keeps six parts together with the tempo, sounds, effects and controls. The mixer, code and chat all edit that same score.
2. [English and Finnish rules](src/music/commands.ts) recognize musical requests. For example, “more ducking” sets [a deeper dip on each kick](src/music/ducking.ts) for active melodic parts. With drums alone it first suggests adding a bass, a chord or a melody. It can change one parameter without replacing your arrangement.
3. For a longer request the [arranger](src/music/arrangement.ts) creates sections and variations. The [sound picker](src/bank/selection.ts) ranks candidates by the part, register, duration, spectral measurements and requested character. [Starred versions](src/music/examples.ts) can influence a variation. All this happens in the browser, without training new model weights.
4. [Validation](src/music/patterns.ts) checks changes against the supported grammar. [Strudel and Web Audio](src/music/engine.ts) turn the score into timed events, synths, samples and effects. The audio keeps running locally during a chat request. The web robot reads text using [eSpeak NG](NOTICE.md).

Local has a limited musical vocabulary. If it misses a nuanced request, try separate instructions like “add bass” and “more ducking”. GPT can interpret longer prose and propose score changes. Its proposals go through the same checks before you hear them.

## Your OpenAI key

Open **Settings → OpenAI** in the [web studio](https://astraman.framian.workers.dev/). Local music and the robot voice work without an account. For paid features choose either direct browser access or [Astraman Link](#astraman-link). The hosting account has no project key, shared billing or OpenAI proxy.

### Use a key in this tab

1. Enter a [restricted personal project key](https://platform.openai.com/api-keys). Choose **Use for this tab**. Opening the key starts a worker and checks the key format locally. It makes no OpenAI request.
2. Select **Use GPT chat**, **GPT-Live settings** or **Narration and voices**. OpenAI checks account access when you use a paid feature. API charges apply to your project. Monitor [usage](https://platform.openai.com/usage) and [pricing](https://developers.openai.com/api/docs/pricing/). Do not paste credentials in the chat or score.
3. **Disconnect OpenAI**, close the tab or reload to clear a temporary key. Reloading never reconnects automatically. A new tab has its own connection. No sign-in or installation is required by Astraman.

### Save an encrypted copy

Select **Save an encrypted copy in this browser** before using your key. Choose a unique, long password of at least 12 characters. After reloading, supply your password to unlock the key in one tab. A different temporary key can be used without overwriting the saved one.

- **Lock key** ends the current tab’s access, including an active call. **Forget saved key** deletes the encrypted copy in this browser profile and disconnects other open tabs using it. It does not revoke the key at OpenAI. Requests already sent may still be billed.
- If you lose your password, remove the saved copy and enter your project key again. Astraman cannot recover either secret. Clearing the site’s data also removes recordings, imports and history, so use the dedicated forget button to remove just the key.
- The [vault](src/voice/key-vault.ts) uses Web Crypto with PBKDF2-HMAC-SHA-256 (600,000 iterations), a random 16-byte salt, AES-256-GCM and a fresh 12-byte IV. The only persisted key record contains a format version, salt, IV and authenticated ciphertext. The password, plaintext key and derived encryption key are not saved by Astraman. Blocked storage leaves temporary use available.

### What the browser sends

The [dedicated worker](src/voice/openai.worker.ts) keeps the unlocked credential in memory. [Requests](src/voice/direct-request.ts) go directly to OpenAI over HTTPS. Chat uses Responses, and GPT-Live exchanges a WebRTC offer for an answer. Narration uses a Realtime client secret with a 30-second connection window. The project key never appears in the WebSocket URL or handshake. The studio does not send keys to its host, embed them in shareable code or include them in recordings. See [model and data choices](#choose-the-music-model).

**Browser risk.** [OpenAI recommends keeping API keys on a trusted server](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety). Encryption protects the saved copy at rest. Compromised page code, an extension or someone controlling your device could capture input or use your unlocked credential. Only enter your own restricted project key on a trusted device and site. Check your password manager settings. Revoke a suspected exposed key immediately. Use Link or the full local app to keep your key outside the web page.

## Astraman Link

Choose **Settings → OpenAI → Astraman Link** to keep your key on a server you control. Do not enter a key in the browser field when using Link. Both companion options work with the same GPT and narration controls.

### This computer

1. Install [Node.js 24.11 or newer](https://nodejs.org/). Download [Astraman Link](https://astraman.framian.workers.dev/astraman-link.zip) and unzip it. The [SHA-256 checksum](https://astraman.framian.workers.dev/astraman-link.sha256.txt) lets you check the download. You can also review [the source](server/link-node.ts) and run `npm ci` then `npm run link` from a checkout.
2. In the extracted folder, run `node astraman-link.cjs` in a terminal. The Mac and Windows launchers are `Start.command` and `Start.cmd`. Enter a personal project API key at the hidden terminal prompt. The helper holds the key in process memory and listens only on this computer.
3. Choose **This computer → Connect OpenAI**. Check that the approval window is at `http://127.0.0.1:5188`. Enter the **one-time code** from the terminal within ten minutes. Keep both windows open. Allow pop-ups from the studio if the browser blocks it.
4. Choose **Use GPT chat**, set up **GPT-Live** or pick a paid voice. To stop, use **Disconnect OpenAI** and close the helper with Ctrl+C if it is still running. Restart the helper for a new code.

### Personal Cloudflare Worker

1. [Create your own copy with Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/eerolag/astraman) using your own Cloudflare and Git accounts. Keep the Worker name `astraman-link`. Review the [configuration](cloudflare.config.ts) and [Worker code](server/link-worker.ts) before granting it secrets. Alternatively, in a clean checkout run `npm ci` and `npm run deploy:link` in your own Cloudflare account. The personal Worker serves the approval page and three music-related operations.
2. In that Worker's settings under **Variables and Secrets**, add two **Secret** values and deploy the changes. Set `ASTRAMAN_OPENAI_KEY` to your own restricted project API key. Set `ASTRAMAN_LINK_PASSWORD` to a separate, randomly generated password from your password manager. Use 32 or more printable ASCII characters without spaces, at least ten distinct characters and at most 160 characters. Never use your API key as this password. Keep both values out of the repository, build variables, URLs and logs.
3. In the studio select **Cloudflare**, enter only your own `https://astraman-link.YOUR-SUBDOMAIN.workers.dev` address, then choose **Connect OpenAI**. Check that the new window is on your own Worker before entering the Link password. Never use somebody else's Worker or approve a connection you did not initiate. Cloudflare usage may also incur charges.

### Access, costs and privacy

- Approval lets **one tab** request paid music, speech and calls for up to 30 minutes. Approve only a studio and companion you trust. Connecting alone makes no OpenAI request. Use a separate project, restrict permissions, monitor [usage](https://platform.openai.com/usage) and review [pricing](https://developers.openai.com/api/docs/pricing/). Revoke an exposed key immediately.
- [The approval window](server/link-page.ts) holds a time-limited authorization in memory. It communicates with [the selected studio tab](src/voice/link.ts) over a browser message channel. The studio receives results and a WebRTC session answer. Neither the OpenAI key nor the authorization token goes to the shared studio. The desktop helper forgets the key on exit. A personal Worker keeps its secrets in your account until you change or delete them.
- [GPT chat and calls](#choose-the-music-model) send musical context to OpenAI. Linked chat can include up to ten recent messages from the connection onwards. A call also sends microphone audio, and paid narration sends the text to read. Your current score can reflect edits from before connection. Review what you type, say and name. Local music and the robot voice work without Link.
- Closing the approval window, disconnecting, or reloading the studio ends the tab's access and closes any active call. Work already sent can still be billed. Connection limits are separate from the five-minute call limit. The private Worker accepts signed grants until expiry. Rotate its Link password to invalidate outstanding grants early.

## Local setup

Install Node.js 24.11 or newer and npm. Clone the repository, then start the app on loopback.

```sh
git clone https://github.com/eerolag/astraman.git
cd astraman
npm ci
npm run dev
```

Open [127.0.0.1:5187](http://127.0.0.1:5187/). On macOS you can also open [Astraman.command](Astraman.command) and keep Terminal open. The first launch installs the dependencies if needed. Start with **Local** to try the music engine without credentials. For the optional paid features choose **Settings → OpenAI API key** on your own local server. Keep that server private.

## Voice and OpenAI

The web studio uses an on-demand [eSpeak NG build](NOTICE.md) in a browser worker. It passes speech through the same volume, effect and recording controls as the desktop version. **Dictate** is available in browsers with speech recognition.

The following OpenAI options apply to the **local app** and the **connected web studio**. The dropdown under Astraman’s name selects **Local** or **GPT chat**. The **Narration** dropdown controls speech, effects, preview and voice volume. The same controls are in **Settings**. Click outside a dropdown or press Escape to close it.

Local mode works without an API account. On macOS the local server uses the system's English or Finnish Reed voice. If this fails, browser speech synthesis can use a network service and is outside the effects and recording bus. The vocoder shapes synth notes with the spoken syllables. **Talk → Dictate** uses the browser's speech recognition when available. It can send speech to the browser provider. Review the text before sending.

**Narration → Voice** enables commentary. Pick **Robot** or one of ten built-in OpenAI voices. **Preview voice** works even with commentary off. Only the fixed preview sentence is cached, once per voice and language until page reload. Changing effects reuses the dry preview. **Voice volume** controls narration, vocoder phrases and GPT-Live in the speakers and in Record. A muted voice leaves the beat at normal level. The main player volume controls monitoring of the whole mix.

OpenAI narration is optional and billable even in Local mode. The selected connection sends the spoken script and speech settings to [OpenAI Realtime](https://developers.openai.com/api/docs/guides/text-to-speech/) using `gpt-realtime-2.1-mini` for each new rendering. No microphone is needed for narration. The local voice is the default and serves as fallback if OpenAI speech fails. The ten voices are Marin, Cedar, Alloy, Ash, Ballad, Coral, Echo, Sage, Shimmer and Verse.

In the **full local app only**, **Settings → OpenAI API key** accepts an OpenAI key. This saves to the local server's ignored `.env.local` file with owner-only permissions. Existing keys are never sent back to the browser. Replacing a key requires an explicit checkbox and save. The settings form checks syntax. The service checks account access on use. You can also configure `OPENAI_API_KEY` in the server environment, in which case that value takes precedence and editing is disabled. The API server is designed for local personal use. Keep it bound to loopback. Never put a secret in chat, the live score or a client environment variable.

### Choose the music model

| In Settings | What it controls |
| --- | --- |
| Chat mode → Chat music model | The model that handles free-form GPT chat outside calls. |
| GPT-Live and dictation → Live music model | The model that handles musical tasks during your next call. |
| GPT-Live and dictation → GPT-Live voice | The voice you hear. Changing the music model leaves this alone. |

Choose [Astra 6.3](https://developers.openai.com/api/docs/models/gpt-6.3-astra) or [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna). The browser remembers each choice separately. A fresh install uses Luna. To make Astra the initial choice for both modes on your own computer, put `ASTRAMAN_COMPOSER=astra` in the ignored file `.env.music.local` at the project root and reload. Saved dropdown choices take priority. The key stays in the separate local key file.

The [request builder shared by both editions](server/assistant.ts) accepts only the aliases `astra` and `luna` and maps them to `gpt-6.3-astra` and `gpt-6-luna`. Both use low reasoning effort and the same validated score tool. Astra has higher token costs. Check [current rates](https://developers.openai.com/api/docs/pricing/) before switching. Local shortcuts, mixer controls and transport actions keep working locally.

**Local → GPT chat** sends the current score, player state and up to ten recent messages to the selected model. The public studio excludes messages from before the current connection. The model can propose track, instrument, sample, effect, tempo and arrangement changes. Astraman validates them before they play. If a proposal fails, supported requests and **Surprise me** can fall back to a local edit without a second paid chat call. Ambiguous changes leave the current music intact. Use a longer request to ask for a complete arrangement.

**Voice calls** use [GPT-Live delegation](https://developers.openai.com/api/docs/guides/live-delegation). GPT-Live handles conversation and sends musical requests to the selected Live music model. The same call handles typed messages during a conversation. A progress indicator follows delegation events. Change the Live music model between calls.

With Astra, **Humming and taps for this call** optionally adds up to 15 seconds of the latest microphone turn to each delegated request, including requests unrelated to humming. This may incur extra audio charges. This option starts off for each call. If you enable it, try saying “Turn this into a bass rhythm” and tap your own example in the same turn. The app does not stream the music bus to Astra.

Choose the [GPT-Live voice](https://developers.openai.com/api/reference/resources/live/methods/create/) separately before each call. The default is Cedar. **Talk → Start GPT-Live** requests microphone permission and establishes a WebRTC call with `gpt-live-1.2`. During a call OpenAI receives mic audio, typed requests and instrument state. The music output is not routed to the model. Wear headphones to reduce spill. Select **End** to hang up. Choosing a text mode also hangs up. Stopping music alone does not close the mic. Calls are capped locally at five minutes. Voice usage and the delegated model are billed separately. Review [pricing](https://developers.openai.com/api/docs/pricing) and [WebRTC initialization](https://developers.openai.com/api/docs/guides/voice-webrtc).

## Live code

[Strudel](https://strudel.cc/technical-manual/project-start/) provides `@strudel/core` and `@strudel/mini` for pattern timing and parsing, and `@strudel/draw` for piano rolls. Web Audio synthesizes the instruments locally. The score view highlights notes as they play. Press **Edit**, then ⌘/Ctrl + Enter to apply changes. The editor accepts a restricted data-only subset of the Strudel language. Invalid input leaves the last working pattern in place.

```js
setcpm(120 / 4)
kick: s("bd*4").gain(slider(0.9))._pianoroll()
snare: s("~ cp ~ cp").room(0.16).gain(0.62)
hats: s("[~ hh]*4").gain(0.46)._spectrum()
bass: note("a1 ~ a2 [~ e2] ~ g2 e2 ~").s("sawtooth")
  .lpf(slider(720, 100, 8000, 10))
  .acidenv(slider(0.3)).gain(0.69)._scope()
```

Drag a slider on a track line, or use arrow keys while focused. The waveform button toggles the inline controls. The expand button gives the score more room on larger screens. Choose `._pianoroll()`, `._scope()` or `._spectrum()` from the name above each visual. The piano roll uses Strudel pattern events. The other two views read audio from that track before the shared effects and master output. A silent track shows a flat line. Sliders and audio views are Astraman implementations of these controls in its restricted editor.

The editor accepts `slider(value)` or `slider(value, min, max, step)` inside an effect. Use 0–1 for levels and `acidenv`, or 80–18000 Hz for `lpf`. The gain and room/delay sends respond immediately. Other sound changes follow the next schedulable bar. The view and slider limits in the score survive saving and restoring a pattern. Arbitrary JavaScript and bus routing such as `.orbit()` are outside the editor.

Other tracks are `pad` and `lead`. Use `~` for rests, `[ ]` for groups, `< >` for alternation, `*` for repetition and commas for chords such as `[a3,c4,e4]`. Effects are `gain`, `room`, `delay`, `lpf`, `acidenv` and Astraman’s `duck`. On bass, pad or lead, add `.duck(0.55)` for a 55% dip on kick hits. The release follows tempo. The mixer fader and the separate narration dip retain their own settings. The live mix, recordings and WAV export use the same sidechain. Type “more ducking”, “less ducking”, “duck the pads 70%” or “remove ducking”. Exact ducking commands run locally in both text modes. Optional OpenAI speech remains billable.

## Instrument measurements

The catalogue ships with [reference measurements](src/music/measurements.ts). Each dry preset was rendered through the app’s own [offline audio engine](https://developer.mozilla.org/en-US/docs/Web/API/OfflineAudioContext) at 24 kHz with a 400 ms note and two seconds of observation. The probe is A1 for bass, A3 for chords and A4 for leads. The analysis uses a peak envelope in 4 ms blocks with [20% and 90% attack thresholds](https://essentia.upf.edu/reference/std_LogAttackTime.html). Duration ends at the final block above 2.5% of the peak. The [spectral centroid](https://librosa.org/doc/0.11.0/generated/librosa.feature.spectral_centroid.html) is computed over Hann-windowed FFT magnitudes. Other features include energy below 150 Hz, stereo side energy, peak and RMS level. These figures describe a reference note. The actual register, tempo, filter and effects affect what you hear.

After changing a synthesizer, run the development server and use `await (await import('/src/music/measure.ts')).saveBank()` in the local page's developer console. Replace `src/music/measurements.ts` with the download and run the checks below. Measuring uses an offline context and requires no OpenAI access. Playback applies a bounded level trim based on the untrimmed reference.

## Development

Use Node 24.11 or newer and npm. On a fresh checkout run `npm ci`, then `npm run dev`. Check the code and preview the local app with these commands.

```sh
npm run check
npm run build
npm start
```

Preview uses [127.0.0.1:4187](http://127.0.0.1:4187/), which has separate browser history from the dev server. Automated tests run without paid API calls. The API is registered only in local mode.

## Public build

Run the checks and build on your own machine. There is no GitHub Actions workflow or connected build service.

```sh
npm ci
npm run check
npm run check:link
npm run build:web
npm run preview:web
```

`npm run check:link` builds the private Worker in dry-run mode, verifies the secret declarations and tests chat, Live and voice against a mock OpenAI service in a local Workers runtime. It does not publish anything.

The [static preview](http://127.0.0.1:5190/) uses the public security policy. The build checks the public files for local endpoints and common credential patterns, verifies the sample catalogue and hashes the CC0 sources. Run `node tools/verify-public.mjs --index` before committing to inspect staged Git blobs as well. These checks complement manual review.

The preview supports direct keys. Link approvals work only from the production studio origin in [link-protocol.ts](src/voice/link-protocol.ts). If you run a fork, review and update that origin in both builds. The desktop ZIP and checksum are generated by [build-link.mjs](tools/build-link.mjs). No private configuration is needed to build them.

Publish only the **contents of dist-web/** from a clean directory as static assets at the origin root. Use [Cloudflare’s upload API](https://developers.cloudflare.com/workers/static-assets/direct-upload/), apply [the response headers](public/_headers) and return 404 for unknown paths. Check the target account and Worker name. The shared deployment needs **no server code, secrets or bindings**. The root `cloudflare.config.ts` and `npm run deploy:link` are exclusively for a personal Link Worker. Keep all dotenv files, the repository and the local studio build out of the public upload.

## License

[GNU AGPL v3 or later](LICENSE). The hosted app links to this source. See [NOTICE.md](NOTICE.md) for third-party software, sample licenses, study sources and the voice build instructions.
