# Code guide for Floodlight Kickoff

This is a map of the game. Edit the files in `src/`. Then run the build so the playable pages catch up.

```bash
python3 build.py
```

Do not edit `soccer.html`, `index.html`, `game.js`, or `online.js` by hand. The build writes those files.

## Where things live

| What you want to change | Open this file | Look for |
| --- | --- | --- |
| Player speed, ball bounce, shot power | `src/sim.js` | `RUN_SPEED`, `GRAVITY`, `SHOT_MAX` near the top |
| Teams you can pick | `src/sim.js` | `TEAM_LIST` |
| Squad names and stats | `src/squads.js` | each team's player list |
| Stadiums (grass, beach, snow, night) | `src/settings.js` and `src/render.js` | the Stadium setting, then the STADIUM section |
| Goal celebrations (slide, flip, spin, point) | `src/settings.js` and `src/render.js` | the Goal celebration setting, then `celebrationPose` |
| Weather and night games | `src/settings.js` and `src/sim.js` | Weather and Night game, then `setMatchAtmosphere` |
| Menus, Cup, 1 player, 2 players | `src/offline_shell.js` and `src/offline_template.html` | the menu sections |
| Settings screen | `src/settings.js` | `SETTINGS_TABS` |
| Career, coins, upgrades, daily challenges, kit creator | `src/progress.js` | the section comments |
| Sounds | `src/sound.js` | `Sound` |
| Flags | `src/flags.js` | the drawing for each team |
| Online play | `online.html`, `src/p2p_net.js`, `src/client_tail.js` | host, join, room code |
| Username and password accounts | `src/cloud_account.js` and `src/supabase_config.js` | the publishable key only |
| Leaderboard | `src/leaderboard.js` | the opt-in switch |
| Family help page | `help/index.html` | leave this page as it is |

## How the build puts the game together

`python3 build.py` does four jobs:

1. Glues the `src/` files into `soccer.html`, the offline game in one file.
2. Writes `game.js` (the match rules) and `online.js` (online play) at the repo root.
3. Updates the copies in `multiplayer/public/`.
4. Runs `tools/build_pages.py`, which writes `index.html`, `online.html`, and `sw.js` for the website.

The iPhone app keeps its own copy in `ios/App/App/public/`. After a build, those files need the same game, plus `native.js`.

## A few safe first edits

- To make players a bit faster, change `RUN_SPEED` in `src/sim.js`.
- To add a stadium choice, add it to the Stadium list in `src/settings.js`, then draw it in `src/render.js`.
- To change a menu button, look in `src/offline_template.html`.
- After any edit, run `python3 build.py` and open `index.html`.

The service worker cache name is in `tools/build_pages.py`. Bump it when the saved game files change, so a phone loads the new version. The help page at `/help/` is never cached by that worker.
