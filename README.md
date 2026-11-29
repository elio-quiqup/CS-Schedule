# CS Days Off

A small static web app where each CS agent picks **one extra fixed day off per month** from a month calendar. Each date has a capacity; full or blocked dates cannot be picked. Everyone sees open/full dates and counts (and names, if enabled). Admins also get Overview, Capacity, Agents and Settings tabs. Plain HTML/CSS/vanilla JS, no build step. Backend: Supabase (already deployed; this repo is frontend only).

The same folder works as a **GitHub Pages site** and as an **unpacked Chrome extension (Manifest V3)**. All JS is in local files (no inline scripts, no CDN, no remote fonts).

## Deploy to GitHub Pages
1. Push this folder to a repo (root of the branch, or a `/docs` folder).
2. Repo Settings > Pages > Deploy from branch > pick the branch and folder.
3. Open `https://<user>.github.io/<repo>/`.

## Load as a Chrome extension
1. Open `chrome://extensions`, enable Developer mode.
2. Load unpacked > select this folder.
3. Click the toolbar icon: the app opens in a tab (an already open tab is reused).

## First-run admin setup
Open the app. If no admin exists, it shows "Set up the admin account": enter name, email and password (twice). That creates the first admin and signs you in. After that, add agents under **Agents > Add agent** (use Generate for a temporary password and share it; agents can change it from the account menu). Then review **Settings** (window, timezone, names) and **Capacity** (weekday limits, per-date overrides).

## Config
`config.js` holds the Supabase URL, publishable key and team name. Accent colour: `--accent` in `styles.css`. Week start: `CS.WEEK_START` in `util.js`.

## Dev preview
`index.html?demo=1` runs entirely on in-memory fake data (no network). Add `&as=agent` for the agent view, `&mine=1` for an existing pick, `#overview` / `#capacity` / `#agents` / `#settings` for admin tabs. Code lives in `demo.js` only.
