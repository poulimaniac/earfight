# Earfight

A song tournament for Twitch streams. Two songs play, chat types `1` or `2`, one song survives.

It is a plain web page: no server, no accounts, no build step, no API keys. Put the folder on any
web host (GitHub Pages works) and it runs. To run it on your own computer:

    python3 -m http.server 8000     then open http://localhost:8000

Opening `index.html` directly also works, except that YouTube videos refuse to play that way.

## On stream

1. Type your Twitch channel name and connect. Earfight only reads chat, so there is no login.
2. Add songs: search, paste a YouTube or Deezer link or playlist, or paste song names one per line.
3. Pick a look: Main event, Teletext, Fight poster or Jazz sleeve.
4. Press Start and capture the browser window in OBS, with its sound. Press **H** to hide the controls.

Keys: **Space** next step, **B** bracket, **H** hide controls.

## What chat can type

| Message | What it does |
| --- | --- |
| `1` or `2` (also `left`, `right`) | Vote, once per battle. The streamer can allow changing it. |
| `!allin 1` | Counts as three votes. Once a game. Lose and it costs you points. |
| `!pick 7` | Before round one: guess the overall winner for 5 points. |
| `!rematch` | After a result: replay it if 40% of voters agree. Once a game. |
| `!song name or link`, or just a link | Send a song before the game starts. The streamer sets how many each. `song.html` helps viewers find one. |
| `!next` | Moderators and the streamer: go to the next step. |

## Good to know

- Any number of streamers can use the same site at once. Each game runs in that streamer's own browser.
- Deezer songs are 30-second previews. YouTube songs start 40 seconds in.
- Chat is read through Twitch's anonymous chat connection. It is widely used but not officially
  documented, so Twitch could change it.

## Code

`js/game.js` holds the rules and has no page code in it. Tests: `node --test test/*.test.js`

`node test/stream.js` plays a whole 32-song game in a real browser with 300 made-up viewers, spam, double votes, dropped connections and a reload, and checks every count. It needs `npm install --no-save playwright ws` first.

Pages: `index.html` (front page), `play.html` (setup and the game), `lineups.html`, `games.html`, `help.html`.
Ready-made lineups are listed in `js/lineups.js`. After changing a script or stylesheet, raise the `?v=` number
in the pages so browsers fetch the new one.

Looks: `css/themes.css`. Each one is a block of CSS under `[data-look=name]`; add its name to
`LOOKS` in `js/ui.js` to offer a new one.

Fonts: Commissioner (by Kostas Bartsokas, from the Google Fonts repository), Handjet, Dela Gothic One and Gothic A1, all SIL Open Font License (`fonts/LICENSE*`).
`plain-zero.woff2` is one glyph made from Handjet.

The boxers' 3D arms, legs and gloves are in `js/fighters.js` (the ring around them is `js/stage.js`), drawn with [three.js](https://threejs.org) (MIT licence). `lib/three.js` holds only the
parts used here. `js/models.js` has the shapes, and `js/sfx.js` makes the sounds. Without WebGL the covers still box, just without limbs.
