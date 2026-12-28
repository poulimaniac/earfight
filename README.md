# Earfight

A song tournament for Twitch streams. Two songs play, chat types `1` or `2`, one song survives.

It is a plain web page: no server, no accounts, no build step, no API keys. Put the folder on any
web host (GitHub Pages works) and it runs. To run it on your own computer:

    python3 -m http.server 8000     then open http://localhost:8000

Opening `index.html` directly also works, except that YouTube videos refuse to play that way.

## On stream

1. Type your Twitch channel name and connect. Earfight only reads chat, so there is no login.
2. Add songs: search, paste a YouTube or Deezer link or playlist, or paste song names one per line.
3. Pick where it happens: Stage, Theatre, Concert hall, Sunset, City, Arena or Desert.
4. Press Start and capture the browser window in OBS, with its sound. Press **H** to hide the controls.

Keys: **Space** next step, **B** bracket, **H** hide controls, **P** pause the music, **M** mute.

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

The stage: `js/world.js` draws the balance, the lights and the ring of screens with [three.js](https://threejs.org) (MIT licence).
`lib/three.js` holds only the parts of it that are used. Covers, videos and signs are ordinary page elements laid under the 3D picture.
`js/stage.js` fills in the words. Without WebGL the same elements are laid out flat by `css/style.css`.

Places: `PLACES` in `js/world.js`. Each has a photograph (`img/bg-name.webp`), a small panorama for reflections (`img/env-name.jpg`) and
a picture for the setup page (`img/look-name.jpg`). The Stage picture is the project's own. The other photographs and the floor texture are from [Poly Haven](https://polyhaven.com) (CC0):
Theater 01, Music Hall 01, Rooftop Night, Shanghai Bund, Circus Arena, Rogland Clear Night and Concrete Floor Worn 001.
Smoke and lamp flares (`img/sprites.jpg`): [Kenney](https://kenney.nl) Particle Pack (CC0). Icons: [Phosphor](https://phosphoricons.com) (MIT, copyright 2023 Phosphor Icons).

Fonts: Geologica and Sofia Sans, both SIL Open Font License (`fonts/LICENSE*`).

## Password

Every page asks for a password once per browser, except `song.html`, which viewers use to send a song. The code is public, so this only keeps casual visitors out.
To change it, open the site, run `await Lock.print(await Lock.key('new password'))` in the browser console (lower case), and put the result in `CHECK` in `js/lock.js`. Everyone then has to enter the new one.
