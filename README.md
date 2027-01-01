# snoregram.github.io

The site of [Snoregram](https://apps.apple.com/app/id6852673043), an iPhone app that records the sound of the night
and shows the snoring in it: https://snoregram.github.io/

The landing page is one made-up night drawn down the page as a spectrogram (`assets/tape.js`); nothing on it is a
recording.

- `src/page.html`, `src/support.html`: the templates of the landing page and the support page
- `src/l10n/<code>.json`: the words, one file per language; English is the source
- `build.py`: writes `/<code>/index.html`, `/<code>/support/index.html` and `sitemap.xml`; English goes to the root
- `privacy.html`, `404.html`: kept by hand

```
python3 build.py
python3 -m http.server 8793
```
