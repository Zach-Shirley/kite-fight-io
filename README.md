# Kite Fight.io

**Status: playable v1** (first build, 2026-12-18). One arena, bots only.

**Play:** https://zach-shirley.github.io/kite-fight-io/

An original .io-style arena game. You fly a kite in a round sky against 24 bot kites. Every kite trails a string behind it.

## How to play

- **Steer** with the mouse, or by dragging a finger on a touch screen. The kite flies toward the pointer.
- **Cut:** fly your kite across a rival's string.
  - Cross the bright part near their kite (the first 30% of the string) and they are cut loose and out of the round.
  - Cross it further back and you snip the end off. The cut length scatters as wind streaks.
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

See the commit history for what was checked at each version. For v1:

- The game was loaded in a browser with sound muted, and a round was started and left running with a scripted pilot.
- Not tested: real phones, sound by ear, difficulty and balance against real players, long sessions.

## Known limitations

- Bots only; there is no online multiplayer.
- One arena and one mode.
- Bots are simple: they chase wind streaks, attack strings near them and dodge sometimes.
- Best string length is saved in the browser (`kite-fight-io-best`), along with the mute setting.

## How it was built

Built in one short session by an AI coding agent (Claude Code) from a brief by Zach Shirley, as part of his Foundry set of small original browser games. Art is drawn in code on a canvas; sound is synthesised in the browser. No third-party assets or libraries.

## License

No license. All rights reserved; source is public to read.
