#!/usr/bin/env python3
"""Builds the pages of every language from src/: python3 build.py
The landing page goes to /<code>/ and the support page to /<code>/support/; English is at the root."""
import hashlib
import html
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).parent
SITE = "https://snoregram.github.io"
STORE = "https://apps.apple.com/app/id6852673043?pt=129521315&amp;ct=site-"
# code, html lang, Open Graph locale, App Store badge, own name
LANGS = [
    ("en", "en", "en_US", "en-us", "English"),
    ("de", "de", "de_DE", "de-de", "Deutsch"),
    ("es", "es", "es_ES", "es-es", "Español (España)"),
    ("es-419", "es-419", "es_LA", "es-mx", "Español (Latinoamérica)"),
    ("fr", "fr", "fr_FR", "fr-fr", "Français"),
    ("it", "it", "it_IT", "it-it", "Italiano"),
    ("ja", "ja", "ja_JP", "ja-jp", "日本語"),
    ("ko", "ko", "ko_KR", "ko-kr", "한국어"),
    ("pl", "pl", "pl_PL", "pl-pl", "Polski"),
    ("pt-br", "pt-BR", "pt_BR", "pt-br", "Português (Brasil)"),
    ("ru", "ru", "ru_RU", "ru-ru", "Русский"),
    ("tr", "tr", "tr_TR", "tr-tr", "Türkçe"),
    ("zh-hans", "zh-Hans", "zh_CN", "zh-cn", "简体中文"),
    ("zh-hant", "zh-Hant", "zh_TW", "zh-tw", "繁體中文"),
]


def base(code):
    return "/" if code == "en" else f"/{code}/"


def render(template, words):
    def put(match):
        key = match.group(1)
        if key not in words:
            raise KeyError(key)
        return words[key]
    return re.sub(r"\{\{(\w+)\}\}", put, template)


def main():
    english = json.loads((ROOT / "src/l10n/en.json").read_text(encoding="utf-8"))
    version = hashlib.sha1(b"".join((ROOT / "assets" / n).read_bytes() for n in ("site.css", "tape.js", "scenes.js", "lang.js", "contact.js"))).hexdigest()[:8]
    pages = {"": (ROOT / "src/page.html").read_text(encoding="utf-8"), "support/": (ROOT / "src/support.html").read_text(encoding="utf-8")}
    urls = []
    for code, lang, og, badge, _ in LANGS:
        path = ROOT / "src/l10n" / f"{code}.json"
        own = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        missing = [k for k in english if k not in own]
        if missing and code != "en":
            print(f"{code}: {len(missing)} strings fall back to English")
        words = {k: html.escape(v, quote=True) for k, v in {**english, **own}.items()}
        for n in (46, 57, 67):
            words[f"db{n}"] = words["db"].replace("{n}", str(n))
        words.update(code=code, lang=lang, og_locale=og, badge=badge, base=base(code), store=STORE + code + "-", v=version,
                     shots=code if (ROOT / "assets/shots" / code).is_dir() else "en")
        for page, template in pages.items():
            words["url"] = SITE + base(code) + page
            words["alternates"] = "\n".join(
                [f'<link rel="alternate" hreflang="{l}" href="{SITE}{base(c)}{page}">' for c, l, *_ in LANGS]
                + [f'<link rel="alternate" hreflang="x-default" href="{SITE}/{page}">'])
            words["languages"] = "".join(
                f'<a href="{base(c)}{page}" lang="{l}" hreflang="{l}" data-lang="{c}"{" aria-current=\"page\"" if c == code else ""}>{n}</a>'
                for c, l, _, _, n in LANGS)
            out = ROOT / base(code).strip("/") / page / "index.html"
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(render(template, words), encoding="utf-8")
            urls.append((words["url"], page))
    today = __import__("datetime").date.today().isoformat()
    rows = []
    for url, page in urls:
        links = "".join(f'<xhtml:link rel="alternate" hreflang="{l}" href="{SITE}{base(c)}{page}"/>' for c, l, *_ in LANGS)
        rows.append(f"  <url><loc>{url}</loc><lastmod>{today}</lastmod>{links}</url>")
    rows.append(f"  <url><loc>{SITE}/privacy.html</loc><lastmod>{today}</lastmod></url>")
    (ROOT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
        + "\n".join(rows) + "\n</urlset>\n", encoding="utf-8")
    print(f"{len(urls)} pages, assets {version}")


if __name__ == "__main__":
    main()
