#!/usr/bin/env python3
"""Stamp the version of each Bihasa content file into bihasa/index.html.

Phones keep every file until its ?v= changes, so run this after changing any .js file under bihasa/:
    python3 tools/bihasa_files.py            update the versions
    python3 tools/bihasa_files.py --check    only report; exit 1 if something is out of date
A new file also needs its own <script src="/bihasa/...js?v=0"></script> line in index.html. Then bump CACHE in sw.js.
"""
import hashlib, pathlib, re, sys

root = pathlib.Path(__file__).resolve().parent.parent
page = root / "bihasa/index.html"
old = page.read_text(encoding="utf-8")
used = set()

def stamp(m):
    used.add(m[1])
    return f'src="/{m[1]}?v={hashlib.sha256((root / m[1]).read_bytes()).hexdigest()[:8]}"'

new = re.sub(r'src="/(bihasa/[^"?]+\.js)\?v=[^"]*"', stamp, old)
unused = {p.relative_to(root).as_posix() for p in (root / "bihasa").rglob("*.js")} - used
if unused:
    sys.exit("Not loaded by bihasa/index.html: " + ", ".join(sorted(unused)))
if new == old:
    print(f"{len(used)} files, all versions up to date")
elif "--check" in sys.argv:
    sys.exit("Versions out of date. Run: python3 tools/bihasa_files.py")
else:
    page.write_text(new, encoding="utf-8")
    print(f"{len(used)} files, versions updated. Remember to bump CACHE in sw.js")
