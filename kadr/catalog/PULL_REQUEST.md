# Pull request for Apps2Samsung/tizen-community-packages

**Title:** Add Frame (duntik/tizen_game_frame)

**Body:**

Adds `packages/duntik__tizen_game_frame.json`.

A film-guessing game for Samsung TVs: a frame sharpens from big pixels (or opens square by square) and players
pick the title; also a release-year mode, a from-the-plot mode and a daily game. Played with the remote or with
phones as controllers (scan the QR code on the TV), with a typed-answer mode for phones and a Christmas category
from 1 December to 15 January. English and Russian UI; English by default.

- Open source, MIT licence: https://github.com/duntik/tizen_game_frame
- The `.tpk` is built by the repository's GitHub Actions workflow (`.github/workflows/build.yml`) from the
  tagged source and attached to each GitHub release as `Frame.tpk`. The release also carries
  `Frame.wgt` (the same game as a web app), so the manifest picks the `.tpk` with `assets[].match`.
- The `.tpk` is a C# (Tizen .NET) app: a web view with the game plus a small built-in server, so phones connect
  to the TV itself over the home Wi-Fi. No account, no payment, no ads, no tracking, and it does not download
  code after install.
- Tested on a Samsung QE65S99HATXXU (Tizen 10).

Content: the built-in film list and plot lines are written for the game and contain no images. Film frames are
not bundled: they come from the TMDB API through a pack the user builds on their own server with their own free
TMDB API key, and the TV loads the images from image.tmdb.org. No key is shipped. The app shows the TMDB logo
and "This product uses the TMDB API but is not endorsed or certified by TMDB." on its About screen.
