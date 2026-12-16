# recipe-book

The family recipe book. It's a static site on GitHub Pages with a Google Sheet as the database,
behind a shared family password. Family members sign in once with their name and the password,
then add recipes (typed in, or imported from a link) and leave notes. Nobody but the maintainer
needs a GitHub account.

- Why it's built this way: [`docs/decisions/`](docs/decisions/README.md)
- What's next: [`docs/ROADMAP.md`](docs/ROADMAP.md)

## First-time setup

### 1. The real backend

1. Create a new Google Sheet, e.g. "Family Recipes".
2. Open **Extensions → Apps Script**. Delete the starter code, paste in all of [`Code.gs`](Code.gs),
   and save.
3. In the function picker at the top, choose **setupSheets** and press **Run**. Approve the
   permission prompt. This creates the `Recipes` and `Notes` tabs with their header rows.
4. Open **Project Settings → Script Properties** and add `ACCESS_KEY` with the family password as
   the value.
5. Choose **Deploy → New deployment**, pick type **Web app**, and set *Execute as*: **Me** and
   *Who has access*: **Anyone**. Approve the permission prompt. It includes "connect to an external
   service", which recipe import needs.
6. Copy the **Web app URL** (it ends in `/exec`) and paste it into `PROD_API_URL` in `app.js`.

### 2. The test backend (for local previews)

1. In the real Sheet, choose **File → Make a copy**. Name it something like "Family Recipes (TEST)".
   The copy brings its own copy of the Apps Script.
2. In the copy, check **Extensions → Apps Script → Project Settings → Script Properties** for
   `ACCESS_KEY`, and add it if it's missing.
3. Deploy it as a web app with the same settings as above, and paste its URL into `TEST_API_URL`
   in `app.js`. It must be different from `PROD_API_URL`; `npm test` fails if they match.

### 3. GitHub Pages

Push the repo to GitHub, then go to **Settings → Pages → Build and deployment**, choose
**Deploy from a branch**, and pick `main` with `/ (root)`. The site appears at
`https://<username>.github.io/<repo>/` within a minute or two.

The repo can be public. It contains no recipes and no password, only code and the web app URLs.
Without the password, those URLs return nothing.

## Local preview

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000. A local preview always uses the **test backend** (`TEST_API_URL` in
`app.js`), never the real sheet, and shows a "Test data" strip above the header. The hosted site uses
`PROD_API_URL`.

## Backend

The Apps Script code lives in [`Code.gs`](Code.gs). It's attached to the Google Sheet
(**Extensions → Apps Script** in the sheet), and GitHub doesn't deploy it, so after changing it:

1. Paste the new `Code.gs` over the code in the Apps Script editor and save.
2. Choose **Deploy → Manage deployments → ✏️ Edit**, set *Version* to **New version**, and deploy.
   The URL stays the same. (Do this for the test copy first, then the real one.)
3. If the update added Sheet columns, run **setupSheets** once (function picker → Run). It fills in
   any missing header cells and leaves everything else alone.

**The password is not in the code.** It's stored in **Project Settings → Script Properties** as
`ACCESS_KEY`. If that property is missing, the backend rejects every request. To change the password,
change the property; everyone then signs in again with the new one.

### Sheet columns

Each sheet's first row is a header. The code reads columns by position, so keep this order.
Values are stored as plain text.

| Sheet   | Columns |
| ------- | ------- |
| Recipes | `recipe_id`, `title`, `category`, `servings`, `time`, `ingredients`, `steps`, `description`, `source_url`, `image_url`, `added_by`, `timestamp` |
| Notes   | `note_id`, `recipe_id`, `timestamp`, `author_name`, `note_text`, `section`, `line_index`, `line_text` |

`ingredients` and `steps` hold one item per line. A line ending in a colon (`For the sauce:`) is a
section heading. See [decision 0004](docs/decisions/0004-recipe-text-format.md).

The Notes tab holds both kinds of note. With `section` blank, it's a **comment** on the whole recipe.
With `section` set to `ingredients` or `steps`, it's a **note on one line**: `line_index` is that line's
position (counting from 0, headings not counted) and `line_text` is what the line said. See
[decision 0005](docs/decisions/0005-notes-on-lines.md).

You can fix anything directly in the Sheet. To delete a recipe, delete its row (and its notes'
rows, if you want them gone too).

## Tests

The site itself has no build step; `package.json` exists only for the tests.

```sh
npm install
npm test
```

- **Site tests** (`tests/app.test.js`, `tests/backend-config.test.js`) run the real `index.html` +
  `app.js` in [jsdom](https://github.com/jsdom/jsdom) against an in-memory fake of the backend
  (`tests/helpers.js`), so they never touch the real sheet.
- **Backend tests** (`tests/backend.test.js`) run the real `Code.gs` in Node with stand-ins for
  Google's Sheets, URL fetching and other services (`tests/fake-google.js`). Recipe-import
  parsing is tested against `tests/fixtures/` and inline examples of the formats recipe sites use.
