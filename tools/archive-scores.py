"""Build the optional offline reference catalogue and ZIP. No network or audio."""
from pathlib import Path
from hashlib import sha256
from html import escape
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import csv
import json

root = Path(__file__).resolve().parents[1] / "public" / "strudel"
records = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
with (root / "index.csv").open("r", encoding="utf-8-sig", newline="") as stream:
    rows = list(csv.DictReader(stream))

assert [r["File"] for r in rows] == [r["file"] for r in records]
for row, original in zip(rows, records):
    assert original["license"] == "CC0-1.0"
    assert sha256((root / row["File"]).read_bytes()).hexdigest() == original["sha256"] == row["SHA-256"]

timed = [r for r in rows if r["Timing"] != "loop"]
loops = [r for r in rows if r["Timing"] == "loop"]
times = {"sequence": "Osien järjestys", "layers": "Eripituiset syklit",
         "masks": "Aikamaskit", "loop": "Kuvio"}

def card(row):
    r = {key: escape(value, quote=True) for key, value in row.items()}
    parts = r["Adapted section lengths"]
    bpm = f' · {r["BPM"]} BPM' if r["BPM"] else ""
    cycle = f' · {r["Cycles observed"]} sykliä' if parts else ""
    chart = ""
    if parts:
        widths = [int(n) for n in parts.split(" + ")]
        sections = "".join(f'<b style="flex:{n}">{n}</b>' for n in widths)
        chart = f'<div class="bars" aria-label="Osien kestot tahteina">{sections}</div>'
    return f"""
    <article>
      <header><div><h3><a href="{r['File']}">{r['Title']}</a></h3>
      <p class="credit">{r['Artist']} · {r['Style (estimated)']}{bpm}</p></div>
      <a class="save" download href="{r['File']}">.txt ↓</a></header>
      <p class="mode">{times[r['Timing']]}{cycle}</p>
      {chart}
      <dl><dt>Soundit</dt><dd>{r['Sounds']}</dd>
      <dt>Tekniikat</dt><dd>{r['Techniques']}</dd></dl>
      <footer><a href="{r['Source']}" rel="noreferrer">Alkuperäinen koodi ↗</a>
      <a href="{r['Rights']}" rel="noreferrer">CC0 ↗</a></footer>
    </article>"""

page = """<!doctype html>
<html lang="fi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>Strudel · Astraman</title>
  <style>
    :root{font:16px/1.6 system-ui,sans-serif;background:#111116;color:#f5f3f9;color-scheme:dark}
    body{margin:0 auto;max-width:65rem;padding:3rem 5vw 6rem}
    a{color:#d8baff;text-underline-offset:.2em}
    a:hover{color:#ffb284}
    nav,header,footer,.bars{display:flex;align-items:center;gap:1.15rem;flex-wrap:wrap}
    nav{margin:1.45rem 0 2.4rem}
    nav a,footer a{font-size:.875rem}
    h1,h2,h3{letter-spacing:-.03em;line-height:1.13}
    h1{font-size:clamp(2rem,6.1vw,4.2rem);margin:.35em 0}
    h2{margin:2.5rem 0 1.2rem;font-size:1.65rem}
    h3{margin:0 0 .4rem;font-size:1.24rem}
    h3 a{color:inherit;text-decoration:none}
    strong,.mode{color:#ffac7c}
    p{margin:.5rem 0;max-width:49rem;color:#c9c8d1}
    section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,25rem),1fr));gap:1rem}
    article{display:flex;flex-direction:column;background:#1b1b23;border:1px solid #353441;border-radius:.9rem;min-width:0;padding:1.3rem}
    header{justify-content:space-between;align-items:flex-start;gap:.45rem}
    .save{background:#332943;border-radius:.45rem;padding:.27rem .66rem;text-decoration:none}
    .credit,.mode,.save{font-size:.85rem}
    .credit{margin:0}
    .mode{margin:.7rem 0}
    dl{font-size:.855rem;color:#c8c6d3;margin:.35rem 0 1.35rem}
    dt{color:#f3f2f7;font-weight:650}
    dd{margin:0;overflow-wrap:anywhere}
    dt+dd+dt{margin-top:.6rem}
    footer{margin-top:auto;border-top:1px solid #363640;padding-top:.7rem}
    .bars{gap:3px;flex-wrap:nowrap;overflow-x:auto;margin-bottom:.6rem}
    b{min-width:1.17rem;text-align:center;padding:3px 0;color:#181720;background:#b49cd7;border-radius:.24rem;font:600 .72rem/1.5 monospace}
    b:nth-child(3n){background:#f9a570}
    b:nth-child(3n+1){background:#90c7bb}
  </style>
</head>
<body>
<strong>Astraman &nbsp; / &nbsp; CC0</strong>
<h1>Strudel-koodikirjasto</h1>
<p>Valitse kappaleen nimi nähdäksesi alkuperäisen koodin tekstitiedostona. Avaa Astramanissa <em>Kirjasto → Biisit → Strudel</em>, jos haluat tutkia raitoja, vaihtaa soundeja tai kokeilla rakennetta omassa jamissasi.</p>
""" + f"""
<nav><a href="#form">Rakenteet · {len(timed)}</a><a href="#loops">Kuviot · {len(loops)}</a>
<a href="index.csv">Taulukko</a><a href="manifest.json">Lähdetiedot</a><a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</a></nav>
<p>Soundit ja tekniikat on tunnistettu koodista. Tyylit ja raitojen roolit ovat arvioita. Palkit näyttävät Astramanin sovitusosien pituudet kokonaisina tahteina. Rinnakkain toistuvissa kuvioissa tarkastelu päättyy pisimmän tunnistetun jakson loppuun.</p>
<p>Alkuperäisten teosten tekijät ja käyttöehdot löytyvät kunkin lähteen kohdalta. Kokoelma sisältää lähdetekstit. Koodin mahdollisesti kutsumilla sampleilla, ohjelmistoilla ja äänitteillä on omat käyttöehtonsa.</p>
<h2 id="form">Rakenteet</h2>
<section>{''.join(map(card, timed))}</section>
<h2 id="loops">Kuviot</h2>
<section>{''.join(map(card, loops))}</section>
</body></html>
"""
(root / "index.html").write_text(page, encoding="utf-8")
files = ["index.html", "index.csv", "manifest.json", "README.txt"] + [r["file"] for r in records]
bundle = root / "Strudel-CC0.zip"
with ZipFile(bundle, "w") as archive:
    for name in files:
        assert Path(name).name == name
        info = ZipInfo("Astraman-Strudel/" + name)
        info.external_attr = 0o100644 << 16
        archive.writestr(info, (root / name).read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)

with ZipFile(bundle) as archive:
    assert archive.testzip() is None
    for name in files:
        assert (root / name).read_bytes() == archive.read("Astraman-Strudel/" + name)
print(f"Verified {len(records)} originals with offline HTML, CSV and manifest.")
