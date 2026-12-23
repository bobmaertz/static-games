# static-games

The games at **https://games.bobmaertz.com**. **Everything merged to `main` here goes on the public internet.** Games that should stay at home belong in the `games` repo instead.

| Game | What it is |
| --- | --- |
| [`queen-city-christmas/`](queen-city-christmas/) | An 8-bit holiday adventure RPG from the airport to Covington Yard: eight neighborhoods, buildings you can walk into, a free streetcar, seven side quests and a hand of Shanghai Rum. Its places, people and words are plain data in the first script block. |
| [`second-pressing/`](second-pressing/) | An 8-bit record hunt in six levels: follow the music, search the houses, find the hidden shop and match the hummed tune. Add the player and the brother who beat them to the link to personalize it, as in `/second-pressing/#Sam+Alex`; names never go in the repo. Levels and tunes are plain data at the top of the script. |

## Play and test

```sh
npm run serve        # http://127.0.0.1:4173/
npm ci
npx playwright install --with-deps chromium webkit
npm test             # desktop Chromium and iPad Safari (WebKit)
```

## Deploy

A push to `main` runs the tests. If they pass, `scripts/build-site.sh` collects the pages into `dist/` and Wrangler uploads it to the Cloudflare Pages project `static-games`.

One-time setup:

1. Add two Actions secrets: `CLOUDFLARE_API_TOKEN` (permission: Account, Cloudflare Pages, Edit) and `CLOUDFLARE_ACCOUNT_ID`.
2. Run the workflow. The first run creates the Pages project.
3. In the Pages project, open Custom domains and add `games.bobmaertz.com`.

Roll back from the project's Deployments list.

## Add a game

1. Put it in `<name>/index.html`: one self-contained file, no libraries, nothing loaded from other sites. The site's headers block outside resources.
2. Add `<name>/cover.png` (640 by 360) and a card in the root `index.html`.
3. Add `tests/<name>.spec.js`.
4. Check it for names and other private details. It will be public.

## License

Copyright 2026 Bob Maertz, all rights reserved. See [LICENSE](LICENSE).
