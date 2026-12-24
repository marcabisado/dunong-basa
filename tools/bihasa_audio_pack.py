#!/usr/bin/env python3
"""Turn the clips made by bihasa_audio.py into the small files the app plays. Needs ffmpeg.

    python3 tools/bihasa_audio_pack.py 1        lessons of month 1  -> bihasa/audio/month-01.js
    python3 tools/bihasa_audio_pack.py fil-1    the Filipino stories of month 1  -> bihasa/audio/month-01-fil.js
    python3 tools/bihasa_audio_pack.py common   instructions and placement words, for every month -> bihasa/audio/clips.js

It reads the clips from tools/audio/out, and writes the sound to bihasa/audio/en and fil, one file per clip, named by the clip's
hash. Clips packed earlier are kept, so tools/audio/out can be deleted after packing. Whatever has no clip yet is listed; the
phone's own voice says it. Voices, speeds and the common lines are in tools/audio/voices.json.
After packing, run tools/bihasa_files.py and bump CACHE in sw.js.
"""
import json, pathlib, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

import bihasa_audio as audio

here = pathlib.Path(__file__).resolve().parent / "audio"
app = here.parent.parent / "bihasa"
START = "(BIHASA.clips.packs=BIHASA.clips.packs||[]).push("
NOTE = """/* Recorded audio, written by tools/bihasa_audio_pack.py. Do not edit by hand.
   stories: for each speed, the clip and when each word starts, in seconds. en, fil: the exact text -> its clip.
   mix: the Filipino words that English stories use.
   sum: a checksum of the story text; when the text changes, the clip is no longer used. bytes: the size of all these clips. */
"""


def ffmpeg(*args):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-y", *map(str, args)], capture_output=True, text=True)
    if r.returncode:
        sys.exit("ffmpeg failed:\n" + r.stderr[-600:])
    return r.stderr


def checksum(text):
    """The same sum is worked out in bihasa/audio.js, on UTF-16 units."""
    h, raw = 5381, text.encode("utf-16-le")
    for i in range(0, len(raw), 2):
        h = (h * 33 + raw[i] + raw[i + 1] * 256) % 2**32
    return h


def encode(source, target, story):
    """Small mono MP3 at an even loudness. Silence is trimmed from words and lines, never from stories, whose word times must stay true."""
    trim = "" if story else ("silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.04,areverse,"
                             "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.12,areverse,")
    heard = ffmpeg("-i", source, "-af", trim + "volumedetect", "-f", "null", "-")
    mean, peak = (float(re.search(k + r"_volume: (-?[\d.]+) dB", heard)[1]) for k in ("mean", "max"))
    target.parent.mkdir(parents=True, exist_ok=True)
    ffmpeg("-i", source, "-af", f"{trim}volume={min(-19 - mean, -1.5 - peak):.1f}dB", "-map_metadata", "-1",
           "-ac", 1, "-ar", 24000, "-b:a", "40k", target)


def pack(which):
    setup = json.loads((here / "voices.json").read_text(encoding="utf-8"))
    english, filipino, page = audio.load_content(app)
    common = which == "common"
    fil = which.startswith("fil-")
    month = 0 if common else int(which.removeprefix("fil-"))
    stories = filipino if fil else english
    run = {**setup, "words": setup["common_words"], "lines": setup["common_lines"]} if common else \
          {**setup, "lessons_fil" if fil else "lessons": [n for n in range(month * 4 - 3, month * 4 + 1) if (n, "binhi") in stories]}
    target = app / "audio" / ("clips.js" if common else f"month-{month:02}{'-fil' if fil else ''}.js")

    index = here / "out/manifest.json"
    made = json.loads(index.read_text(encoding="utf-8")) if index.exists() else {}
    before = target.read_text(encoding="utf-8") if target.exists() else ""
    old = json.loads(before.split(START)[1].rsplit(");", 1)[0]) if START in before else {"stories": []}
    times = {clip: w for s in old["stories"] for clip, w in s["speeds"].values()}

    out, jobs, files, missing = {"month": month, **({"set": "fil"} if fil else {}), "bytes": 0, "stories": [], "en": {}, "fil": {}, "mix": []}, [], set(), []
    by_story = {}
    for clip in audio.plan(run, here, english, filipino, page):
        name, file, story = clip["id"], app / "audio" / clip["lang"] / (clip["id"] + ".mp3"), clip["kind"] == "story"
        if not file.exists():
            if name not in made:
                if clip["text"].lower() not in setup["common_words"]:
                    missing.append(clip)
                continue
            jobs.append((here / "out" / made[name]["f"], file, story))
        files.add(file)
        if story:
            _, n, level = clip["label"].split()
            entry = by_story.setdefault((int(n), level), {"n": int(n), "lv": level, "sum": checksum(clip["text"]), "speeds": {}})
            entry["speeds"][clip["speed"]] = [name, made[name]["w"] if name in made else times[name]]
        else:
            out[clip["lang"]][clip["text"]] = name
            if not fil and clip["text"] in setup["filipino_words"]:
                out["mix"].append(clip["text"])
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda job: encode(*job), jobs))
    out["stories"] = list(by_story.values())
    out["bytes"] = sum(f.stat().st_size for f in files)
    target.write_text(NOTE + START + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ");\n", encoding="utf-8")
    used = "".join(f.read_text(encoding="utf-8") for f in (app / "audio").glob("*.js"))
    for file in [*(app / "audio/en").glob("*.mp3"), *(app / "audio/fil").glob("*.mp3")]:
        if file.stem not in used:
            file.unlink()  # replaced by a newer clip
    print(f"{target.name}: {len(files)} clips, {out['bytes'] / 1e6:.1f} MB, {len(jobs)} newly packed")
    for clip in missing:
        print(f"  no clip yet: {clip['label']} ({clip['voice']}, {clip['speed']})")


if __name__ == "__main__":
    if len(sys.argv) != 2 or not re.fullmatch(r"common|(fil-)?\d+", sys.argv[1]):
        sys.exit(__doc__)
    pack(sys.argv[1])
