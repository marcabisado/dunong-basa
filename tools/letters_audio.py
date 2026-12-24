#!/usr/bin/env python3
"""Bring the teacher's letter-sound recordings into Bihasa. Needs ffmpeg.

    python3 tools/letters_audio.py FOLDER     cut, clean, name and save what is in FOLDER, then list what is still missing
    python3 tools/letters_audio.py            only refresh the list of recordings and say what is missing

FOLDER may hold, in any audio format:
    part-1 to part-7      one whole part of the script in one take, with two seconds of silence between lines
    006-tunog-b           one line, named as in the script; it replaces the same line from a part
The names and their order come from bihasa/letters/letters-data.js. A part is saved only if it has the right number of
lines. Then run tools/bihasa_files.py and bump CACHE in sw.js.
"""
import array, hashlib, json, math, pathlib, re, subprocess, sys

root = pathlib.Path(__file__).resolve().parent.parent / "bihasa"
data = (root / "letters/letters-data.js").read_text(encoding="utf-8")
names = re.findall(r'^\["[a-z]:[^"]+", "(\d{3}-[a-z0-9-]+)"', data, re.M)
ends = json.loads(re.search(r"^parts:(\[[\d,]+\])", data, re.M)[1])
parts = {i + 1: names[a:b] for i, (a, b) in enumerate(zip([0] + ends, ends))}
out = root / "audio/letters"
GAP = 1.0  # seconds of silence that end a line; the short breath inside a slow blend is less


def ff(*args):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-y", *map(str, args)], capture_output=True, text=True)
    if r.returncode:
        sys.exit("ffmpeg could not read this recording:\n" + r.stderr[-600:])
    return r.stderr


def peak(src, *cut):
    m = re.search(r"max_volume: (-?[\d.]+) dB", ff(*cut, "-i", src, "-vn", "-af", "volumedetect", "-f", "null", "-"))
    return float(m[1]) if m else -91.0


def spoken(src):
    """[(start, end)] of each stretch of speech between silences of GAP seconds or more"""
    r = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", str(src), "-vn", "-af", "highpass=f=70", "-ac", "1",
                        "-ar", "16000", "-f", "s16le", "-"], capture_output=True)
    if r.returncode:
        sys.exit(f"ffmpeg could not read {src.name}:\n" + r.stderr.decode()[-600:])
    pcm = array.array("h", r.stdout[:len(r.stdout) // 2 * 2])
    step = 160  # 0.01 second
    loud = [10 * math.log10(max(1e-8, sum(x * x for x in pcm[i:i + step]) / step / 32768 ** 2)) for i in range(0, len(pcm) - step, step)]
    if not loud:
        return []
    order = sorted(loud)
    room = max(-75, order[len(order) * 2 // 5])  # the noise of this room; more than half of a take is silence
    limit = room + max(8, 0.25 * (order[-1] - room))
    if len(loud) < 250 and order[len(order) // 10] < -55:  # a clip already cut close, with true silence at its ends
        limit = min(limit, order[-1] - 30)
    found = []
    for i in range(len(loud) - 2):
        if min(loud[i:i + 3]) > limit:  # 0.03 second or longer, so a click does not count
            a, b = i / 100, (i + 3) / 100
            if found and a - found[-1][1] < GAP:
                found[-1][1] = b
            else:
                found.append([a, b])
    return found


def save(src, a, b, name):
    start, long = max(0, a - 0.06), b - a + 0.16
    cut = ["-ss", f"{start:.3f}", "-t", f"{long:.3f}"]
    gain = min(25, -3 - peak(src, *cut))
    # the short fades keep room noise from starting and stopping with a click
    ff(*cut, "-i", src, "-vn", "-map_metadata", "-1", "-af",
       f"highpass=f=70,volume={gain:.1f}dB,afade=t=in:d=0.03,afade=t=out:st={long - 0.08:.3f}:d=0.08",
       "-ac", 1, "-ar", 44100, "-b:a", "64k", out / f"{name}.mp3")


failed = False
if len(sys.argv) > 1:
    out.mkdir(parents=True, exist_ok=True)
    files = sorted(p for p in pathlib.Path(sys.argv[1]).iterdir() if p.is_file() and not p.name.startswith("."))
    whole = [(p, re.fullmatch(r"part[-_ ]?([1-7])", p.stem.lower())) for p in files]
    for p, m in whole:
        if not m:
            continue
        lines, segs = parts[int(m[1])], spoken(p)
        if len(segs) != len(lines):
            failed = True
            print(f"{p.name}: NOT saved. The script has {len(lines)} lines but {len(segs)} were heard, at (seconds): "
                  + " ".join(f"{a:.1f}" for a, _ in segs))
            continue
        for (a, b), name in zip(segs, lines):
            save(p, a, b, name)
        print(f"{p.name}: {len(lines)} lines saved. Listen to a few to be sure they match their names.")
    for p, m in whole:
        if m:
            continue
        name = p.stem.lower()
        if name not in names:
            failed = True
            print(f"{p.name}: skipped, no line in the script has this name")
            continue
        segs = spoken(p)
        if not segs:
            failed = True
            print(f"{p.name}: skipped, no sound in it")
            continue
        save(p, segs[0][0], segs[-1][1], name)
        print(f"{p.name}: saved")

have = {n: hashlib.sha256((out / f"{n}.mp3").read_bytes()).hexdigest()[:8] for n in names if (out / f"{n}.mp3").exists()}
listing = root / "audio/letters.js"
listing.write_text(
    "/* The teacher's recordings that are in audio/letters/: file name -> version. "
    "Written by tools/letters_audio.py; do not edit by hand. */\n"
    "BIHASA.letterFiles={" + ",".join(f'\n"{n}":"{v}"' for n, v in have.items()) + "};\n", encoding="utf-8")
print(f"{len(have)} of {len(names)} lines recorded")
for i, lines in parts.items():
    miss = [n for n in lines if n not in have]
    if miss:
        print(f"  Part {i}: {len(miss)} missing" + (": " + ", ".join(miss) if len(miss) <= 12 else ""))
sys.exit(1 if failed else 0)
