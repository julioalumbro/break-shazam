"""Builds docs/writeup.pdf, the two-page project write-up.

Usage (from the project folder):  python -I docs/writeup.py
Needs reportlab. Numbers in the text come from the repo's data files where possible;
fill in DEMO_URL, REPO_URL, and INSPIRATION below before submitting.
"""

import json
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Image, KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

# ---- Fill these in -------------------------------------------------------------------
TEAM = "Benjamin Li, Matthew Chin, Julio Gabriel Alumbro"
GROUP = "31"
DEMO_URL = "https://julioalumbro.github.io/break-shazam/"
REPO_URL = "https://github.com/julioalumbro/break-shazam"
INSPIRATION = "Avery Wang's 2003 Shazam paper and explorable explorations by Bret Victor"
# ---------------------------------------------------------------------------------------

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "writeup.pdf"
catalog = json.loads((ROOT / "data" / "catalog.json").read_text(encoding="utf-8"))
robust = json.loads((ROOT / "data" / "robustness.json").read_text(encoding="utf-8"))
noise = {d["snrDb"]: d["recognized"] for d in robust["noise"]}
speed = {d["rate"]: d["recognized"] for d in robust["speed"]}
fingerprint_bytes = (ROOT / "data" / "fingerprints.bin").stat().st_size
fingerprint_count = (fingerprint_bytes - 32) // 6
audio_mb = sum(p.stat().st_size for p in (ROOT / "audio").glob("*.mp3")) / 1e6

# Arial covers the symbols we use (x, en dash, plus-minus); the built-in Helvetica doesn't.
FONTS = next(d for d in (Path("C:/Windows/Fonts"), Path("/System/Library/Fonts/Supplemental")) if d.exists())
FILES = {"Body": ("arial.ttf", "Arial.ttf"), "Body-Bold": ("arialbd.ttf", "Arial Bold.ttf"),
         "Body-Italic": ("ariali.ttf", "Arial Italic.ttf")}
for name, candidates in FILES.items():
    pdfmetrics.registerFont(TTFont(name, str(next(FONTS / c for c in candidates if (FONTS / c).exists()))))
pdfmetrics.registerFontFamily("Body", normal="Body", bold="Body-Bold", italic="Body-Italic", boldItalic="Body-Bold")

INK = colors.HexColor("#191919")
MUTED = colors.HexColor("#666666")
RULE = colors.HexColor("#c2c2c2")
ACCENT = colors.HexColor("#1b64be")

body = ParagraphStyle("body", fontName="Body", fontSize=9.5, leading=12.5, textColor=INK, spaceAfter=5)
small = ParagraphStyle("small", parent=body, fontSize=8, leading=10, textColor=MUTED, spaceAfter=2)
cell = ParagraphStyle("cell", parent=body, fontSize=8, leading=10, spaceAfter=0)
cell_head = ParagraphStyle("cellhead", parent=cell, fontName="Body-Bold")
code = ParagraphStyle("code", parent=cell, fontName="Courier", fontSize=7.5)
title = ParagraphStyle("title", parent=body, fontName="Body-Bold", fontSize=17, leading=20, spaceAfter=1)
subtitle = ParagraphStyle("subtitle", parent=body, fontSize=10.5, leading=13, textColor=MUTED, spaceAfter=6)
h1 = ParagraphStyle("h1", parent=body, fontName="Body-Bold", fontSize=11.5, leading=14, spaceBefore=6, spaceAfter=3, textColor=ACCENT, keepWithNext=1)
h2 = ParagraphStyle("h2", parent=body, fontName="Body-Bold", fontSize=9.5, leading=12, spaceBefore=3, spaceAfter=2, keepWithNext=1)
step = ParagraphStyle("step", parent=body, leftIndent=11, firstLineIndent=-11, spaceAfter=2.5)


def todo(text):
    """Highlights a value that still needs filling in."""
    return f'<font color="#b3261e"><b>{text}</b></font>' if text.startswith("[") else text


def table(rows, widths, header=True, mono_cols=()):
    data = []
    for r, row in enumerate(rows):
        data.append([Paragraph(str(v), cell_head if header and r == 0 else (code if c in mono_cols else cell))
                     for c, v in enumerate(row)])
    t = Table(data, colWidths=widths, repeatRows=1 if header else 0)
    commands = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, RULE),
        ("TOPPADDING", (0, 0), (-1, -1), 1.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 3),
        ("RIGHTPADDING", (0, 0), (-1, -1), 3),
    ]
    if header:
        commands.append(("LINEBELOW", (0, 0), (-1, 0), 0.8, INK))
    t.setStyle(TableStyle(commands))
    return t


story = []
P = lambda text, style=body: story.append(Paragraph(text, style))
gap = lambda h=4: story.append(Spacer(1, h))
pct = lambda v: f"{v:g}%"

# ---- Title block -------------------------------------------------------------------
P("Break Shazam", title)
P("An interactive explainer of how audio fingerprinting recognizes a song, and how to fool it", subtitle)
def url(text):
    """A clickable link, or a highlighted placeholder if the URL isn't known yet."""
    return todo(text) if text.startswith("[") else f'<link href="{text}" color="#1b64be">{text}</link>'


story.append(table([
    ["Team", todo(TEAM), "Group", todo(GROUP)],
    ["Live demo", url(DEMO_URL), "Code repository", url(REPO_URL)],
], [0.75 * inch, 2.75 * inch, 0.95 * inch, 2.55 * inch], header=False))

# ---- Problem -----------------------------------------------------------------------
P("The visualization problem", h1)
P("A phone can name a song from a few seconds of audio recorded in a noisy bar. This feels like magic and is hard to "
  "explain in words: the method (Wang, 2003) turns sound into a spectrogram, keeps a few hundred of its loudest points "
  "(\u201cstars\u201d), pairs them into numeric fingerprints, and finds the song whose fingerprints agree on one time offset. "
  "Each step is a change of representation, so a reader who can't see the representations has nothing to hold on to. "
  "Our audience is curious non-specialists, such as students who use music apps, with no signal-processing background.")
P("Our goal is for readers to understand <i>why</i> the method works and where it breaks by attacking it themselves. "
  "Five linked, interactive steps let them see a song as a spectrogram, watch it reduce to stars, damage it with noise or by "
  "painting over it, watch the matcher vote across 200 real songs, and discover that a 1% speed change, which a listener barely "
  "notices, defeats it. The same idea underlies music recognition and copyright detection, so seeing what it can and "
  "can't survive helps people judge these systems instead of treating them as a black box.")

# ---- Dataset -----------------------------------------------------------------------
P("Dataset", h1)
P("Sources", h2)
P("All music and metadata come from <b>FMA: A Dataset for Music Analysis</b> (Defferrard, Benzi, Vandergheynst, and "
  "Bresson, ISMIR 2017; github.com/mdeff/fma), built from the Free Music Archive. We used <b>tracks.csv</b> (metadata for "
  "106,574 tracks: title, artist, album, genre, license, subset), <b>raw_tracks.csv</b> (track page and license URLs, for "
  "credits), and <b>fma_small.zip</b> (8,000 thirty-second MP3 clips, 1,000 in each of 8 genres; 7.7 GB). The metadata is "
  "CC BY 4.0; each song keeps its artist's license (in our catalog: 110 CC BY-NC-SA, 45 CC BY, 29 CC BY-NC, 13 CC BY-SA, "
  "3 public domain or CC0), and every playable song is credited on the page.")

P("Transformations", h2)
steps = [
    "<b>Select 200 songs</b> (scripts/build_catalog.py). From FMA's 8,000-song \u201csmall\u201d subset we dropped licenses with a "
    "NoDerivatives clause (the page edits the audio) or unclear terms, leaving 5,188, then drew 25 per genre with a fixed seed, "
    "at most one per artist per genre. Every clip had to decode as a full 30 s; one 1.6 s clip was replaced.",
    "<b>Download only those clips.</b> HTTP range requests read the 200 MP3s (about 195 MB) out of the 7.7 GB archive, "
    "verifying the zip's checksums.",
    "<b>Fingerprint every song</b> (js/engine, run by scripts/build-fingerprints.mjs). Decode to mono at 11,025 Hz; compute a "
    "spectrogram (1,024-sample windows, 512-sample hop: 646 frames \u00d7 512 bins); keep stars, points louder than everything "
    "within \u00b10.37 s and \u00b1130 Hz (at most 15 per second); pair each star with the next 5 within 2.9 s; pack each pair's two "
    "frequencies and time gap into a 24-bit hash.",
    "<b>Choose 12 playable songs</b> (scripts/rank-songs.mjs, make-playable.mjs). We ranked songs by recognition under heavy "
    "noise, picked 1\u20132 per genre that passed all 8 tests, listened to them, and re-encoded them at 128 kbps.",
    "<b>Measure robustness</b> (scripts/robustness.mjs). Two 5-second clips per song (400 total) matched under 8 noise levels and "
    "27 speeds. \u201cRecognized\u201d means the right song ranks first with more than 5 agreeing votes and twice the runner-up. "
    "Across 1,000 test clips, a wrong song never got more than 5 by chance.",
]
for i, s in enumerate(steps, 1):
    P(f"{i}. {s}", step)

P("Size and schema", h2)
story.append(table([
    ["File", "Size", "Schema"],
    ["data/catalog.json", "200 records, 88 KB", "id (FMA track ID), title, artist, album, genre (8 values), license, url, "
     "license_url, seconds, playable (true for 12)"],
    ["data/fingerprints.bin", f"{fingerprint_count:,} entries, {fingerprint_bytes / 1e6:.2f} MB",
     "32-byte header, then per entry: key (uint32 = hash \u00d7 256 + song index, sorted for binary search) and time "
     "(uint16, the anchor's frame)"],
    ["data/song-ranking.csv", "200 rows", "id, genre, title, artist, passed_0db, passed_minus5db (of 4 clips), clean_lead, loudness_db"],
    ["data/robustness.json", "35 points", "noise: [{snrDb, recognized}], speed: [{rate, recognized}], method, clips"],
    ["audio/*.mp3", f"12 files, {audio_mb:.1f} MB", "30 s, 128 kbps; file name = FMA track ID"],
], [1.25 * inch, 1.25 * inch, 4.5 * inch]))

P("Sample data items", h2)
samples = [s for s in catalog if s["id"] in (56798, 27975, 114411)]
story.append(table(
    [["catalog.json: id", "title", "artist", "genre", "license", "playable"]]
    + [[s["id"], s["title"], s["artist"], s["genre"], s["license"], str(s["playable"]).lower()] for s in samples],
    [1.0 * inch, 1.25 * inch, 1.45 * inch, 0.8 * inch, 1.85 * inch, 0.65 * inch]))
gap()
story.append(table([
    ["fingerprints.bin: hash", "anchor", "target", "gap", "at", "song"],
    ["0x2a5b4a", "904 Hz", "3,930 Hz", "0.46 s", "16.30 s", "Savage Customs \u2013 Emperors of Blefuscu"],
    ["0x5618c6", "1,852 Hz", "1,066 Hz", "0.28 s", "4.18 s", "\u00ae o c k e t s \u2013 Shy Kids"],
    ["0x8b4d89", "2,993 Hz", "3,338 Hz", "0.42 s", "8.59 s", "Spell \u2013 Rolemusic"],
], [1.25 * inch, 0.65 * inch, 0.65 * inch, 0.5 * inch, 0.6 * inch, 3.35 * inch], mono_cols=(0,)))
gap()
story.append(table([
    ["robustness.json: condition", "recognized", "condition", "recognized"],
    ["No change", pct(speed[1.0]), "0.5% faster", pct(speed[1.005])],
    ["Noise as loud as the music", pct(noise[0]), "1% faster", pct(speed[1.01])],
    ["Noise 5 dB louder than the music", pct(noise[-5]), "2% faster", pct(speed[1.02])],
], [2.3 * inch, 1.0 * inch, 2.7 * inch, 1.0 * inch]))

# ---- Figure ----------------------------------------------------------------------------
FIGURE = ROOT / "docs" / "figures" / "match.png"
FIGURE_WIDTH = 5.2 * inch
from PIL import Image as PILImage
with PILImage.open(FIGURE) as im:
    fw, fh = im.size
gap(8)
story.append(KeepTogether([
    Image(str(FIGURE), width=FIGURE_WIDTH, height=FIGURE_WIDTH * fh / fw),
    Spacer(1, 3),
    Paragraph("Figure 1. \u201cWatch the match\u201d: the matcher hears the last 5 seconds of the playing song. Left: the top 5 "
              "of 200 songs. Right: each matching fingerprint as (time in clip, time in song); the right song's matches line up "
              "on a diagonal (amber), which becomes one tall spike of votes for one start time.", small),
]))

# ---- Acknowledgements --------------------------------------------------------------
P("Acknowledgements", h1)
P("Data: Defferrard et al., \u201cFMA: A Dataset for Music Analysis,\u201d ISMIR 2017; the Free Music Archive and every song's "
  "artist. Algorithm: A. Wang, \u201cAn Industrial-Strength Audio Search Algorithm,\u201d ISMIR 2003. Charts: D3.js. "
  "Inspiration: " + todo(INSPIRATION) + ". A student project, not affiliated with Shazam or Apple.")


def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Body", 7.5)
    canvas.setFillColor(MUTED)
    canvas.drawRightString(letter[0] - 0.75 * inch, 0.45 * inch, f"Break Shazam \u00b7 Group {GROUP} \u00b7 {doc.page}")
    canvas.restoreState()


doc = SimpleDocTemplate(str(OUT), pagesize=letter, leftMargin=0.75 * inch, rightMargin=0.75 * inch,
                        topMargin=0.6 * inch, bottomMargin=0.7 * inch, title="Break Shazam", author=TEAM)
doc.build(story, onFirstPage=footer, onLaterPages=footer)
print(f"wrote {OUT.relative_to(ROOT)}")
