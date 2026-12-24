#!/usr/bin/env python3
"""Make recorded audio for Bihasa with ElevenLabs. Runs in .github/workflows/bihasa-audio.yml, which holds the key.

    python3 tools/bihasa_audio.py --content bihasa --out tools/audio/out            print the credit estimate only
    python3 tools/bihasa_audio.py --content bihasa --out tools/audio/out --make     make the clips that are missing

What to make is in tools/audio/run.json; anything it leaves out, such as the voices, comes from tools/audio/voices.json:
    max_credits   stop before spending anything if the new clips would cost more than this
    speeds        name -> ElevenLabs speed, 0.7 to 1.2 (1 is the voice's own pace)
    voices        for each language, name -> ElevenLabs voice ID
    stories       which stories to read, as "lesson level", once at each speed named in story_speeds
    lessons       lesson numbers: record everything the app says for them. In English, all three stories and every word,
                  question, choice and "talk about it" line; in Filipino, the word meanings
    lessons_fil   the same for the Filipino versions, all in the Filipino voice
    words, lines  other single words and sentences to say once per voice
    line_speeds   language -> speed for lines and meanings; words use the "word" speed
    hold          optional: stories, as "lesson level", that wait because their text is about to change
    filipino_words  optional: Filipino words inside the English stories, said alone by the Filipino voice
    lists         optional: files next to run.json with other approved clips, as [{file, lang, voice, text}], at the "word" speed;
                  an entry can have a lead_in of its own.
                  For text approved ahead of its page, such as the letters level
    say_inside    optional: Filipino word -> how to write it for the voice inside an English story, line or answer, so that it is not
                  read the English way. One word each, with hyphens if needed: the word timings count spaces
    say_as        optional: Filipino word -> what to send instead, when the word alone comes out wrong
    say_after     optional: a sentence -> English words to say as if that sentence came just before, with a full stop. For words that
                  come out in another language when sent alone ("sea", "die", "do"). The sentence is not spoken
    lead_in       optional: language -> a sentence the voice should imagine it has just said. It is not spoken. It keeps very short
                  text (one or two words, and lists) in the right language, because this model has no language setting.
                  In English such text also gets a full stop
    find_voices   optional: list library voices for these languages in voices.json (costs no credits)

--content must be the published copy (main): text there has been approved. A word or line that is not in it is refused,
except in a list, which must be approved before it is added.
A clip is named by a hash of everything that shapes its sound, so unchanged text is never paid for twice.
Clips already packed into the app (see bihasa_audio_pack.py) count as made. manifest.json lists every clip with its text and, for "w", when each word starts, in seconds.
"""
import argparse, base64, hashlib, json, os, pathlib, re, subprocess, sys, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

API = "https://api.elevenlabs.io/v1/"
# Multilingual v2: 1 credit per character, reads Filipino, and has the speed setting (v3 and v4 do not).
MODEL = "eleven_multilingual_v2"
FORMAT = "mp3_44100_128"
SETTINGS = {"stability": 0.5, "similarity_boost": 0.75, "style": 0, "use_speaker_boost": True}
MAX_CHARS = 10000  # per request, for this model

LOAD_STORIES = """
global.BIHASA={stories:[],storiesFil:[]};const fs=require('fs');
for(const dir of ['stories','stories-fil'].map(d=>process.argv[1]+'/'+d).filter(fs.existsSync))
  for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.js')).sort())(0,eval)(fs.readFileSync(dir+'/'+f,'utf8'));
process.stdout.write(JSON.stringify([BIHASA.stories,BIHASA.storiesFil]))"""


def stop(message):
    print("::error::" + message if os.environ.get("GITHUB_ACTIONS") else message)
    sys.exit(1)


def bare_fil(word):
    """The same for a Filipino story: only what is before the first and after the last letter goes."""
    return re.sub("^[^A-Za-zÀ-ÿ]+|[^A-Za-zÀ-ÿ]+$", "", word)


def bare(word):
    """The word as the app says it when it is tapped: letters, apostrophes and hyphens only."""
    return re.sub("[^A-Za-z'’-]", "", word)


def load_content(folder):
    both = json.loads(subprocess.run(["node", "-e", LOAD_STORIES, str(folder)], check=True, capture_output=True, text=True).stdout)
    page = (folder / "index.html").read_text(encoding="utf-8")
    english, filipino = ({(s["n"], s["lv"]): s for s in stories} for stories in both)
    return english, filipino, page


def plan(run, folder, stories, filipino, page):
    """Every clip the run asks for, whether or not it exists already."""
    spoken = [t for s in [*stories.values(), *filipino.values()] for t in
              [s["x"], s["k"], *(t for v in s["v"] for t in v), *(q for q, _ in s["q"]), *(c for m in s["mc"] for c in m)]]
    approved = "\n".join(spoken) + "\n" + page
    clips = []

    def add(kind, label, lang, text, speed, only=None, lead_in=None, say=None):
        if len(text) > MAX_CHARS:
            stop(f"{label} is longer than {MAX_CHARS} characters")
        for name, voice in run["voices"].get(lang, {}).items():
            if only and name != only:
                continue
            settings = {**SETTINGS, "speed": run["speeds"][speed]}
            key = json.dumps([MODEL, FORMAT, voice, settings, say or text] + ([lead_in] if lead_in else []), sort_keys=True, ensure_ascii=False)
            clips.append({"id": hashlib.sha256(key.encode()).hexdigest()[:16], "kind": kind, "label": label, "lang": lang,
                          "voice": name, "voice_id": voice, "speed": speed, "settings": settings, "text": text,
                          **({"lead_in": lead_in} if lead_in else {}), **({"say": say} if say else {})})

    inside = run.get("say_inside", {})

    def respelled(text):
        """The text with its Filipino words written for the voice, or None if it has none."""
        said = re.sub(r"[A-Za-z]+", lambda m: inside.get(m[0], m[0]), text)
        return said if said != text else None

    for ref in run.get("stories", []):
        n, lv = ref.split()
        if (int(n), lv) not in stories:
            stop(f"Story {ref} is not published yet, so it cannot be recorded")
        text = " ".join(stories[int(n), lv]["x"].split())
        for speed in run["story_speeds"]:
            add("story", f"lesson {n} {lv}", "en", text, speed, say=respelled(text))
    foreign = set(run.get("filipino_words", []))
    texts = {kind: {lang: list(t) for lang, t in run.get(kind + "s", {}).items()} for kind in ("word", "line")}
    for n in run.get("lessons", []):
        lesson = [s for s in stories.values() if s["n"] == n]
        if not lesson:
            stop(f"Lesson {n} is not published yet, so it cannot be recorded")
        for s in lesson:
            if f"{n} {s['lv']}" in run.get("hold", []):
                continue
            for speed in run["story_speeds"]:
                text = " ".join(s["x"].split())
                add("story", f"lesson {n} {s['lv']}", "en", text, speed, say=respelled(text))
            texts["word"].setdefault("en", []).extend(filter(None, map(bare, s["x"].split())))
            texts["word"]["en"] += [e for e, _ in s["v"]]
            texts["line"].setdefault("en", []).extend([s["k"], *(q for q, _ in s["q"]), *(c for m in s["mc"] for c in m)])
            texts["line"].setdefault("fil", []).extend(f for _, f in s["v"])
    if foreign and run.get("lessons"):
        said = {bare(w) for n in run["lessons"] for s in stories.values() if s["n"] == n for w in s["x"].split()}
        texts["word"].setdefault("fil", []).extend(sorted((foreign & said) - set(texts["line"].get("fil", []))))
    after = {word: sentence for sentence, words in run.get("say_after", {}).items() for word in words}
    everywhere = {bare(w) for s in stories.values() for w in s["x"].split()}
    for kind, by_lang in texts.items():
        for lang, wanted in by_lang.items():
            if kind == "word":  # "The" and "the" are one clip; the capital stays only on words no story has without it
                plain = everywhere | set(wanted)
                wanted = [w for w in wanted if w == w.lower() or w.lower() not in plain] + \
                         [w.lower() for w in wanted if w.lower() in plain]
                if lang == "en":
                    wanted = [w for w in wanted if w not in foreign]
            for text in dict.fromkeys(wanted):
                if text not in approved:
                    stop(f"Not in the published app, so not recorded: {text}")
                lead_in = say = None
                if lang == "en":
                    say = respelled(text)
                    if len(text.split()) < 3:  # a line too: some answers are one word
                        lead_in = after.get(text) or run.get("lead_in", {}).get("en")
                        say = say or text
                        say += "" if re.search("[.!?][\"'”’]*$", say) else "."
                add(kind, text[:40], lang, text, "word" if kind == "word" else run["line_speeds"][lang], None, lead_in, say)
    everywhere = {bare_fil(w) for s in filipino.values() for w in s["x"].split()}
    for n in run.get("lessons_fil", []):
        lesson = [s for s in filipino.values() if s["n"] == n]
        if not lesson:
            stop(f"Lesson {n} is not published in Filipino yet, so it cannot be recorded")
        for s in lesson:
            for speed in run["story_speeds"]:
                add("story", f"lesson {n} {s['lv']}", "fil", " ".join(s["x"].split()), speed)
        words = [bare_fil(w) for s in lesson for w in s["x"].split()] + [w for s in lesson for w, _ in s["v"]]
        lines = [t for s in lesson for t in [s["k"], *(m for _, m in s["v"]), *(q for q, _ in s["q"]), *(c for m in s["mc"] for c in m)]]
        for kind, texts, speed in (("word", [w.lower() if w.lower() in everywhere else w for w in words if w], "word"),
                                   ("line", [t for t in lines if t not in words], run["line_speeds"]["fil"])):
            for text in dict.fromkeys(texts):
                add(kind, text[:40], "fil", text, speed, None, run["lead_in"]["fil"] if len(text.split()) < 3 else None,
                    run.get("say_as", {}).get(text) if kind == "word" else None)
    for name in run.get("lists", []):
        for c in json.loads((folder / name).read_text(encoding="utf-8")):
            if c["voice"] not in run["voices"].get(c["lang"], {}):
                stop(f"{c['file']} needs the voice {c['voice']}, which is not in run.json")
            add("list", c["file"], c["lang"], c["text"], "word", c["voice"], c.get("lead_in") or run.get("lead_in", {}).get(c["lang"]))
    return list({c["id"]: c for c in clips}.values())


def call(path, key, body=None):
    request = urllib.request.Request(API + path, headers={"xi-api-key": key, "Content-Type": "application/json"},
                                     data=json.dumps(body).encode() if body is not None else None)
    for wait in (5, 15, 45, None):
        try:
            with urllib.request.urlopen(request, timeout=300) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", "replace")[:500].replace(key, "***")
            if wait is None or (e.code != 429 and e.code < 500):
                stop(f"ElevenLabs answered {e.code}: {detail}")
        except urllib.error.URLError as e:
            # A timeout after sending could already have been charged, so only a refused connection is tried again.
            if wait is None or not isinstance(e.reason, ConnectionError):
                stop(f"Could not reach ElevenLabs: {e.reason}")
        time.sleep(wait)


def word_starts(text, alignment):
    """Seconds at which each space-separated word of the text starts, or None if the timings do not match the text."""
    if not alignment or "".join(alignment["characters"]) != text:
        return None
    times, starts, at = alignment["character_start_times_seconds"], [], 0
    for word in text.split(" "):
        starts.append(round(times[at], 2))
        at += len(word) + 1
    return starts


def make(clip, key, out):
    answer = call(f"text-to-speech/{clip['voice_id']}/with-timestamps?output_format={FORMAT}", key,
                  {"text": clip.get("say", clip["text"]), "model_id": MODEL, "voice_settings": clip["settings"],
                   **({"previous_text": clip["lead_in"]} if "lead_in" in clip else {})})
    name = f"{clip['voice'].lower()}-{clip['id']}.mp3"
    (out / name).write_bytes(base64.b64decode(answer["audio_base64"]))
    starts = word_starts(clip.get("say", clip["text"]), answer.get("alignment"))
    if starts is None:
        print(f"::warning::No word timings for {clip['label']} ({clip['voice']})")
    return {**{k: v for k, v in clip.items() if k != "id"}, "model": MODEL, "f": name, "w": starts}


def find_voices(languages, key, out):
    found = {}
    for lang in languages:
        query = urllib.parse.urlencode({"language": lang, "page_size": 100, "sort": "usage_character_count_1y"})
        found[lang] = [{k: v.get(k) for k in ("name", "voice_id", "gender", "age", "accent", "locale", "descriptive", "use_case",
                                              "category", "rate", "notice_period", "description", "preview_url")}
                       for v in call("shared-voices?" + query, key)["voices"]]
        print(f"{len(found[lang])} library voices for {lang}")
    (out / "voices.json").write_text(json.dumps(found, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def main():
    args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    args.add_argument("--run", type=pathlib.Path, default=pathlib.Path(__file__).parent / "audio/run.json")
    args.add_argument("--content", type=pathlib.Path, required=True, help="the published bihasa folder")
    args.add_argument("--out", type=pathlib.Path, required=True)
    args.add_argument("--make", action="store_true", help="make the clips; without this, only estimate")
    args = args.parse_args()

    run = {}
    for file in (pathlib.Path(__file__).parent / "audio/voices.json", args.run):
        run.update(json.loads(file.read_text(encoding="utf-8")))
    clips = plan(run, args.run.parent, *load_content(args.content))
    index = args.out / "manifest.json"
    done = json.loads(index.read_text(encoding="utf-8")) if index.exists() else {}
    packed = {f.stem for folder in (args.content, pathlib.Path(__file__).parent.parent / "bihasa")
              for f in (folder / "audio").rglob("*.mp3")}
    new = [c for c in clips if c["id"] not in packed and (c["id"] not in done or not (args.out / done[c["id"]]["f"]).exists())]
    cost = sum(len(c.get("say", c["text"])) for c in new)

    print(f"{len(clips)} clips asked for, {len(clips) - len(new)} already made, {len(new)} to make")
    for voice in dict.fromkeys(c["voice"] for c in new):
        mine = [c for c in new if c["voice"] == voice]
        print(f"  {voice}: {len(mine)} clips, {sum(len(c.get('say', c['text'])) for c in mine):,} credits")
    print(f"Estimate: {cost:,} credits (limit for this run: {run['max_credits']:,})")
    if cost > run["max_credits"]:
        stop(f"This run would use about {cost:,} credits, over its limit of {run['max_credits']:,}. Nothing was made.")
    if not args.make:
        return

    key = os.environ.get("ELEVENLABS_API_KEY", "").strip()
    if not key:
        stop("The secret ELEVENLABS_API_KEY is not set, so nothing was made.")
    args.out.mkdir(parents=True, exist_ok=True)
    if run.get("find_voices"):
        find_voices(run["find_voices"], key, args.out)
    failed = None
    with ThreadPoolExecutor(4) as pool:
        jobs = {pool.submit(make, clip, key, args.out): clip for clip in new}
        for n, job in enumerate(as_completed(jobs), 1):
            clip = jobs[job]
            if job.cancelled():
                continue
            if job.exception():  # start no more clips, but keep the ones already on their way: they are paid for
                failed = failed or job.exception()
                for other in jobs:
                    other.cancel()
                continue
            done[clip["id"]] = job.result()
            index.write_text(json.dumps(done, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            print(f"[{n}/{len(new)}] {clip['voice']}, {clip['speed']}: {clip['label']}")
    if failed:
        raise failed


if __name__ == "__main__":
    main()
