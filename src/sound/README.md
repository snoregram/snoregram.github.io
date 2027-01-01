# The sound on the tape

Two real recordings, neither made with Snoregram:

- `snore.oga`: "Ronflements" by Joseph Sardin, CC0.
  https://commons.wikimedia.org/wiki/File:Joseph_Sardin_-_Ronflements.oga
- `apnoea.oga`: "Snoring under severe sleep apnoea" from Ziegler, A.; Mietchen, D.; Faber, C.; Von Hausen, W.; Schöbel, C.;
  Sellerer, M.; Ziegler, A. (2011). "Effectively incorporating selected multimedia content into medical publications".
  BMC Medicine 9: 17. doi:10.1186/1741-7015-9-17. CC BY 2.0.
  https://commons.wikimedia.org/wiki/File:Snoring_under_severe_sleep_apnoea_-_1741-7015-9-17.oga

`tools/tape.py` turns them into what the page uses: mono MP3 files (`assets/sound/`), the spectrogram of each as a
picture (`assets/tape/`) and the list of snores and pauses found in them (`assets/scenes.js`).
