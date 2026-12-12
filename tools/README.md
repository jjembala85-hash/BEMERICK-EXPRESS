# BX News tools

Helper scripts used to run the site from this computer: adding stories,
adding photos, checking the site, and the Oracle server. They are kept here
so every one of them is tracked in git.

**Safety rules**
- Every tool works on the **live site** (database "Neon main") unless you add
  `--dev`, which uses the dev database from `app/.env.local` instead.
- No password or key is ever stored in this folder. Tools read them from the
  secrets folder outside the project, `C:\Users\<you>\.bx-secrets\`
  (or the folder named in the `BX_SECRETS` setting), and photo-storage keys
  from `app/.env.local`.
- Run every command from the project folder (`BEMERICK EXPRESS`). The tools use
  the app's packages, so run `npm install` in `app/` once first.

## stories/: adding news

| File | What it does |
|---|---|
| `publish-stories.mjs` | Publishes stories and bulletins from a JSON file, exactly as the newsroom's "Publish now" would. Skips any headline that already exists. Try with `--dry-run` first. |
| `add-live-streams.mjs` | Puts YouTube live streams on air (edit the list inside first). |
| `list-recent-stories.mjs` | Lists stories published in the last 12 days (or `N` days), to avoid repeats. |
| `edit-story-text.mjs` | Replaces one exact piece of text in a live story, with a revision and audit entry. |
| `owner-approved-cleanup-2026-12-12.mjs` | Record of the 12 Dec clean-up (D-060): BX News Desk byline, 7 section moves, tag merges and capitals. Already run. |
| `published/<date>/` | The story files published on that date, one per section, kept as a record. |

Story file format (a JSON list):

```json
[{ "section": "business", "type": "news", "headline": "…", "standfirst": "One sentence.",
   "body": ["Paragraph 1", "Paragraph 2"], "sources": [{ "name": "Nile Post", "url": "https://…" }],
   "tags": ["URA"], "publishedAt": "2026-12-12T09:00:00+03:00", "youtubeVideoId": "only for bulletins" }]
```

Sections: uganda, politics, business, sports, world, opinion, technology,
education, health, security, entertainment. Types: news, analysis, opinion,
feature, bulletin, photo_story, sponsored.

## photos/: free-licence photos (Wikimedia Commons)

| File | What it does |
|---|---|
| `find-commons-photos.mjs` | Searches Commons and saves candidate photos into `photo-candidates/`. |
| `add-lead-photos.mjs` | Uploads chosen photos and sets them as the lead photo of stories that have none. |
| `add-bulletin-pictures.mjs` | Gives video bulletins with no photo the video's own picture, copied into our library (`--dry-run` to preview). |
| `add-phone-sizes.mjs` | Adds 320/640/800/1200 px sizes to every library photo so phones download less (`--dry-run`, `--limit N`). |
| `add-body-photos.mjs` | Uploads chosen photos and places them inside story text. |
| `make-contact-sheet.mjs` | One image of several library photos side by side, for checking them. |
| `recrop-photo.mjs` | Re-crops a library photo from its Commons original. |
| `fix-photo-credit.mjs` | Corrects a photo credit everywhere it appears. |
| `swap-body-photo.mjs` | Replaces one photo inside a story's text with another library photo. |

Credit format: `Author / Wikimedia Commons, licence (file photo)`. The site shows it as "Photo: …".

## checks/: checking the site

| File | What it does |
|---|---|
| `check-photos.mjs` | Messy credits, in-body photos per section, repeated photos, photos missing from the library. |
| `fix-file-photo-credits.mjs` | Changes "File photo: Author / …" credits to the house format. |
| `browser-test-body-photos.mjs` | Browser test of the editor's in-story Photo button. |
| `browser-test-news-leads.mjs` | Browser test of Newsroom → News leads. |
| `browser-test-video-player.mjs` | Browser test of the video player: small window, Back to video, Close, stops when leaving. |
| `remove-test-accounts.mjs` | Removes leftover "E2E Writer/Editor" browser-test sign-ins (never one with stories). Run on live 12 Dec 2026. |
| `find-repeated-sources.mjs` | Lists stories whose Sources line names the same outlet twice (read only). |
| `system-check-2026-12-12-cleanup.mjs` | Record of the 12 Dec clean-up (D-059): cleared the old homepage lead pin, deleted 2 test photos. Already run. |

The browser tests need the app built and started on port 3100
(`npm run build` then `npx next start -p 3100` in `app/`), Microsoft Edge, and
`npm install --no-save playwright-core` in `app/`. They sign in with
`app/admin-login.local.txt` and save nothing (the leads test marks one dev lead as taken).

## server/: Oracle Cloud server (D-056)

These are Python scripts and need the `oci` package (`pip install oci pynacl`).

| File | What it does |
|---|---|
| `create-oracle-server.py` | Keeps asking Oracle for the free server every 2 minutes until it gets one; writes the address to `server-result.txt`. |
| `check-oracle-server.py` | Shows whether the server exists, its state and address. |
| `open-web-ports.py` | Opens ports 22, 80 and 443. |
| `check-oracle-account.py` | Shows the account type (Free Trial or Pay As You Go). |
| `check-oracle-budget.py` | Shows the US$1 budget alert and spending. |
| `set-github-secret.py` | Saves a value as an encrypted GitHub Actions secret. |

## records/

| File | What it holds |
|---|---|
| `photo-credits-lead.csv` | Every lead photo added by the tools: story, Commons page, author, licence, credit. |
| `photo-credits-in-body.csv` | The same for photos inside story text. |

## Not here

The news-leads bot that runs every 2 hours is part of the app
(`app/scripts/collect-news.ts`, `.github/workflows/news-leads.yml`, D-058).
