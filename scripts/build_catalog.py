"""Choose the 200-song catalog from FMA and download only those clips.

Usage (from the project folder):
    python -I scripts/build_catalog.py PATH/TO/fma_metadata.zip

Reads track metadata from the zip, picks 25 songs per genre from the FMA "small"
subset, then pulls just those MP3s out of the 7.7 GB fma_small.zip with HTTP range
requests (about 100 MB instead of 7.7 GB). Each clip must decode as a full 30 s
MP3 (checked with ffprobe); a song that fails is replaced by the next candidate.

Outputs:
    data/raw/clips/<id>.mp3   downloaded clips (ignored by git)
    data/catalog.json         the catalog, with credits and licenses

Needs only the Python standard library, plus ffprobe (part of ffmpeg) on PATH.
"""

import csv
import io
import json
import random
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

AUDIO_ZIP_URL = "https://os.unil.cloud.switch.ch/fma/fma_small.zip"
PER_GENRE = 25
SEED = 2026  # fixed, so the same catalog comes out every run
MIN_SECONDS = 29.5  # FMA lists some clips as 30 s that are shorter

ROOT = Path(__file__).resolve().parent.parent
CLIPS_DIR = ROOT / "data" / "raw" / "clips"
CATALOG_PATH = ROOT / "data" / "catalog.json"


def allows_changes(license_title: str) -> bool:
    """True if the license lets us edit the audio (no NoDerivatives clause)."""
    t = license_title.lower()
    if not t or "music sharing" in t or "sampling plus" in t:
        return False  # "Music Sharing" is FMA's name for BY-NC-ND; Sampling Plus is unclear
    if "no deriv" in t or "noderiv" in t:
        return False
    return "attribution" in t or "cc0" in t or "public domain" in t


def read_csv(zf: zipfile.ZipFile, name: str):
    return csv.reader(io.TextIOWrapper(zf.open(name), encoding="utf-8", newline=""))


def load_candidates(metadata_zip: Path) -> dict[str, list[dict]]:
    """Songs in the small subset with a license that allows changes, grouped by genre."""
    with zipfile.ZipFile(metadata_zip) as zf:
        # tracks.csv has a three-row header: group, field, and a blank row for track_id.
        rows = read_csv(zf, "fma_metadata/tracks.csv")
        top, field = next(rows), next(rows)
        next(rows)
        col = {f"{a}.{b}": i for i, (a, b) in enumerate(zip(top, field))}

        songs = {}
        for r in rows:
            if r[col["set.subset"]] == "small" and allows_changes(r[col["track.license"]]):
                songs[r[0]] = {
                    "id": int(r[0]),
                    "title": r[col["track.title"]],
                    "artist": r[col["artist.name"]],
                    "album": r[col["album.title"]],
                    "genre": r[col["track.genre_top"]],
                    "license": r[col["track.license"]],
                }

        # raw_tracks.csv holds the links we need for credits.
        links = csv.DictReader(io.TextIOWrapper(
            zf.open("fma_metadata/raw_tracks.csv"), encoding="utf-8", newline=""))
        for r in links:
            song = songs.get(r["track_id"])
            if song:
                song["url"] = r["track_url"]
                song["license_url"] = r["license_url"]

    by_genre: dict[str, list[dict]] = {}
    for song in sorted(songs.values(), key=lambda s: s["id"]):
        by_genre.setdefault(song["genre"], []).append(song)
    return by_genre


class RemoteFile(io.RawIOBase):
    """A read-only, seekable file over HTTP, so zipfile can read a remote archive."""

    def __init__(self, url: str):
        self.url, self.pos = url, 0
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=60) as r:
            self.size = int(r.headers["Content-Length"])

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, offset, whence=io.SEEK_SET):
        base = {io.SEEK_SET: 0, io.SEEK_CUR: self.pos, io.SEEK_END: self.size}[whence]
        self.pos = base + offset
        return self.pos

    def readinto(self, buffer):
        if self.pos >= self.size or len(buffer) == 0:
            return 0
        end = min(self.pos + len(buffer), self.size) - 1
        req = urllib.request.Request(self.url, headers={"Range": f"bytes={self.pos}-{end}"})
        with urllib.request.urlopen(req, timeout=120) as r:
            if r.status != 206:
                raise IOError(f"server ignored the range request (HTTP {r.status})")
            data = r.read()
        buffer[: len(data)] = data
        self.pos += len(data)
        return len(data)


def clip_seconds(path: Path) -> float:
    """Length of an MP3 in seconds, or 0 if ffprobe can't decode it."""
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True)
    try:
        return float(out.stdout.strip())
    except ValueError:
        return 0.0


def fetch_clip(archive: zipfile.ZipFile, song_id: int) -> Path:
    """Copy one clip out of the remote archive; zipfile checks its CRC while reading."""
    path = CLIPS_DIR / f"{song_id:06d}.mp3"
    if not path.exists():
        data = archive.read(f"fma_small/{song_id // 1000:03d}/{song_id:06d}.mp3")
        path.write_bytes(data)
    return path


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    by_genre = load_candidates(Path(sys.argv[1]))
    CLIPS_DIR.mkdir(parents=True, exist_ok=True)

    rng = random.Random(SEED)
    archive = zipfile.ZipFile(io.BufferedReader(RemoteFile(AUDIO_ZIP_URL), buffer_size=1 << 20))

    catalog, rejected = [], []
    for genre in sorted(by_genre):
        candidates = by_genre[genre][:]
        rng.shuffle(candidates)
        picked, artists = [], set()
        for song in candidates:
            if len(picked) == PER_GENRE:
                break
            if song["artist"] in artists:
                continue  # one song per artist per genre, for variety
            path = fetch_clip(archive, song["id"])
            seconds = clip_seconds(path)
            if seconds < MIN_SECONDS:
                rejected.append((song["id"], round(seconds, 1)))
                path.unlink()
                continue
            artists.add(song["artist"])
            picked.append({**song, "seconds": round(seconds, 2), "playable": False})
        print(f"{genre}: {len(picked)} songs from {len(by_genre[genre])} candidates", flush=True)
        if len(picked) < PER_GENRE:
            sys.exit(f"not enough usable songs in {genre}")
        catalog.extend(picked)

    catalog.sort(key=lambda s: (s["genre"], s["id"]))
    CATALOG_PATH.write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {len(catalog)} songs to {CATALOG_PATH.relative_to(ROOT)}")
    print(f"replaced {len(rejected)} short or broken clips: {rejected}")


if __name__ == "__main__":
    main()
