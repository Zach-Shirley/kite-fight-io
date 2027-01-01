# Kite Fight.io

**Status: playable v1.2** (December 2026). Three skies, bots only.

**Play:** https://zach-shirley.github.io/kite-fight-io/

An original .io-style arena game. You fly a kite in a round sky against 24 bot kites. Every kite trails a string behind it.

## How to play

- **Pick a sky.** Each has one rule of its own and keeps its own best string.
  - Blue Sky: calm and open, the first game unchanged.
  - Wind Rivers: two rings of wind, one each way round, carry any kite in them for free. About half of all wind streaks appear there.
  - Storm Front: after 10 seconds a storm closes in from the rim. Outside the calm part your string burns, and new streaks only appear inside it.
- **Steer** with the mouse: the kite flies toward the pointer. On a touch screen, drag anywhere like a joystick.
- **Cut:** fly your kite across a rival's string.
  - Cross the thick white part near their kite (the first 22% of the string) and they are cut loose and out of the round.
  - Cross it further back and you snip the end off. The cut length scatters as wind streaks.
- **Catch:** a kite that is cut loose drifts for 14 seconds. The first kite to touch it ties its ribbon on, up to three of each kind. A few stray kites drift in as well, and an arrow points to the nearest. The icon by a rival's name shows which ribbon it carries, so you can choose whom to hunt.
  - In your first three rounds you start with a Strong ribbon already on.
  - Every ribbon also saves you once: a cut that would have ended your flight knocks your newest ribbon off instead, and anyone can catch it. The same goes for rivals.
  - ⚡ Swift: 7% faster each.
  - 🛡️ Strong: the deadly stretch of your string is 22% shorter each.
  - 🧲 Magnet: wind streaks reach you from further off.
  - 🌀 Nimble: turns 22% tighter each.
- **Grow:** fly through white wind streaks to lengthen your string. The leaderboard ranks kites by string length.
- **Boost:** hold the mouse button, Space, or the BOOST button. It burns string for speed.
- **Winning:** a round lasts 3 minutes. You win if your string is the longest when time runs out, or at once if you are the last kite flying. If your own string is cut near your kite, the round ends.
- Nobody can be cut in the first 3 seconds of a round.

## Run locally

It is plain HTML and JavaScript with no build step. Serve the folder with any static server, for example:

```bash
python -m http.server 8080
```

## Verification

All testing was muted. `node tests/ribbons.mjs` runs the real game without a browser and checks the loose kites, the ribbons and the three skies. The other checks below were run in a browser with a scripted pilot that drives the real game through a test hook (`window.__kite`), which can advance a round faster than real time.

**v1.1 (2026-12-18):**
- **Full rounds:** 120 rounds were flown to their end by two scripted pilots (one that hunts strings, one that dodges and collects). All four endings were reached and showed the right screen:
  - win as the last kite flying;
  - win on time with the longest string;
  - loss on time;
  - cut loose.
- **Pace:** with the dodging pilot, a median of 13 of 25 kites were still flying at the one-minute mark. Before the tuning in this version, the sky often emptied in under a minute.
- **Touch at 375x812,** using synthetic touch pointer events (not a real finger): the joystick steered up, right, down and left; BOOST engaged and released on a second touch while steering; the HUD pills did not overlap; the start card fit the screen.
- **Mouse:** steering and boost were re-checked on desktop.
- No console errors in any of the above.

**Not tested:** a real phone or a real finger, sound by ear, difficulty against real players, long sessions, frame rate (the test machine was heavily loaded).

## Known limitations

- Bots only; there is no online multiplayer.
- Three skies, one round length.
- Bots are simple: they chase wind streaks, attack strings near them and dodge sometimes.
- Best string length is saved in the browser (`kite-fight-io-best`), along with the mute setting.

## How it was built

Built in one short session by an AI coding agent (Claude Code) from a brief by Zach Shirley, as part of his Foundry set of small original browser games. Art is drawn in code on a canvas; sound is synthesised in the browser. No third-party assets or libraries.

## License

No license. All rights reserved; source is public to read.
