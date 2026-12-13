"""The Dunong bar: one slim top bar shared by every Dunong strand site.

It shows the Dunong lamp and "Dunong", then the strand's name, so every page
says it belongs to Dunong. It goes right after <body> on every page that has the
"Bahagi ng Dunong" strip (<!-- dunong-family -->), so full-screen pages (games,
TV screens, join pages) and redirects are left alone. It is marked with
<!-- dunong-bar --> comments, so running it again replaces it without duplicates.

The same file lives in every strand repo. Change it in one, copy it to the others.

Use:  python3 dunong_bar.py <site-root> <strand>
      strand = balita | basa | agapay | laro | bantay | asenso
"""
import os, re, sys

STRANDS = {
    "balita": ("Balitang Panalo", "https://balita.dunong.org/", "#ffb733"),
    "basa":   ("Basa",            "https://basa.dunong.org/",   "#63cccb"),
    "agapay": ("Agapay",          "https://agapay.dunong.org/", "#e3c786"),
    "laro":   ("Laro",            "https://laro.dunong.org/",   "#8fcf6a"),
    "bantay": ("Bantay",          "https://bantay.dunong.org/", "#d9684f"),
    "asenso": ("Asenso",          "https://asenso.dunong.org/", "#1b6b3a"),
}

LAMP = "https://dunong.org/assets/logo-96.png"

CSS = (".dbar{display:block;width:100%;box-sizing:border-box;background:#14386c;color:#fff;"
       "font:600 15px/1 Outfit,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;padding:7px max(5vw,16px);"
       "position:relative;z-index:5;flex:none}"
       ".dbar-in{max-width:1180px;margin:0 auto;display:flex;align-items:center;gap:9px;min-height:28px}"
       ".dbar a{color:#fff;text-decoration:none;display:inline-flex;align-items:center;gap:8px}"
       ".dbar a:hover{text-decoration:underline;text-underline-offset:3px}"
       ".dbar a:focus-visible{outline:2px solid #40e0d0;outline-offset:3px;border-radius:4px}"
       ".dbar img{width:28px;height:28px;border-radius:7px;display:block}"
       ".dbar-sep{opacity:.5;font-weight:400}"
       ".dbar-s:before{content:'';width:10px;height:10px;border-radius:50%;background:var(--dbc);"
       "box-shadow:0 0 0 2px rgba(255,255,255,.25)}"
       "@media print{.dbar{display:none!important}}")

START, END = "<!-- dunong-bar -->", "<!-- /dunong-bar -->"
FAMILY = "<!-- dunong-family -->"


def block(strand):
    name, url, color = STRANDS[strand]
    return (f'{START}<nav class="dbar" aria-label="Dunong"><style>{CSS}</style><div class="dbar-in">'
            f'<a class="dbar-d" href="https://dunong.org/"><img src="{LAMP}" alt="" width="28" height="28">Dunong</a>'
            f'<span class="dbar-sep" aria-hidden="true">/</span>'
            f'<a class="dbar-s" href="{url}" style="--dbc:{color}">{name}</a>'
            f'</div></nav>{END}')


def apply(html, strand):
    """Return html with the bar placed (or refreshed) right after <body>."""
    html = re.sub(re.escape(START) + r".*?" + re.escape(END) + r"\n?", "", html, flags=re.S)
    if FAMILY not in html or 'http-equiv="refresh"' in html:
        return html
    m = re.search(r"<body\b[^>]*>", html, re.I)
    if not m:
        return html
    return html[:m.end()] + "\n" + block(strand) + "\n" + html[m.end():].lstrip("\n")


def apply_all(root, strand, skip=()):
    n = 0
    for dp, dns, fns in os.walk(root):
        dns[:] = [d for d in dns if not d.startswith(".") and d not in ("node_modules",)]
        for fn in fns:
            if not fn.endswith(".html"):
                continue
            p = os.path.join(dp, fn)
            rel = os.path.relpath(p, root)
            if any(rel.startswith(s) for s in skip):
                continue
            with open(p, encoding="utf-8") as f:
                old = f.read()
            new = apply(old, strand)
            if new != old:
                with open(p, "w", encoding="utf-8") as f:
                    f.write(new)
                n += 1
    return n


if __name__ == "__main__":
    root, strand = sys.argv[1], sys.argv[2]
    print(f"dunong bar: {apply_all(root, strand)} pages updated")
