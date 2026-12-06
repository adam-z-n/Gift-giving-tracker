# Gift List

A private gift-list app for the two of us: lists with links, price watching across stores, a "Buy now" shortlist, and gift ideas on request. It runs on our iPhones from the home screen.

- **App (front end):** this repo's `web/` folder, published free by GitHub Pages.
- **Backend:** a Google Apps Script (`apps-script/` folder) that reads and writes a Google Sheet.
- **Who can use it:** only the two Google accounts on the allowlist.

The project brief and all design decisions are in [`CLAUDE.md`](CLAUDE.md).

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
4. For each `.js` file in [`apps-script/`](apps-script) (`Api`, `Auth`, `Db`, `Schema`, `Setup`), click **+ → Script**, name it the same (without `.js`), and paste the file's contents. Delete the starter `Code.gs`.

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

### 7. Put it on your iPhones
1. On each iPhone, open the site address in **Safari** and tap **Sign in with Google**.
2. You should land on **Buy now** with a green **Connected** card.
3. Tap **Share → Add to Home Screen**. Open Gift List from the home screen and sign in once more there (the home-screen app keeps its own sign-in).

---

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
After changing anything in `apps-script/`, paste the changed files in (or run `clasp push`). Then go to **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. Editing the existing deployment keeps the same web app URL, so `config.js` doesn't change.

## Developing
- Tests for the sign-in checks: `node --test tests/*.test.js`. These need Node 18 or newer and nothing to install.
- To try the front end on a computer, serve `web/` with any static server (for example `python3 -m http.server -d web 8080`). Google sign-in only works from an origin you've authorized, so add `http://localhost:8080` to the OAuth client's JavaScript origins if you want to sign in locally.
