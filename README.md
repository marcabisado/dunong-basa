# Dunong Basa

Bible-based reading-fluency web app for Filipino children and older beginners, live at https://basa.dunong.org.

Files: `index.html` (the landing page), `bihasa/` (the reading app, see below), `sw.js` (offline cache; bump `CACHE` on every change), `manifest.webmanifest`, icons, and `CNAME` for the custom domain. Served by GitHub Pages from the `main` branch.

## Bihasa files

- `bihasa/index.html`: screens, styles and app logic.
- `bihasa/stories/month-01.js` to `month-12.js`: the stories, four lessons per file. Months 1 to 5 are complete; months 6, 8, 11 and 12 have one story each (Lessons 24, 32, 41 and 46); months 7, 9 and 10 are not written yet.
- `bihasa/stories-fil/`: the Filipino versions, same fields, one file per month. `bihasa/filipino.js`: the English and Filipino switch and the Filipino reading. Its results stay in their own list (`data.fil`), apart from English levels, goals and church records.
- `bihasa/checks.js`: placement and quarterly check passages. `bihasa/skits.js`: Readers' theater.
- `bihasa/audio.js`: the one place that speaks. It plays the recorded clip listed in `bihasa/audio/clips.js`, or uses the phone's own voice when there is none.
- `bihasa/downloads.js`: saving recorded audio on the phone, by month.
- Recorded audio is made by `tools/bihasa_audio.py` (run by `.github/workflows/bihasa-audio.yml` when `tools/audio/run.json` changes on a working branch) and packed for the app by `tools/bihasa_audio_pack.py`.
- `bihasa/phrasing.js`: works out phrases, question endings and dialogue from the text. `KEEP` and `PART` at the top hold corrections by eye.
- `bihasa/expression.js`: echo reading, phrase marks, expression practice, skit voices and "practice my part". Nothing in it is scored or saved with the readings.
- `bihasa/selfcheck.js`: self-learner timed reading and marking. `bihasa/listen.js`: automatic listening, on-device only.
- `bihasa/record.js`: record and hear myself. Recordings stay on the phone, in their own database (`bihasa-recordings`).

After changing or adding any `.js` file here, run `python3 tools/bihasa_files.py` (it stamps each file's version into `index.html`), then bump `CACHE` in `sw.js`.

## Central records (api.dunong.org)

`api/` is a Cloudflare Worker with a D1 database that keeps each church's or Christian school's records separate.
Organizations ask to join in the app; the Dunong admin approves them at https://basa.dunong.org/#admin.
Tutors join with their organization's code; coordinators sign in with the code and PIN.
`.github/workflows/deploy-api.yml` deploys it on every change under `api/`, using the repository secrets
`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `DUNONG_ADMIN_KEY`.

## Dunong Laro

The same Worker serves Dunong Laro (laro.dunong.org): shared leaderboards (`/v1/laro/scores`, table `game_scores`) and Bible Bakbakan surveys, church accounts, saved question sets and the public library (`/v1/laro/feud/*`, tables `feud_surveys`, `feud_answers`, `feud_churches`, `feud_sessions`, `feud_sets`; surveys are erased after 90 days). See the dunong-laro README.

## Dunong sites strip

The "Bahagi ng Dunong" block just before `</body>` (between `<!-- dunong-family -->` comments) links all six Dunong sites: Balitang Panalo, Dunong Basa, Dunong Agapay, Dunong Laro, Dunong Bantay and Dunong Asenso. The same block is on every Dunong site; change it in all six repos together.

## Dunong bar

`tools/dunong_bar.py` puts the Dunong lamp bar at the top of every page that has the Dunong strip. After adding or changing a page, run `python3 tools/dunong_bar.py . basa`.

## Home-screen invite

`assets/install-card.js` is an exact copy of `assets/install-card.js` in `dunong-hub`: change it there first, then copy it to every site. Bihasa shows it on its two home pages after the first finished reading, never on a child's page. Bump `CACHE` in `sw.js` after changing it.
