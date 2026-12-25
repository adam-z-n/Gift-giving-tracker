# Gift List

A private gift-list app for the two of us: lists with links, price watching across stores, a "Buy now" shortlist, and gift ideas on request. It runs on our iPhones from the home screen.

- **App (front end):** this repo's `web/` folder, published free by GitHub Pages.
- **Backend:** a Google Apps Script (`apps-script/` folder) that reads and writes a Google Sheet.
- **Who can use it:** only the two Google accounts on the allowlist.

The project brief and all design decisions are in [`CLAUDE.md`](CLAUDE.md).

**Setting it up for another family?** Send them [`docs/SHARE.md`](docs/SHARE.md): a step-by-step guide to running their own private copy, with their own sheet and phones.

---

## One-time setup (about 30–45 minutes, on a computer)

You'll copy a few values between Google and GitHub. Keep a note open for them:

| Value | Looks like | From step |
|---|---|---|
| Site address | `https://adam-z-n.github.io/Gift-giving-tracker/` | 1 |
| Client ID | `1234…apps.googleusercontent.com` | 2 |
| Web app URL | `https://script.google.com/macros/s/…/exec` | 5 |

### 1. Turn on GitHub Pages
1. In this repo on GitHub, go to **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. The site publishes automatically whenever something in `web/` changes on `main`. The address is shown at the top of the Pages settings once the first deploy finishes. You can also trigger it by hand from **Actions → Deploy web app to GitHub Pages → Run workflow**.

### 2. Create the Google sign-in client
1. Go to [console.cloud.google.com](https://console.cloud.google.com) and sign in with the Google account that will own the app.
2. Create a new project (top bar → project picker → **New project**), named for example "Gift List".
3. Open **APIs & Services → OAuth consent screen** (it may be called **Google Auth Platform → Branding/Audience**):
   - User type: **External**. App name: "Gift List". Add your email as support and developer contact.
   - Under **Audience / Test users**, add **both** of our Gmail addresses. While the app is in "Testing", only these accounts can sign in, which is what we want.
4. Open **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**. Name: "Gift List web".
   - **Authorized JavaScript origins:** add `https://adam-z-n.github.io` (no path, no trailing slash).
   - Create it and copy the **Client ID**. There's also a client secret, which we don't need. Don't paste it anywhere.

### 3. Create the backend (Apps Script)
**Option A: copy and paste (no tools needed)**
1. Go to [script.google.com](https://script.google.com) → **New project**. Rename it "Gift List backend".
2. Click the gear (**Project Settings**) and tick **Show "appsscript.json" manifest file in editor**.
3. Back in the editor (**< >**), open `appsscript.json` and replace its contents with [`apps-script/appsscript.json`](apps-script/appsscript.json).
4. Open `Code.gs` and replace everything in it with [`deploy/Code.gs`](deploy/Code.gs). That one file is the whole backend. Save (⌘S / Ctrl+S).

**Option B: clasp (if you're comfortable with a terminal)**
```bash
npm install -g @google/clasp
clasp login
cd apps-script
clasp create --type standalone --title "Gift List backend" --rootDir .
clasp push
```
`clasp create` writes `.clasp.json`, which is ignored by git. To link an existing script instead, copy `.clasp.json.example` to `.clasp.json` and paste in the script ID from Project Settings.

### 4. Add the settings and create the spreadsheet
1. In the Apps Script editor, open **Project Settings → Script Properties → Add script property** and add:
   - `OAUTH_CLIENT_ID`: the Client ID from step 2
   - `ALLOWED_EMAILS`: both Gmail addresses, separated by a comma, like `adam@gmail.com, partner@gmail.com`
2. Back in the editor, choose the file `Setup`, select **setup** in the function menu at the top, and click **Run**.
3. Google will ask you to authorize. Click through **Advanced → Go to Gift List backend (unsafe)**: it's "unsafe" only because it's your own unreviewed script. Allow access.
4. The log at the bottom shows a link to a new Google Sheet called **Gift List data**, with all the tabs, and "Script Properties look good." Running `setup` again later is safe.
5. Share that Google Sheet with your partner (as an editor) if you'd like you both to be able to look at the raw data. The app itself doesn't need this.

### 5. Publish the backend
1. In the Apps Script editor, click **Deploy → New deployment**. Click the gear next to "Select type" and choose **Web app**.
2. **Execute as:** Me. **Who has access:** Anyone.
   "Anyone" is needed so the app can reach it. Every request is still checked: only a valid Google sign-in from one of the allowed emails gets any data.
3. Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).
4. Optional check: open that URL in a browser. You should see `{"ok":true,"data":{"service":"gift-list","signInRequired":true}}`.

### 6. Point the app at the backend
1. On GitHub, open [`web/config.js`](web/config.js) and click the pencil to edit.
2. Paste the **Web app URL** into `API_URL` and the **Client ID** into `GOOGLE_CLIENT_ID`, between the quotes.
3. Commit to `main`. The site redeploys in about a minute (watch the **Actions** tab).

These two values are public by design. The secret keys for later phases (SerpApi, Claude) go only in Script Properties, never in this repo.

### 6b. Keep it quick (recommended)
In the Apps Script editor, pick **installKeepWarm** in the function menu and click **Run** (allow access if asked). It runs a small job every 10 minutes that keeps the backend awake and keeps a ready copy of the sheet, so the app loads faster. Edits made by hand in the sheet show in the app within 10 minutes.

### 7. Put it on your iPhones
Set up each phone with a setup link: see **Phone setup links** below.
(If `AUTH_MODE` in `web/config.js` is `'google'`, instead open the site in Safari, tap **Sign in with Google**, add it to the Home Screen, and sign in once more from there.)

---

## Store prices (SerpApi)

Price search uses [SerpApi](https://serpapi.com)'s Google Shopping results. The free plan allows 250 searches a month and doesn't need a card.

1. Sign up at serpapi.com and copy your **API key** from your account page.
2. In Apps Script, go to **Project Settings → Script Properties**, add `SERPAPI_KEY` with the key as its value, and save.

Until the key is there, the app says price search isn't set up and saves items as links.

- **What uses a search:** each **Search stores** or **Search again** (under **Price watch → Find it at other stores** on an item) (repeating the same search within 6 hours is free), and, from the next update, one per watched item each week.
- **Budget:** searches are counted per month in the **Settings** tab (`serpapi_calls:YYYY-MM`). The add-item screen shows how many are left. At 250 the app stops searching until the next month.
- **Paid plan:** if you ever upgrade SerpApi, set the `SERPAPI_MONTHLY_LIMIT` Script Property to the new number.
- **Links:** store offers open Google Shopping's page for that product, which links on to the store.
- **Your own links don't use searches.** An item can have several links. Turn on **Track price** for a link and the app reads the price from that store's page. **Check price** reads it again. If a store hides its price, you'll be asked to type the price you see.
- **Pasting a link** fills in the name and the search words for you. The app reads the product name from the link, then reads the store page's title once, for free (no searches used), to get the exact name. Some stores block that; then the name comes from the link's own words, so check it reads right. Offers from the link's store are marked **Your link** and ticked, and loosely related results are tucked behind **Show looser matches**.

## Archiving old lists

Once a list's day has passed, open it and tap **Archive** (or **Edit → Archive list** at any time). It disappears from the everyday screens, for both of you if it's shared. To look back, tap **Archived lists** at the bottom of the Lists tab, or on a person's page. Lists are grouped by year, with what was bought. **Move back to Lists** undoes it.

## Phone setup links (how sign-in works now)

Phones don't sign in with Google. Each phone is **set up once** with a private, one-time setup link and then stays connected. Google sign-in is still built in, so switching back is a one-line change (see below).

### Make setup links
1. In Apps Script, open **Project Settings → Script Properties** and add `APP_URL` = `https://adam-z-n.github.io/Gift-giving-tracker/`. You only need to do this once.
2. In the editor, choose **makeSetupLinks** in the function menu at the top and click **Run**.
3. The log shows one link per email in `ALLOWED_EMAILS`. **Each link works once and expires in 7 days.** Send your wife hers privately, for example by text. Treat it like a password.

### Set up a phone
1. Make sure Gift List is on the Home Screen (open the site in Safari, then **Share → Add to Home Screen**).
2. Open the setup link. Safari shows a **Copy code** button: tap it.
3. Open **Gift List from the Home Screen**, tap **Paste**, then **Set up this phone**.

The Home Screen app keeps its own storage, separate from Safari, so the code has to be pasted there. If you'd rather use Gift List in Safari, tap **Use Gift List here in the browser instead** on the link page.

A phone stays set up until you tap **Disconnect this phone** (on the Ideas tab), delete the Home Screen app, or lock it out as described below. Setting it up again needs a new link.

### Lock a phone out (lost phone, or starting over)
- Open the **Devices** tab in the Gift List data sheet. Find the phone by its email and label, then set **revoked** to `TRUE` or delete the row.
- Or remove that email from `ALLOWED_EMAILS` to lock out all of that person's phones.
- Either way takes effect within 5 minutes.

The sheet only ever holds scrambled fingerprints (hashes) of codes and device keys, never the codes or keys themselves. Seeing the sheet isn't enough to get in.

### Switching back to Google sign-in
1. On GitHub, edit [`web/config.js`](web/config.js) and change `AUTH_MODE: 'device'` to `AUTH_MODE: 'google'`. Commit to `main`.
2. That's it: the backend accepts both by default. Keep the Google sign-in client from step 2 of setup in place so this keeps working.

Optional: the `AUTH_MODE` **Script Property** controls what the backend accepts: `both` (the default when it isn't set), `device` or `google`. Setting it to `device` turns Google sign-in off completely; `google` turns setup links off.

## Troubleshooting

| What you see | What to do |
|---|---|
| "GOOGLE_CLIENT_ID is not set" or "API_URL is not set" | Step 6 isn't done, or the deploy hasn't finished yet. |
| The Google button says the app isn't authorized, or shows an origin error | In step 2, the JavaScript origin must be exactly `https://adam-z-n.github.io`. Changes can take a few minutes to apply. |
| "Access blocked: app is in testing" | Add that Gmail address under **Test users** (step 2.3). |
| "This Google account is not allowed to use Gift List" | Add the email to `ALLOWED_EMAILS` (step 4), or sign in with the other account. |
| "The server sent something unexpected…" | The deployment's **Who has access** isn't "Anyone" (step 5), or the URL is wrong. |
| "The server is missing OAUTH_CLIENT_ID" | Add it to Script Properties (step 4). |
| Sign-in works in Safari but not from the home-screen icon | Tell Claude. This is the known risk with Google sign-in in iPhone home-screen apps, and there's a fallback. |

## Updating the backend later
Each update that changes the backend says so in its pull request. To install it:
1. On GitHub, open [`deploy/Code.gs`](deploy/Code.gs) and copy it (the copy icon at the top right of the file).
2. In the Apps Script editor, open `Code.gs`, select everything, paste, and save.
   (Older setups had five files: `Api`, `Auth`, `Db`, `Schema`, `Setup`. Delete those first, using ⋮ → Delete next to each, and create a `Code` file if you don't have one. Two copies of the same code can't live side by side.)
3. If [`apps-script/appsscript.json`](apps-script/appsscript.json) changed, paste it into `appsscript.json` too.
4. **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy.** Editing the existing deployment keeps the same web app URL, so `config.js` doesn't change.

New tabs and columns are added to the sheet automatically. You don't need to run `setup` again.

After a front-end update is merged, phones pick up the new version the next time the app is opened or brought back to the foreground.

## Developing
- **Tests:** `node --test tests/*.test.js` (Node 18 or newer; nothing to install). They cover the sign-in checks, the sharing rules, input checks, date math, and every backend action. The actions run against an in-memory copy of the sheet (`tests/fake-gas.js`).
- **Try the whole app locally, with no Google setup:** `node tools/dev-server.js`, then open http://localhost:8080. It runs the real backend code against an in-memory sheet. Sign-in is faked, so use it with a browser automation tool or a stubbed Google script.
- **After changing anything in `apps-script/`**, run `node tools/bundle.js` to rebuild `deploy/Code.gs`. A test fails if you forget.
- **Deploys** stamp the commit id into `web/index.html` and `web/version.json` (see `.github/workflows/pages.yml`). The app compares the two and reloads itself when a newer version is live.
