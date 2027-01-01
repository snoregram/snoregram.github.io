# snoregram.github.io

The site of [Snoregram](https://apps.apple.com/app/id6852673043), an iPhone app that records the sound of the night
and shows the snoring in it: https://snoregram.github.io/

The strip down the side of the landing page is a real recording of snoring, drawn as a spectrogram and played in real
time (`assets/tape.js`); the button turns its sound on. The recordings and their licences: `src/sound/README.md`.

- `src/page.html`, `src/support.html`: the templates of the landing page and the support page
- `src/l10n/<code>.json`: the words, one file per language; English is the source
- `tools/tape.py`: turns the recordings into the MP3 files, the pictures of the tape and `assets/scenes.js` (needs
  ffmpeg, cwebp and numpy; run it only when a recording changes)
- `build.py`: writes `/<code>/index.html`, `/<code>/support/index.html` and `sitemap.xml`; English goes to the root
- `privacy.html`, `404.html`: kept by hand

```
python3 build.py
python3 -m http.server 8793
```
