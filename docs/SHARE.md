# Set up Gift List for your own family

Gift List is a private gift-list app for two people (or a few): shared lists, people with birthdays and other dates, a "Buy now" shortlist, and price watching. This guide sets up **your own private copy**: your lists live in a Google Sheet in **your** Google account, and only the people you choose can use it.

There are two ways. Most people should use **Way 1**.

| | Way 1: use the shared app with your own data | Way 2: your own complete copy |
|---|---|---|
| Time | about 20 minutes, on a computer | about 45 minutes |
| You need | a Google account | a Google account and a GitHub account |
| Your data | in your Google account only | in your Google account only |
| App updates | screens update by themselves; you paste backend updates when told | you copy updates yourself, if you want them |

Either way, your lists, people and purchases go straight from your phone to your Google account. Nobody else can see them.

---

## Way 1: use the shared app with your own data

The app's screens come from `https://adam-z-n.github.io/Gift-giving-tracker/`. You make your own "backend": a small Google script plus a Google Sheet that hold your data.

### 1. Make the backend (Google Apps Script)
1. On a computer, go to [script.google.com](https://script.google.com), sign in with the Google account that will hold your data, and click **New project**. Rename it "Gift List backend" (click "Untitled project" at the top).
2. Click the gear on the left (**Project Settings**) and tick **Show "appsscript.json" manifest file in editor**.
3. Click **< >** (Editor) on the left. Open `appsscript.json`, delete everything in it, and paste in the contents of [this file](https://github.com/adam-z-n/Gift-giving-tracker/blob/main/apps-script/appsscript.json). (On that page, the copy button is at the top right of the file.)
4. Open `Code.gs`, delete everything in it, and paste in the contents of [this file](https://github.com/adam-z-n/Gift-giving-tracker/blob/main/deploy/Code.gs). Save with ⌘S (Mac) or Ctrl+S (Windows).

### 2. Add your settings
1. Go to **Project Settings** (the gear) → scroll to **Script Properties** → **Add script property**. Add these three:

| Property | Value |
|---|---|
| `ALLOWED_EMAILS` | the Gmail addresses of everyone who'll use it, separated by commas, like `sam@gmail.com, alex@gmail.com` |
| `AUTH_MODE` | `device` |
| `APP_URL` | `https://adam-z-n.github.io/Gift-giving-tracker/` |

2. Click **Save script properties**.

### 3. Create your spreadsheet
1. Back in the Editor, pick **setup** from the function menu at the top (next to **Debug**) and click **Run**.
2. Google asks you to authorize. Choose your account, then **Advanced → Go to Gift List backend (unsafe)** → **Allow**. It says "unsafe" only because it's your own script that Google hasn't reviewed.
3. The log at the bottom shows a link to a new Google Sheet called **Gift List data**. That's where your data lives.

### 4. Publish the backend
1. Click **Deploy → New deployment**. Click the gear next to "Select type" and choose **Web app**.
2. Set **Execute as: Me** and **Who has access: Anyone**. ("Anyone" lets your phones reach it. Every request is still checked, and only your set-up phones get any data.)
3. Click **Deploy** and copy the **Web app URL**. It ends in `/exec`.
4. Go back to **Project Settings → Script Properties** and add one more: `BACKEND_URL` = the Web app URL you just copied. Save.

### 5. Keep it quick (recommended)
1. In the Editor, pick **installKeepWarm** from the function menu and click **Run**. Allow access if asked.
2. This runs a small job every 10 minutes so the app loads faster. Run it once only. Running it again is harmless.

### 6. Set up your phones
1. In the Editor, pick **makeSetupLinks** and click **Run**. The log shows one setup link per email. **Each link works once, for 7 days. Treat it like a password.** Send each person theirs privately.
2. On each iPhone:
   1. Open `https://adam-z-n.github.io/Gift-giving-tracker/` in Safari, tap **Share → Add to Home Screen**.
   2. Open your setup link in Safari and tap **Copy code**.
   3. Open **Gift List from the Home Screen**, tap **Paste**, then **Set up this phone**.

That's it. Start on the **People** tab: add the people you buy for and their dates, then make lists.

### Optional: price search
To search stores for prices, make a free [SerpApi](https://serpapi.com) account (250 searches a month, no card needed). Copy your API key and add the Script Property `SERPAPI_KEY` = your key. Keep this key private.

### When there's an update
- The app's screens update on their own.
- Some updates also change the backend. When you're told there's one:
  1. Copy [`deploy/Code.gs`](https://github.com/adam-z-n/Gift-giving-tracker/blob/main/deploy/Code.gs) into your `Code.gs` again and save. If you're told `appsscript.json` changed, paste [it](https://github.com/adam-z-n/Gift-giving-tracker/blob/main/apps-script/appsscript.json) in too.
  2. Click **Deploy → Manage deployments → ✏️ (Edit) → Version: New version → Deploy**. Always edit the existing deployment. A **new deployment** would change your Web app URL and disconnect your phones.
- If something new doesn't work, your backend is probably behind. Install the latest one.

### Good to know
- **Your data:** it's in the **Gift List data** sheet in your Google account. Don't rename the tabs or column headings. Adding rows by hand works, but use the app where you can.
- **Lost phone:** in the sheet's **Devices** tab, set **revoked** to `TRUE` on that phone's row, or delete the row. To lock someone out entirely, remove their email from `ALLOWED_EMAILS`.
- **Adding a person to the app:** add their email to `ALLOWED_EMAILS`, run **makeSetupLinks**, and send them their link.
- **Trust:** with Way 1, the app's screens come from Adam's site, so you're trusting that site, the same way you trust any web app. Your data never passes through it. If you'd rather not depend on it, use Way 2.

---

## Way 2: your own complete copy

This gives you your own copy of everything, including the app's screens, on your own GitHub account.

1. Make a free [GitHub](https://github.com) account if you don't have one.
2. Open [adam-z-n/Gift-giving-tracker](https://github.com/adam-z-n/Gift-giving-tracker) and click **Use this template → Create a new repository**. (If you only see **Fork**, use that instead.) Keep the name, or pick your own.
3. In your new repository, go to **Settings → Pages → Source: GitHub Actions**. Your app's address will be `https://<your-github-name>.github.io/<repository-name>/`.
4. Do steps 1–4 of Way 1, with one change: set `APP_URL` to **your** app's address. Skip `BACKEND_URL`.
5. In your repository, open `web/config.js`, click the pencil to edit, and paste your **Web app URL** into `API_URL`. Leave `AUTH_MODE: 'device'`. Click **Commit changes**. Your app republishes in about a minute (watch the **Actions** tab).
6. Do steps 5 and 6 of Way 1, using **your** app's address.

To get updates later, copy changed files from the original repository, or ask whoever's helping you. The full technical notes are in the [README](../README.md).
