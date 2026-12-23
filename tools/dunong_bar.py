"""The Dunong bar: one slim top bar shared by every Dunong strand site.

It shows the Dunong lamp and "Dunong", then the strand's name, so every page
says it belongs to Dunong. It goes right after <body> on every page that has the
"Bahagi ng Dunong" strip (<!-- dunong-family -->), so full-screen pages (games,
TV screens, join pages) and redirects are left alone. It also swaps the strip's emoji for the strand icons and keeps page titles in one
pattern, keeps titles and descriptions short enough for Google results, and leaves
one main heading (h1) per page on bilingual pages. A page with <!-- dunong-keep-title --> keeps its
title and description as written. A page without the strip keeps a bar it already has (it opted in)
and only gets it refreshed. It is marked with
<!-- dunong-bar --> comments, so running it again replaces it without duplicates.

After placing the bar it runs dunong_follow.py (same folder), which adds the follow strip
under the bar (not on Balitang Panalo).

The same file lives in every strand repo. Change it in one, copy it to the others.

Use:  python3 dunong_bar.py <site-root> <strand>
      strand = balita | basa | agapay | laro | bantay | asenso
"""
import os, re, sys
from html import unescape, escape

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
       ".dbar img{width:28px;height:28px;border-radius:7px;display:block}.dbar img.dbar-w{width:auto;height:17px;border-radius:0;position:relative;top:2px}"
       ".dbar-sep{opacity:.5;font-weight:400}"
       ".dbar-s:before{content:'';width:10px;height:10px;border-radius:50%;background:var(--dbc);"
       "box-shadow:0 0 0 2px rgba(255,255,255,.25)}"
       "@media print{.dbar{display:none!important}}")

START, END = "<!-- dunong-bar -->", "<!-- /dunong-bar -->"
FAMILY = "<!-- dunong-family -->"
# A page with this marker keeps its <title>, description and og/twitter titles exactly as written.
KEEP_TITLE = "<!-- dunong-keep-title -->"

# The strip at the bottom shows each strand's icon (the Dunong icon family) in place of its emoji.
ICONS = {
    "☀️ Balitang Panalo": "https://dunong.org/assets/strands/balita-128.png",
    "📖 Dunong Basa":     "https://dunong.org/assets/strands/basa-128.png",
    "⭐ Dunong Agapay":   "https://dunong.org/assets/strands/agapay-128.png",
    "🎮 Dunong Laro":     "https://dunong.org/assets/strands/laro-128.png",
    "🛡️ Dunong Bantay":   "https://dunong.org/assets/strands/bantay-128.png",
    "🌱 Dunong Asenso":   "https://dunong.org/assets/strands/asenso-128.png",
}
ICON_CSS_AT = ".dfam b{display:block;font-size:15px}"
ICON_CSS = ".dfam b img{width:20px;height:20px;border-radius:5px;vertical-align:-4px;margin-right:7px}"


def strip_icons(html):
    for label, src in ICONS.items():
        emo, name = label.split(" ", 1)
        html = html.replace(f"<b>{label}</b>", f'<b><img src="{src}" alt="" width="20" height="20">{name}</b>')
    if '<b><img src="' in html and ICON_CSS not in html:
        html = html.replace(ICON_CSS_AT, ICON_CSS_AT + ICON_CSS)
    return html


# A "May mali o suggestion?" line at the end of the strip, linking to dunong.org/feedback/ with this page's address.
FB_CSS_AT = ".dfam em{font-style:normal;font-size:12px;opacity:.7}"
FB_CSS = ".dfam-fb{margin:12px 0 0;font-size:13.5px;opacity:.85}.dfam-fb a{color:inherit;font-weight:700}"


def feedback_line(html):
    from urllib.parse import quote
    html = re.sub(r'<p class="dfam-fb"[^>]*>.*?</p>', '', html)
    cm = re.search(r'<link rel="canonical" href="([^"]+)"', html)
    lm = re.search(r'<html[^>]*\blang="([^"]+)"', html)
    en = bool(lm and lm.group(1).lower().startswith("en"))
    base = "https://dunong.org/en/feedback/" if en else "https://dunong.org/feedback/"
    href = base + ("?page=" + quote(cm.group(1), safe="") if cm else "")
    text = ("Found a mistake or have a suggestion? <a href=\"%s\">Tell us ›</a>" if en else
            "May mali o suggestion? <a href=\"%s\">Sabihin sa amin ›</a>") % href
    i = html.find("<!-- /dunong-family -->")
    j = html.rfind("</ul></div></nav>", 0, i)
    if j < 0:
        return html
    tl_attr = ""
    if en:  # Agapay swaps in Tagalog through data-tl when the visitor picks Tagalog
        tl_href = "https://dunong.org/feedback/" + ("?page=" + quote(cm.group(1), safe="") if cm else "")
        tl_attr = ' data-tl="May mali o suggestion? &lt;a href=&quot;%s&quot;&gt;Sabihin sa amin ›&lt;/a&gt;"' % tl_href
    html = html[:j + 5] + f'<p class="dfam-fb"{tl_attr}>{text}</p>' + html[j + 5:]
    if FB_CSS not in html:
        html = html.replace(FB_CSS_AT, FB_CSS_AT + FB_CSS)
    return html


# Page titles across Dunong: "Brand: tagline" on a home page, "Page | Brand" everywhere else.
def _title(t):
    if " | " in t:
        return t
    for sep in (" · ", " — "):
        if sep in t:
            head, rest = t.split(sep, 1)
            if sep not in rest and len(head.split()) <= 3:
                return f"{head}: {rest}"          # Dunong Asenso · Libreng tools…  ->  Dunong Asenso: Libreng tools…
            if sep == " · ":
                i = t.rfind(sep)
                return t[:i] + " | " + t[i + 3:]  # How to … · Dunong Asenso  ->  How to … | Dunong Asenso
    return t


def titles(html):
    html = re.sub(r"<title>([^<]*)</title>", lambda m: f"<title>{_title(m.group(1))}</title>", html, count=1)
    return re.sub(r'(<meta (?:property="og:title"|name="twitter:title") content=")([^"]*)(")',
                  lambda m: m.group(1) + _title(m.group(2)) + m.group(3), html)


# ---------- search: one main heading, titles and descriptions that fit ----------

# ---------- one main heading per page ----------
LANG_ATTR = re.compile(r'(?:\blang="(en|tl|fil)"|data-ab="(en|tl)"|class="[^"]*\bl-(en|tl)\b)')

def _h1_lang(html, start, tag):
    m = LANG_ATTR.search(tag)
    if m:
        v = next(x for x in m.groups() if x)
        return 'tl' if v in ('tl', 'fil') else 'en'
    # nearest data-ab="…" block opened shortly before this heading
    back = html[max(0, start - 400):start]
    ms = list(re.finditer(r'data-ab="(en|tl)"', back))
    if ms:
        return ms[-1].group(1)
    return None

H1_CSS_MARK = '/*h1x*/'

def _dup_h1_css(css):
    tok = re.compile(r'(?<![\w.#-])h1(?![\w-])')
    def rule(m):
        sels = m.group(1)
        if not tok.search(sels) or '@' in sels:
            return m.group(0)
        parts = [s for s in sels.split(',')]
        extra = [tok.sub('.h1', s) for s in parts if tok.search(s)]
        return ','.join(parts + extra) + '{'
    return re.sub(r'([^{}]+)\{', rule, css)

def one_h1(html):
    lm = re.search(r'<html[^>]*\blang="([^"]+)"', html)
    page = 'tl' if lm and lm.group(1).lower().startswith(('fil', 'tl')) else 'en'
    # only look outside scripts and styles
    spans = [(m.start(), m.end()) for m in re.finditer(r'<(script|style)\b.*?</\1>', html, re.S)]
    def inside(i): return any(a <= i < b for a, b in spans)
    heads = [m for m in re.finditer(r'<h1\b([^>]*)>', html) if not inside(m.start())]
    if len(heads) < 2:
        return html
    langs = [_h1_lang(html, m.start(), m.group(0)) for m in heads]
    if page not in langs:
        return html
    keep = langs.index(page)
    out = html; shift = 0
    for i, m in enumerate(heads):
        if i == keep or langs[i] is None or langs[i] == page:
            continue
        a, b = m.start() + shift, m.end() + shift
        attrs = m.group(1)
        if 'class="' in attrs:
            attrs = attrs.replace('class="', 'class="h1 ', 1)
        else:
            attrs = ' class="h1"' + attrs
        new_open = f'<p{attrs} role="heading" aria-level="1">'
        close = out.find('</h1>', b)
        out = out[:a] + new_open + out[b:close] + '</p>' + out[close + 5:]
        shift += len(new_open) - (b - a) + len('</p>') - len('</h1>')
    if out != html and H1_CSS_MARK not in out:
        out = re.sub(r'<style>(.*?)</style>', lambda m: '<style>' + _dup_h1_css(m.group(1)) + '</style>', out, flags=re.S)
        out = out.replace('</head>', f'<style>{H1_CSS_MARK}:where(p.h1){{display:block;margin-top:0;font-weight:700}}</style></head>', 1)
    return out

# ---------- titles and descriptions that fit in Google results ----------
def short_title(t):
    if len(t) > 65 and ' | ' in t:
        t = t.rsplit(' | ', 1)[0]           # Google already shows the site name above the result
    return t

def short_desc(d):
    raw = unescape(d)
    if len(raw) <= 165:
        return d
    cut = raw[:160]
    i = max(cut.rfind('. '), cut.rfind('! '), cut.rfind('? '))
    if i >= 90:
        raw = cut[:i + 1]
    else:
        raw = cut[:cut.rfind(' ')].rstrip(',;:–- ') + '…'
    return escape(raw, quote=True)

def fit(html):
    html = re.sub(r'<title>([^<]*)</title>', lambda m: '<title>' + escape(short_title(unescape(m.group(1))), quote=False) + '</title>', html, count=1)
    html = re.sub(r'(<meta name="description" content=")([^"]*)(")', lambda m: m.group(1) + short_desc(m.group(2)) + m.group(3), html, count=1)
    return html


def block(strand):
    name, url, color = STRANDS[strand]
    return (f'{START}<nav class="dbar" aria-label="Dunong"><style>{CSS}</style><div class="dbar-in">'
            f'<a class="dbar-d" href="https://dunong.org/"><img src="{LAMP}" alt="" width="28" height="28"><img class="dbar-w" src="https://dunong.org/assets/dunong-wordmark.svg" alt="Dunong" width="65" height="17"></a>'
            f'<span class="dbar-sep" aria-hidden="true">/</span>'
            f'<a class="dbar-s" href="{url}" style="--dbc:{color}">{name}</a>'
            f'</div></nav>{END}')


def apply(html, strand):
    """Return html with the bar placed (or refreshed) right after <body>."""
    bar = re.compile(re.escape(START) + r".*?" + re.escape(END), re.S)
    if FAMILY not in html and 'http-equiv="refresh"' not in html and bar.search(html):
        # A page without the strip that already has the bar opted in (Agapay's Pagbati app):
        # keep its bar where it is and only refresh it.
        return _search(bar.sub(lambda m: block(strand), html, count=1), strand)
    html = re.sub(bar.pattern + r"\n?", "", html, flags=re.S)
    if FAMILY not in html or 'http-equiv="refresh"' in html:
        return html
    if KEEP_TITLE in html:  # titles and descriptions written on purpose (Agapay's Tunog pages)
        html = feedback_line(one_h1(strip_icons(html)))
    else:
        html = feedback_line(one_h1(titles(fit(strip_icons(html)))))
    m = re.search(r"<body\b[^>]*>", html, re.I)
    if not m:
        return html
    return _search(html[:m.end()] + "\n" + block(strand) + "\n" + html[m.end():].lstrip("\n"), strand)


def _search(html, strand):
    """The 🔍 Hanap button at the right end of the bar; see dunong_search.py (skips live apps)."""
    try:
        import dunong_search
    except ImportError:
        return html
    return dunong_search.apply(html, strand)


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
    # The follow strip (Dunong's social channels) sits right under the bar; see dunong_follow.py.
    if strand != "balita":
        try:
            import dunong_follow
        except ImportError:
            dunong_follow = None
        if dunong_follow:
            dunong_follow.apply_all(root, strand)
    # The search button in the bar: removed again on live apps (WSS, games, Akay…); see dunong_search.py.
    try:
        import dunong_search
    except ImportError:
        dunong_search = None
    if dunong_search:
        dunong_search.apply_all(root, strand)
    return n


if __name__ == "__main__":
    root, strand = sys.argv[1], sys.argv[2]
    print(f"dunong bar: {apply_all(root, strand)} pages updated")
