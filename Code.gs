/**
 * @OnlyCurrentDoc
 */

// ============================================================
// The shared family password is NOT stored in this file, so it can live on GitHub.
// Set it in the Apps Script editor: Project Settings -> Script Properties -> ACCESS_KEY.
// ============================================================
function getAccessKey() {
  return PropertiesService.getScriptProperties().getProperty("ACCESS_KEY");
}

// Column order for each sheet. The code reads and writes by position, so keep the sheets in this order.
const RECIPE_COLUMNS = [
  "recipe_id", "title", "category", "servings", "time", "ingredients", "steps",
  "description", "source_url", "image_url", "added_by", "timestamp"
];
// A note with a blank section is a comment on the whole recipe. A note with section "ingredients"
// or "steps" is attached to one line, remembered by position and text (see docs/decisions/0005).
// Each person has at most one note per line (docs/decisions/0009).
const NOTE_COLUMNS = ["note_id", "recipe_id", "timestamp", "author_name", "note_text", "section", "line_index", "line_text"];
const NOTE_SECTIONS = ["", "ingredients", "steps"];
// One row per person per favorite recipe (docs/decisions/0010).
const FAVORITE_COLUMNS = ["recipe_id", "person_name", "timestamp"];
// The same, for each person's "Want to try" list (docs/decisions/0014).
const WANT_TO_TRY_COLUMNS = ["recipe_id", "person_name", "timestamp"];
// One row per tag per recipe, shared by everyone, with who added it (docs/decisions/0013).
const TAG_COLUMNS = ["recipe_id", "tag", "added_by", "timestamp"];
const MAX_TAG_LENGTH = 40;
// One row per person: the handwriting and pen color their notes are written in (docs/decisions/0011).
const PEOPLE_COLUMNS = ["person_name", "handwriting", "pen", "timestamp"];
// Recipes deleted from the site, kept so a mistake can be undone (docs/decisions/0012). Who deleted
// it and when come first, so the rest of the row lines up with Recipes even if Recipes gains columns.
const DELETED_RECIPE_COLUMNS = ["deleted_at", "deleted_by"].concat(RECIPE_COLUMNS);
// The choices the site offers; app.js and style.css have the same lists.
const HANDWRITINGS = ["caveat", "kalam", "patrick", "apple", "nanum"];
const PENS = ["blue", "black", "sepia", "red", "green", "purple"];

// Fields a person can fill in or edit; the rest are set by the server.
const EDITABLE_RECIPE_FIELDS = [
  "title", "category", "servings", "time", "ingredients", "steps", "description", "source_url", "image_url"
];

// Run this from the Apps Script editor (choose setupSheets, then Run) to create the Recipes,
// Notes, Favorites, Want to try, People and Tags tabs with their header rows. Run it again after an update adds
// columns or tabs: it fills in any blank header cells and leaves everything else alone.
function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  [["Recipes", RECIPE_COLUMNS], ["Notes", NOTE_COLUMNS], ["Favorites", FAVORITE_COLUMNS], ["Want to try", WANT_TO_TRY_COLUMNS], ["People", PEOPLE_COLUMNS], ["Tags", TAG_COLUMNS]].forEach(function (pair) {
    const sheet = ss.getSheetByName(pair[0]) || ss.insertSheet(pair[0]);
    const header = sheet.getLastRow() ? sheet.getDataRange().getValues()[0] : [];
    pair[1].forEach(function (name, i) {
      if (!String(header[i] === undefined ? "" : header[i]).trim()) sheet.getRange(1, i + 1).setValue(name);
    });
    sheet.setFrozenRows(1);
  });
}

// Run this once from the Apps Script editor (choose removeOlderLineNotes, then Run) after updating
// to one note per person per line. Where someone wrote several notes on the same line, it keeps
// their latest and moves the older ones to a "Removed notes" tab, so nothing is lost. The
// Execution log lists what moved. Running it again does nothing.
function removeOlderLineNotes() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = ss.getSheetByName("Notes");
    const rows = sheet.getDataRange().getValues();
    const older = [];
    for (let i = 1; i < rows.length; i++) {
      const note = rowToObject(rows[i], NOTE_COLUMNS);
      if (!note.section) continue;
      for (let j = 1; j < rows.length; j++) {
        if (j === i) continue;
        const other = rowToObject(rows[j], NOTE_COLUMNS);
        // A later note from the same person on the same line (or a tie that comes after it).
        if (sameLineAndAuthor(other, note) && (other.timestamp > note.timestamp || (other.timestamp === note.timestamp && j > i))) {
          older.push(i);
          break;
        }
      }
    }
    if (!older.length) {
      Logger.log("Nothing to remove: everyone has at most one note per line.");
      return;
    }

    const removed = ss.getSheetByName("Removed notes") || ss.insertSheet("Removed notes");
    if (!removed.getLastRow()) writeRow(removed, 1, NOTE_COLUMNS);
    older.forEach(function (i) {
      appendTextRow(removed, NOTE_COLUMNS.map(function (c, k) { return cellText(rows[i][k]); }));
      Logger.log("Moved " + rows[i][3] + "'s older note on \"" + rows[i][7] + "\": " + rows[i][4]);
    });
    // Bottom row first, so the row numbers above stay put.
    older.slice().reverse().forEach(function (i) {
      sheet.deleteRow(i + 1);
    });
    Logger.log("Moved " + older.length + " older note(s) to the Removed notes tab.");
  } finally {
    lock.releaseLock();
  }
}

function cellText(value) {
  if (value instanceof Date) return value.toISOString();
  return value === null || value === undefined ? "" : String(value);
}

function rowToObject(row, columns) {
  const obj = {};
  columns.forEach(function (name, i) {
    obj[name] = cellText(row[i]);
  });
  return obj;
}

// Writes one row as plain text. Without the "@" format, Sheets treats values the way it treats
// typing: "4/6" servings becomes a date and an ingredient line like "- 2 eggs" or "=..." becomes a formula.
function writeRow(sheet, rowNumber, values) {
  sheet.getRange(rowNumber, 1, 1, values.length).setNumberFormat("@").setValues([values]);
}

function appendTextRow(sheet, values) {
  writeRow(sheet, sheet.getLastRow() + 1, values);
}

function sameName(a, b) {
  return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
}

// Line text compared the way the site matches notes to lines: ignoring case and extra spaces.
function comparableLine(text) {
  return String(text || "").replace(/\s+/g, " ").trim().toLowerCase();
}

// True if two notes are the same person's notes on the same line of the same recipe.
function sameLineAndAuthor(a, b) {
  return Boolean(a.section) &&
    String(a.recipe_id) === String(b.recipe_id) &&
    a.section === b.section &&
    comparableLine(a.line_text) === comparableLine(b.line_text) &&
    sameName(a.author_name, b.author_name);
}

function isWebUrl(value) {
  return /^https?:\/\/\S+$/i.test(String(value || ""));
}

// Trims every editable field and drops links that aren't http(s), so the site never renders
// something like a javascript: link.
function cleanRecipeInput(input) {
  const src = input || {};
  const out = {};
  EDITABLE_RECIPE_FIELDS.forEach(function (field) {
    out[field] = String(src[field] === undefined || src[field] === null ? "" : src[field])
      .replace(/\r\n/g, "\n")
      .trim();
  });
  if (!isWebUrl(out.source_url)) out.source_url = "";
  if (!isWebUrl(out.image_url)) out.image_url = "";
  return out;
}

function recipeToRow(recipe) {
  return RECIPE_COLUMNS.map(function (name) {
    return recipe[name] === undefined ? "" : recipe[name];
  });
}

function newId() {
  return Utilities.getUuid().slice(0, 8);
}

function readRecipes(ss) {
  const rows = ss.getSheetByName("Recipes").getDataRange().getValues();
  const recipes = [];
  for (let i = 1; i < rows.length; i++) {
    if (!rows[i][0] && !rows[i][1]) continue;
    recipes.push(rowToObject(rows[i], RECIPE_COLUMNS));
  }
  return recipes;
}

function readNotes(ss) {
  const rows = ss.getSheetByName("Notes").getDataRange().getValues();
  const notes = [];
  for (let i = 1; i < rows.length; i++) {
    if (!rows[i][0] && !rows[i][4]) continue;
    notes.push(rowToObject(rows[i], NOTE_COLUMNS));
  }
  return notes;
}

// A tab, created with its header row if it isn't there yet, so a feature that adds a tab works
// even before setupSheets has been run after the update.
function sheetWithHeader(ss, name, columns) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    writeRow(sheet, 1, columns);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// Everyone's handwriting and pen, so each note can be shown in its writer's hand. If a name is
// in the tab twice (say, typed in by hand), the site uses the first row, which setPen updates.
function readPeople(ss) {
  const sheet = ss.getSheetByName("People");
  if (!sheet) return [];
  const rows = sheet.getDataRange().getValues();
  const people = [];
  for (let i = 1; i < rows.length; i++) {
    const person = rowToObject(rows[i], PEOPLE_COLUMNS);
    if (person.person_name.trim()) people.push(person);
  }
  return people;
}

// One person's rows from a personal list tab (Favorites or Want to try), which both have the
// columns recipe_id, person_name, timestamp. Names match ignoring capitalization, as everywhere else.
function readPersonalList(ss, sheetName, personName) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || !String(personName || "").trim()) return [];
  const rows = sheet.getDataRange().getValues();
  const found = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rowToObject(rows[i], FAVORITE_COLUMNS);
    if (row.recipe_id && sameName(row.person_name, personName)) found.push(row);
  }
  return found;
}

// Tags are stored lowercase, with spaces as hyphens ("Date night" -> "date-night"), so the same
// tag typed two ways is one tag. app.js does the same.
function normalizeTag(text) {
  return String(text === undefined || text === null ? "" : text)
    .trim()
    .toLowerCase()
    .replace(/^#+/, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, MAX_TAG_LENGTH)
    .replace(/^-+|-+$/g, "");
}

// Every recipe's tags.
function readTags(ss) {
  const sheet = ss.getSheetByName("Tags");
  if (!sheet) return [];
  const rows = sheet.getDataRange().getValues();
  const tags = [];
  for (let i = 1; i < rows.length; i++) {
    const tag = rowToObject(rows[i], TAG_COLUMNS);
    if (tag.recipe_id && normalizeTag(tag.tag)) tags.push(tag);
  }
  return tags;
}

// The 1-based sheet rows where this recipe has this tag (normally one at most).
function findTagRows(sheet, recipeId, tag) {
  const rows = sheet.getDataRange().getValues();
  const found = [];
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(recipeId) && normalizeTag(rows[i][1]) === tag) found.push(i + 1);
  }
  return found;
}

// The 1-based sheet rows where this person put this recipe on a personal list (normally one at most).
function findPersonalListRows(sheet, recipeId, personName) {
  const rows = sheet.getDataRange().getValues();
  const found = [];
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(recipeId) && sameName(rows[i][1], personName)) found.push(i + 1);
  }
  return found;
}

// Puts a recipe on one person's personal list (`on` true) or takes it off, creating the tab if
// it isn't there yet. Adding twice keeps one row; taking off removes every row for that person and
// recipe. Returns an error message, or "" if it worked. Call it while holding the script lock.
function setOnPersonalList(ss, sheetName, columns, payload, on) {
  const person_name = String(payload.author_name || "").trim();
  const recipe_id = String(payload.recipe_id || "");
  if (!person_name) return "Missing your name. Try signing out and back in.";
  if (!recipe_id) return "Missing which recipe.";

  const sheet = sheetWithHeader(ss, sheetName, columns);
  const rows = findPersonalListRows(sheet, recipe_id, person_name);
  if (on && !rows.length) {
    if (!findRowById(ss.getSheetByName("Recipes"), recipe_id)) return "Recipe not found. It may have been deleted.";
    appendTextRow(sheet, [recipe_id, person_name, new Date().toISOString()]);
  }
  if (!on) {
    // Bottom row first, so the row numbers above stay put.
    rows.reverse().forEach(function (rowNumber) {
      sheet.deleteRow(rowNumber);
    });
  }
  return "";
}

// The person's latest note on the same line as `note`, with its 1-based sheet row, or null.
function findLatestLineNote(sheet, note) {
  const rows = sheet.getDataRange().getValues();
  let latest = null;
  for (let i = 1; i < rows.length; i++) {
    const other = rowToObject(rows[i], NOTE_COLUMNS);
    if (!sameLineAndAuthor(other, note)) continue;
    if (!latest || other.timestamp >= latest.note.timestamp) latest = { rowNumber: i + 1, note: other };
  }
  return latest;
}

// Returns the 1-based sheet row whose first column is `id`, or -1.
function findRowById(sheet, id) {
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) return { rowNumber: i + 1, values: rows[i] };
  }
  return null;
}

function doGet() {
  return ContentService
    .createTextOutput("Family Recipe Book API is active.")
    .setMimeType(ContentService.MimeType.TEXT);
}

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);

    // 1. Validate Password (fails closed if the ACCESS_KEY script property isn't set)
    const accessKey = getAccessKey();
    if (!accessKey) {
      return jsonResponse({ ok: false, error: "Server setup: the ACCESS_KEY script property is not set." });
    }
    if (!payload || payload.key !== accessKey) {
      return jsonResponse({ ok: false, error: "Invalid access key." });
    }

    const action = payload.action;
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    // 2. Read-only actions
    if (action === "fetchData") {
      return jsonResponse({
        ok: true,
        recipes: readRecipes(ss),
        notes: readNotes(ss),
        favorites: readPersonalList(ss, "Favorites", payload.author_name),
        want_to_try: readPersonalList(ss, "Want to try", payload.author_name),
        tags: readTags(ss),
        people: readPeople(ss)
      });
    }

    if (action === "importRecipe") {
      return jsonResponse(importRecipeFromUrl(String(payload.url || "").trim()));
    }

    // 3. Write Actions
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);

    try {
      if (action === "addRecipe") {
        const fields = cleanRecipeInput(payload.recipe);
        const added_by = String(payload.author_name || "").trim();
        if (!fields.title) {
          return jsonResponse({ ok: false, error: "A recipe needs a title." });
        }
        if (!added_by) {
          return jsonResponse({ ok: false, error: "Missing your name. Try signing out and back in." });
        }

        const recipe = Object.assign({ recipe_id: newId() }, fields, {
          added_by: added_by,
          timestamp: new Date().toISOString()
        });
        appendTextRow(ss.getSheetByName("Recipes"), recipeToRow(recipe));
        return jsonResponse({ ok: true, recipe: recipe });
      }

      // Anyone in the family can edit any recipe; who added it and when stay the same.
      if (action === "updateRecipe") {
        const sheet = ss.getSheetByName("Recipes");
        const fields = cleanRecipeInput(payload.recipe);
        if (!fields.title) {
          return jsonResponse({ ok: false, error: "A recipe needs a title." });
        }

        const found = findRowById(sheet, payload.recipe_id);
        if (!found) {
          return jsonResponse({ ok: false, error: "Recipe not found. It may have been deleted." });
        }

        const existing = rowToObject(found.values, RECIPE_COLUMNS);
        const recipe = Object.assign(existing, fields);
        writeRow(sheet, found.rowNumber, recipeToRow(recipe));
        return jsonResponse({ ok: true, recipe: recipe });
      }

      // Anyone in the family can delete any recipe, as they can edit one. The row moves to the
      // "Deleted recipes" tab rather than vanishing, so a mistake can be undone by moving it back.
      // Its notes, favorites, want-to-try rows and tags stay put, so they come back with it
      // (docs/decisions/0012).
      if (action === "deleteRecipe") {
        const deleted_by = String(payload.author_name || "").trim();
        const recipe_id = String(payload.recipe_id || "");
        if (!deleted_by) {
          return jsonResponse({ ok: false, error: "Missing your name. Try signing out and back in." });
        }
        if (!recipe_id) {
          return jsonResponse({ ok: false, error: "Missing which recipe." });
        }

        const sheet = ss.getSheetByName("Recipes");
        const found = findRowById(sheet, recipe_id);
        if (!found) {
          return jsonResponse({ ok: false, error: "Recipe not found. It may have already been deleted." });
        }

        // The whole row, including any columns added to the Sheet by hand.
        const row = found.values.map(cellText);
        appendTextRow(sheetWithHeader(ss, "Deleted recipes", DELETED_RECIPE_COLUMNS), [new Date().toISOString(), deleted_by].concat(row));
        sheet.deleteRow(found.rowNumber);
        return jsonResponse({ ok: true, recipe_id: recipe_id });
      }

      if (action === "addNote") {
        const note = {
          note_id: newId(),
          recipe_id: String(payload.recipe_id || ""),
          timestamp: new Date().toISOString(),
          author_name: String(payload.author_name || "").trim(),
          note_text: String(payload.note_text || "").replace(/\r\n/g, "\n").trim(),
          section: String(payload.section || ""),
          line_index: "",
          line_text: ""
        };
        if (!note.recipe_id || !note.author_name || !note.note_text) {
          return jsonResponse({ ok: false, error: "Missing required note fields." });
        }
        if (NOTE_SECTIONS.indexOf(note.section) === -1) {
          return jsonResponse({ ok: false, error: "Notes can only go on ingredients or steps." });
        }
        if (note.section) {
          const raw = payload.line_index;
          const lineIndex = typeof raw === "number" || (typeof raw === "string" && raw.trim()) ? Number(raw) : NaN;
          note.line_text = String(payload.line_text || "").trim();
          if (!(lineIndex >= 0) || Math.floor(lineIndex) !== lineIndex || !note.line_text) {
            return jsonResponse({ ok: false, error: "Missing which line the note is for." });
          }
          note.line_index = String(lineIndex);
        }
        if (!findRowById(ss.getSheetByName("Recipes"), note.recipe_id)) {
          return jsonResponse({ ok: false, error: "Recipe not found. It may have been deleted." });
        }

        // One note per person per line: if they already wrote on this line (say, from another
        // device), the new note replaces their latest one there, keeping its ID.
        const sheet = ss.getSheetByName("Notes");
        const existing = note.section ? findLatestLineNote(sheet, note) : null;
        if (existing) {
          note.note_id = existing.note.note_id;
          writeRow(sheet, existing.rowNumber, NOTE_COLUMNS.map(function (c) { return note[c]; }));
          return jsonResponse({ ok: true, note: note });
        }

        appendTextRow(sheet, NOTE_COLUMNS.map(function (c) { return note[c]; }));
        return jsonResponse({ ok: true, note: note });
      }

      if (action === "editNote" || action === "deleteNote") {
        const sheet = ss.getSheetByName("Notes");
        const author_name = String(payload.author_name || "").trim();
        const found = findRowById(sheet, payload.note_id);
        if (!found) {
          return jsonResponse({ ok: false, error: "Note not found." });
        }

        const note = rowToObject(found.values, NOTE_COLUMNS);
        if (!author_name || !sameName(note.author_name, author_name)) {
          return jsonResponse({ ok: false, error: "You can only change your own notes." });
        }

        if (action === "deleteNote") {
          sheet.deleteRow(found.rowNumber);
          return jsonResponse({ ok: true, note_id: note.note_id });
        }

        const note_text = String(payload.note_text || "").replace(/\r\n/g, "\n").trim();
        if (!note_text) {
          return jsonResponse({ ok: false, error: "A note can't be empty." });
        }
        note.note_text = note_text;
        // Rewriting your note on a line makes it the latest one there; comments keep their date.
        if (note.section) note.timestamp = new Date().toISOString();
        writeRow(sheet, found.rowNumber, NOTE_COLUMNS.map(function (c) { return note[c]; }));
        return jsonResponse({ ok: true, note: note });
      }

      // Stars or unstars a recipe for one person. It says which way, rather than toggling, so a
      // repeated request (a double tap, or two devices) leaves things as the person last saw them.
      if (action === "setFavorite") {
        const favorite = payload.favorite === true;
        const error = setOnPersonalList(ss, "Favorites", FAVORITE_COLUMNS, payload, favorite);
        if (error) return jsonResponse({ ok: false, error: error });
        return jsonResponse({ ok: true, recipe_id: String(payload.recipe_id || ""), favorite: favorite });
      }

      // Adds a recipe to one person's "Want to try" list, or takes it off. Works like setFavorite
      // (docs/decisions/0014).
      if (action === "setWantToTry") {
        const want = payload.want === true;
        const error = setOnPersonalList(ss, "Want to try", WANT_TO_TRY_COLUMNS, payload, want);
        if (error) return jsonResponse({ ok: false, error: error });
        return jsonResponse({ ok: true, recipe_id: String(payload.recipe_id || ""), want: want });
      }

      // Puts a tag on a recipe, or takes it off, for everyone. Anyone can take off any tag, as anyone
      // can edit any recipe. Like setFavorite, it says which way rather than toggling, so repeating
      // it changes nothing (docs/decisions/0013).
      if (action === "setTag") {
        const added_by = String(payload.author_name || "").trim();
        const recipe_id = String(payload.recipe_id || "");
        const tag = normalizeTag(payload.tag);
        const tagged = payload.tagged === true;
        if (!added_by) {
          return jsonResponse({ ok: false, error: "Missing your name. Try signing out and back in." });
        }
        if (!recipe_id) {
          return jsonResponse({ ok: false, error: "Missing which recipe." });
        }
        if (!tag) {
          return jsonResponse({ ok: false, error: "A tag needs a name." });
        }

        const sheet = sheetWithHeader(ss, "Tags", TAG_COLUMNS);
        const rows = findTagRows(sheet, recipe_id, tag);
        if (tagged && !rows.length) {
          if (!findRowById(ss.getSheetByName("Recipes"), recipe_id)) {
            return jsonResponse({ ok: false, error: "Recipe not found. It may have been deleted." });
          }
          appendTextRow(sheet, [recipe_id, tag, added_by, new Date().toISOString()]);
        }
        if (!tagged) {
          // Bottom row first, so the row numbers above stay put.
          rows.reverse().forEach(function (rowNumber) {
            sheet.deleteRow(rowNumber);
          });
        }
        return jsonResponse({ ok: true, recipe_id: recipe_id, tag: tag, tagged: tagged });
      }

      // Saves the handwriting and pen color someone's notes are written in. Both are sent every
      // time, so the row always matches what the person last picked.
      if (action === "setPen") {
        const person = {
          person_name: String(payload.author_name || "").trim(),
          handwriting: String(payload.handwriting || ""),
          pen: String(payload.pen || ""),
          timestamp: new Date().toISOString()
        };
        if (!person.person_name) {
          return jsonResponse({ ok: false, error: "Missing your name. Try signing out and back in." });
        }
        if (HANDWRITINGS.indexOf(person.handwriting) === -1 || PENS.indexOf(person.pen) === -1) {
          return jsonResponse({ ok: false, error: "That handwriting or pen isn't one of the choices." });
        }

        const sheet = sheetWithHeader(ss, "People", PEOPLE_COLUMNS);
        const rows = sheet.getDataRange().getValues();
        for (let i = 1; i < rows.length; i++) {
          if (sameName(rows[i][0], person.person_name)) {
            // Keep the name as first written; only the choices and the date change.
            person.person_name = cellText(rows[i][0]);
            writeRow(sheet, i + 1, PEOPLE_COLUMNS.map(function (c) { return person[c]; }));
            return jsonResponse({ ok: true, person: person });
          }
        }
        appendTextRow(sheet, PEOPLE_COLUMNS.map(function (c) { return person[c]; }));
        return jsonResponse({ ok: true, person: person });
      }

      return jsonResponse({ ok: false, error: "Unknown action." });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ============================================================
// Recipe import
// Most recipe sites describe the recipe for search engines as schema.org JSON-LD
// (<script type="application/ld+json">). The browser can't read other sites, so the
// backend fetches the page and pulls the recipe out of that data. See docs/decisions/0002.
// ============================================================

function importRecipeFromUrl(url) {
  if (!isWebUrl(url)) {
    return { ok: false, error: "That doesn't look like a web link. It should start with http:// or https://." };
  }

  let response;
  try {
    response = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
  } catch (err) {
    return { ok: false, error: "Couldn't reach that website. Check the link, or type the recipe in below." };
  }

  const code = response.getResponseCode();
  if (code >= 400) {
    return {
      ok: false,
      error: "That website wouldn't share the page (error " + code + "). You can type the recipe in below."
    };
  }

  const parsed = parseRecipePage(response.getContentText(), url);
  if (!parsed) {
    return { ok: false, error: "Couldn't find a recipe on that page. You can type it in below." };
  }
  return { ok: true, recipe: parsed.recipe, complete: parsed.complete };
}

// Returns { recipe, complete } or null. `complete` is false when only the page title/photo
// were found (no ingredients or steps), so the site can ask the person to fill in the rest.
function parseRecipePage(html, pageUrl) {
  const node = findJsonLdRecipe(html);
  if (node) {
    const recipe = normalizeJsonLdRecipe(node, pageUrl);
    if (recipe.title) {
      return { recipe: recipe, complete: Boolean(recipe.ingredients && recipe.steps) };
    }
  }

  // No recipe data: fall back to the page's title and preview image. Bot-check pages
  // ("Just a moment...") sometimes come back as a normal page, so don't mistake those for a recipe.
  const title = metaContent(html, "og:title") || pageTitle(html);
  if (!title || BLOCKED_PAGE_TITLES.test(title)) return null;
  return {
    recipe: Object.assign(emptyImportedRecipe(pageUrl), {
      title: title,
      description: metaContent(html, "og:description") || metaContent(html, "description"),
      image_url: absoluteUrl(metaContent(html, "og:image"), pageUrl)
    }),
    complete: false
  };
}

const BLOCKED_PAGE_TITLES = /^(just a moment|attention required|access denied|simple page|are you a robot|page not found|404\b|403\b)/i;

function emptyImportedRecipe(pageUrl) {
  return {
    title: "", category: "", servings: "", time: "", ingredients: "", steps: "",
    description: "", source_url: pageUrl, image_url: ""
  };
}

function findJsonLdRecipe(html) {
  const re = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html)) !== null) {
    let data;
    try {
      // Some pages wrap the JSON in an HTML comment or //<![CDATA[ ... //]]>.
      data = JSON.parse(match[1]
        .replace(/^\s*(\/\/\s*)?(<!--|<!\[CDATA\[)/, "")
        .replace(/(\/\/\s*)?(-->|\]\]>)\s*$/, ""));
    } catch (err) {
      continue;
    }
    const recipe = findRecipeNode(data, 0);
    if (recipe) return recipe;
  }
  return null;
}

function nodeTypes(node) {
  const t = node["@type"];
  return (Array.isArray(t) ? t : [t]).map(function (x) { return String(x || ""); });
}

// Recipes can sit at the top level, in an array, in "@graph", or under mainEntity.
function findRecipeNode(data, depth) {
  if (!data || typeof data !== "object" || depth > 6) return null;
  if (Array.isArray(data)) {
    for (let i = 0; i < data.length; i++) {
      const found = findRecipeNode(data[i], depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (nodeTypes(data).indexOf("Recipe") !== -1) return data;
  return findRecipeNode(data["@graph"], depth + 1) || findRecipeNode(data.mainEntity, depth + 1);
}

function normalizeJsonLdRecipe(node, pageUrl) {
  const ingredients = asArray(node.recipeIngredient || node.ingredients)
    .map(cleanText)
    .filter(Boolean);

  const steps = [];
  instructionLines(node.recipeInstructions, steps);

  const timeParts = [];
  [["Prep", node.prepTime], ["Cook", node.cookTime], ["Total", node.totalTime]].forEach(function (pair) {
    const text = durationText(pair[1]);
    if (text) timeParts.push(pair[0] + " " + text);
  });

  // recipeCategory isn't imported: sites use labels like "Main Course" or "Chocolate Chip Cookie",
  // and the family's own categories stay tidier if people pick them.
  return Object.assign(emptyImportedRecipe(pageUrl), {
    title: cleanText(node.name),
    servings: yieldText(node.recipeYield),
    time: timeParts.join(", "),
    ingredients: ingredients.join("\n"),
    steps: steps.join("\n"),
    description: cleanText(node.description),
    image_url: absoluteUrl(firstImageUrl(node.image), pageUrl)
  });
}

function asArray(value) {
  if (value === undefined || value === null || value === "") return [];
  return Array.isArray(value) ? value : [value];
}

// Flattens recipeInstructions (a string, a list of strings, HowToStep objects, or
// HowToSection groups) into one step per line. Section names become "Name:" heading lines.
function instructionLines(value, out) {
  if (!value) return;
  if (typeof value === "string") {
    decodeEntities(value)
      .replace(/<\s*(br|\/p|\/li)\b[^>]*>/gi, "\n")
      .split("\n")
      .map(cleanText)
      .map(function (line) { return line.replace(/^(step\s*)?\d+\s*[.):]\s+/i, ""); })
      .filter(Boolean)
      .forEach(function (line) { out.push(line); });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach(function (item) { instructionLines(item, out); });
    return;
  }
  if (typeof value === "object") {
    if (nodeTypes(value).indexOf("HowToSection") !== -1) {
      const name = cleanText(value.name);
      if (name) out.push(/:$/.test(name) ? name : name + ":");
      instructionLines(value.itemListElement, out);
      return;
    }
    if (value.itemListElement) {
      instructionLines(value.itemListElement, out);
      return;
    }
    instructionLines(String(value.text || value.name || value.description || ""), out);
  }
}

// recipeYield is often ["4", "4 servings"]; prefer the wordier one.
function yieldText(value) {
  const options = asArray(value).map(cleanText).filter(Boolean);
  for (let i = 0; i < options.length; i++) {
    if (/[a-z]/i.test(options[i])) return options[i];
  }
  return options[0] || "";
}

// "PT1H30M" -> "1 hr 30 min". Non-ISO text like "20 minutes" is kept as-is.
function durationText(value) {
  const text = cleanText(value);
  const m = text.match(/^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
  if (!m) return text;
  const totalMinutes = Math.round(
    Number(m[1] || 0) * 1440 + Number(m[2] || 0) * 60 + Number(m[3] || 0) + Number(m[4] || 0) / 60
  );
  if (totalMinutes <= 0) return "";
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const parts = [];
  if (hours) parts.push(hours + " hr");
  if (minutes) parts.push(minutes + " min");
  return parts.join(" ");
}

// image can be a URL, a list of URLs, an ImageObject, or a list of ImageObjects.
function firstImageUrl(value) {
  const first = asArray(value)[0];
  if (!first) return "";
  if (typeof first === "string") return first;
  return String(first.url || first.contentUrl || first["@id"] || "");
}

function absoluteUrl(value, pageUrl) {
  const url = decodeEntities(String(value || "").trim());
  if (/^https?:\/\//i.test(url)) return url;
  if (/^\/\//.test(url)) return "https:" + url;
  const origin = String(pageUrl || "").match(/^https?:\/\/[^/]+/i);
  if (origin && /^\//.test(url)) return origin[0] + url;
  return "";
}

function metaContent(html, name) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (let i = 0; i < tags.length; i++) {
    const key = tags[i].match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i);
    if (!key || key[1].toLowerCase() !== name) continue;
    const content = tags[i].match(/\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i);
    if (content) return cleanText(content[1] !== undefined ? content[1] : content[2]);
  }
  return "";
}

function pageTitle(html) {
  const m = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return m ? cleanText(m[1]) : "";
}

// Decodes entities (twice, since some sites double-encode), strips tags, and collapses whitespace.
function cleanText(value) {
  if (value === undefined || value === null) return "";
  return decodeEntities(decodeEntities(String(value)))
    .replace(/<[^>]*>/g, " ")
    .replace(/[\s ]+/g, " ")
    .trim();
}

const NAMED_ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", ndash: "–", mdash: "—",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…", deg: "°",
  frac12: "½", frac13: "⅓", frac14: "¼", frac34: "¾", frac23: "⅔", times: "×"
};

function decodeEntities(text) {
  return String(text).replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, function (whole, code) {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
    }
    const named = NAMED_ENTITIES[code.toLowerCase()];
    return named === undefined ? whole : named;
  });
}
