const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadBackend } = require("./fake-google");

const KEY = "family-pw";
const RECIPE_HEADER = ["recipe_id", "title", "category", "servings", "time", "ingredients", "steps", "description", "source_url", "image_url", "added_by", "timestamp"];
const NOTE_HEADER = ["note_id", "recipe_id", "timestamp", "author_name", "note_text", "section", "line_index", "line_text"];
const FAVORITE_HEADER = ["recipe_id", "person_name", "timestamp"];
const PEOPLE_HEADER = ["person_name", "handwriting", "pen", "timestamp"];
const TAG_HEADER = ["recipe_id", "tag", "added_by", "timestamp"];

// The second recipe row is short (no description/links), like a row typed in by hand.
function sheets() {
  return {
    Recipes: [
      RECIPE_HEADER,
      ["r1", "Banana Bread", "Baking", "1 loaf", "1 hr", "3 bananas\n2 cups flour", "Mash.\nBake.", "Mom's", "https://example.com/bb", "", "Mom", "2026-11-01T00:00:00.000Z"],
      ["r2", "Toast", "Breakfast", 2]
    ],
    // n1 is a comment from before line notes existed, so its row is short.
    Notes: [
      NOTE_HEADER.slice(0, 5),
      ["n1", "r1", "2026-11-02T00:00:00.000Z", "Alex", "Add walnuts"]
    ]
  };
}

const backend = (opts = {}) => loadBackend({ sheets: sheets(), properties: { ACCESS_KEY: KEY }, ...opts });

describe("access key", () => {
  test("rejects everything if the ACCESS_KEY script property is missing", () => {
    const b = loadBackend({ sheets: sheets() });
    const res = b.post({ action: "fetchData", key: "" });
    assert.equal(res.ok, false);
    assert.match(res.error, /ACCESS_KEY script property is not set/);
    assert.equal(b.post({ action: "fetchData", key: null }).ok, false);
  });

  test("rejects a wrong key, including for imports", () => {
    const b = backend();
    assert.deepEqual(b.post({ action: "fetchData", key: "nope" }), { ok: false, error: "Invalid access key." });
    assert.equal(b.post({ action: "importRecipe", key: "nope", url: "https://a.example/" }).ok, false);
    assert.equal(b.fetched.length, 0);
  });
});

describe("fetchData", () => {
  test("returns recipes and notes as strings, with short rows padded", () => {
    const res = backend().post({ action: "fetchData", key: KEY });
    assert.equal(res.ok, true);
    assert.equal(res.recipes.length, 2);
    assert.equal(res.recipes[0].ingredients, "3 bananas\n2 cups flour");
    assert.deepEqual(res.recipes[1], {
      recipe_id: "r2", title: "Toast", category: "Breakfast", servings: "2", time: "", ingredients: "", steps: "",
      description: "", source_url: "", image_url: "", added_by: "", timestamp: ""
    });
    assert.deepEqual(res.notes, [
      {
        note_id: "n1", recipe_id: "r1", timestamp: "2026-11-02T00:00:00.000Z", author_name: "Alex", note_text: "Add walnuts",
        section: "", line_index: "", line_text: ""
      }
    ]);
  });

  test("returns only the signed-in person's favorites, matching names ignoring capitalization", () => {
    const s = sheets();
    s.Favorites = [
      FAVORITE_HEADER,
      ["r1", "kyle", "2026-11-05T12:00:00.000Z"],
      ["r2", "Alex", "2026-11-06T12:00:00.000Z"],
      ["", "", ""]
    ];
    const b = loadBackend({ sheets: s, properties: { ACCESS_KEY: KEY } });
    assert.deepEqual(b.post({ action: "fetchData", key: KEY, author_name: " Kyle " }).favorites, [
      { recipe_id: "r1", person_name: "kyle", timestamp: "2026-11-05T12:00:00.000Z" }
    ]);
    assert.deepEqual(b.post({ action: "fetchData", key: KEY }).favorites, []);
  });

  test("works before the Favorites and Want to try tabs exist", () => {
    const res = backend().post({ action: "fetchData", key: KEY, author_name: "Kyle" });
    assert.deepEqual(res.favorites, []);
    assert.deepEqual(res.want_to_try, []);
  });

  test("returns only the signed-in person's want-to-try list, kept apart from favorites", () => {
    const s = sheets();
    s.Favorites = [FAVORITE_HEADER, ["r2", "Kyle", "2026-11-04T12:00:00.000Z"]];
    s["Want to try"] = [
      FAVORITE_HEADER,
      ["r1", "kyle", "2026-11-05T12:00:00.000Z"],
      ["r2", "Alex", "2026-11-06T12:00:00.000Z"],
      ["", "", ""]
    ];
    const b = loadBackend({ sheets: s, properties: { ACCESS_KEY: KEY } });
    const res = b.post({ action: "fetchData", key: KEY, author_name: "Kyle" });
    assert.deepEqual(res.want_to_try, [{ recipe_id: "r1", person_name: "kyle", timestamp: "2026-11-05T12:00:00.000Z" }]);
    assert.deepEqual(res.favorites.map((f) => f.recipe_id), ["r2"]);
    assert.deepEqual(b.post({ action: "fetchData", key: KEY }).want_to_try, []);
  });

  test("returns everyone's tags, skipping blank rows", () => {
    const s = sheets();
    s.Tags = [
      TAG_HEADER,
      ["r1", "low-effort", "kyle", "2026-11-05T12:00:00.000Z"],
      ["r1", "fancy", "Alex", "2026-11-06T12:00:00.000Z"],
      ["r2", " ", "Kyle", ""],
      ["", "", "", ""]
    ];
    const b = loadBackend({ sheets: s, properties: { ACCESS_KEY: KEY } });
    assert.deepEqual(b.post({ action: "fetchData", key: KEY }).tags, [
      { recipe_id: "r1", tag: "low-effort", added_by: "kyle", timestamp: "2026-11-05T12:00:00.000Z" },
      { recipe_id: "r1", tag: "fancy", added_by: "Alex", timestamp: "2026-11-06T12:00:00.000Z" }
    ]);
  });

  test("works before the Tags tab exists", () => {
    assert.deepEqual(backend().post({ action: "fetchData", key: KEY, author_name: "Kyle" }).tags, []);
  });

  test("returns everyone's handwriting and pen, skipping rows without a name", () => {
    const s = sheets();
    s.People = [PEOPLE_HEADER, ["Mom", "apple", "purple", "2026-12-01T12:00:00.000Z"], ["", "kalam", "red", ""], ["Alex", "kalam"]];
    const b = loadBackend({ sheets: s, properties: { ACCESS_KEY: KEY } });
    assert.deepEqual(b.post({ action: "fetchData", key: KEY, author_name: "Kyle" }).people, [
      { person_name: "Mom", handwriting: "apple", pen: "purple", timestamp: "2026-12-01T12:00:00.000Z" },
      { person_name: "Alex", handwriting: "kalam", pen: "", timestamp: "" }
    ]);
  });

  test("works before the People tab exists", () => {
    assert.deepEqual(backend().post({ action: "fetchData", key: KEY }).people, []);
  });

  test("skips blank rows", () => {
    const s = sheets();
    s.Recipes.push(["", "", ""]);
    const res = loadBackend({ sheets: s, properties: { ACCESS_KEY: KEY } }).post({ action: "fetchData", key: KEY });
    assert.equal(res.recipes.length, 2);
  });
});

describe("addRecipe", () => {
  test("saves a trimmed recipe as plain text and returns it", () => {
    const b = backend();
    const res = b.post({
      action: "addRecipe",
      key: KEY,
      author_name: " Kyle ",
      recipe: { title: "  Chili ", servings: "4/6", ingredients: "- 2 cans beans\r\n=1 onion", source_url: "https://chili.example/" }
    });

    assert.equal(res.ok, true);
    assert.equal(res.recipe.title, "Chili");
    assert.equal(res.recipe.added_by, "Kyle");
    assert.equal(res.recipe.ingredients, "- 2 cans beans\n=1 onion");
    assert.match(res.recipe.recipe_id, /^[0-9a-f]{8}$/);

    const row = b.sheets.Recipes.rows.at(-1);
    assert.equal(b.sheets.Recipes.rows.length, 4);
    assert.deepEqual(row.slice(0, 4), [res.recipe.recipe_id, "Chili", "", "4/6"]);
    assert.equal(row[8], "https://chili.example/");
    assert.ok(b.sheets.Recipes.textRows.has(4), "new row should be formatted as plain text");
  });

  test("requires a title and a name", () => {
    assert.match(backend().post({ action: "addRecipe", key: KEY, author_name: "Kyle", recipe: { title: " " } }).error, /title/);
    assert.match(backend().post({ action: "addRecipe", key: KEY, recipe: { title: "X" } }).error, /name/);
  });

  test("drops links that aren't http(s)", () => {
    const res = backend().post({
      action: "addRecipe",
      key: KEY,
      author_name: "Kyle",
      recipe: { title: "X", source_url: "javascript:alert(1)", image_url: "data:image/png;base64,AAA" }
    });
    assert.equal(res.recipe.source_url, "");
    assert.equal(res.recipe.image_url, "");
  });
});

describe("updateRecipe", () => {
  test("overwrites the editable fields but keeps id, author and date", () => {
    const b = backend();
    const res = b.post({
      action: "updateRecipe",
      key: KEY,
      recipe_id: "r1",
      recipe: { title: "Best Banana Bread", ingredients: "4 bananas", recipe_id: "hacked", added_by: "Someone" }
    });

    assert.equal(res.ok, true);
    assert.equal(res.recipe.title, "Best Banana Bread");
    assert.equal(res.recipe.recipe_id, "r1");
    assert.equal(res.recipe.added_by, "Mom");
    assert.equal(res.recipe.timestamp, "2026-11-01T00:00:00.000Z");
    assert.equal(res.recipe.category, "", "fields left blank in the form are cleared");

    assert.equal(b.sheets.Recipes.rows.length, 3);
    assert.deepEqual(b.sheets.Recipes.rows[1].slice(0, 2), ["r1", "Best Banana Bread"]);
    assert.ok(b.sheets.Recipes.textRows.has(2));
  });

  test("fails for a missing recipe", () => {
    const res = backend().post({ action: "updateRecipe", key: KEY, recipe_id: "nope", recipe: { title: "X" } });
    assert.match(res.error, /not found/);
  });
});

describe("deleteRecipe", () => {
  const del = (b, fields) => b.post({ action: "deleteRecipe", key: KEY, author_name: "Kyle", recipe_id: "r1", ...fields });

  test("moves the row to a Deleted recipes tab, with who and when, as plain text", () => {
    const s = sheets();
    s.Favorites = [FAVORITE_HEADER, ["r1", "Kyle", "2026-11-05T12:00:00.000Z"]];
    const b = loadBackend({ sheets: s, properties: { ACCESS_KEY: KEY } });
    assert.deepEqual(del(b, { author_name: " Kyle " }), { ok: true, recipe_id: "r1" });

    assert.deepEqual(b.sheets.Recipes.rows.map((r) => r[0]), ["recipe_id", "r2"]);
    const deleted = b.sheets["Deleted recipes"];
    assert.deepEqual(deleted.rows[0], ["deleted_at", "deleted_by", ...RECIPE_HEADER]);
    assert.equal(deleted.frozenRows, 1);
    assert.match(deleted.rows[1][0], /^\d{4}-\d\d-\d\dT/);
    assert.equal(deleted.rows[1][1], "Kyle");
    assert.deepEqual(deleted.rows[1].slice(2), sheets().Recipes[1]);
    assert.ok(deleted.textRows.has(2));

    assert.deepEqual(b.post({ action: "fetchData", key: KEY }).recipes.map((r) => r.recipe_id), ["r2"]);
    assert.equal(b.sheets.Notes.rows.length, 2, "its notes stay, so they come back with it");
    assert.equal(b.sheets.Favorites.rows.length, 2, "and so do its favorites");
  });

  test("a short row is copied whole, as text", () => {
    const b = backend();
    del(b, { recipe_id: "r2" });
    assert.deepEqual(b.sheets["Deleted recipes"].rows[1].slice(2), ["r2", "Toast", "Breakfast", "2", "", "", "", "", "", "", "", ""]);
  });

  test("a later delete adds a row below the first", () => {
    const b = backend();
    del(b);
    del(b, { recipe_id: "r2", author_name: "Mom" });
    assert.deepEqual(b.sheets["Deleted recipes"].rows.slice(1).map((r) => [r[1], r[2]]), [["Kyle", "r1"], ["Mom", "r2"]]);
    assert.equal(b.sheets.Recipes.rows.length, 1);
  });

  test("needs a name and an existing recipe, and changes nothing otherwise", () => {
    const b = backend();
    assert.match(del(b, { author_name: " " }).error, /name/);
    assert.match(del(b, { recipe_id: "" }).error, /which recipe/);
    assert.match(del(b, { recipe_id: "nope" }).error, /not found/);
    assert.equal(b.sheets.Recipes.rows.length, 3);
    assert.equal(b.sheets["Deleted recipes"], undefined);

    del(b);
    assert.match(del(b).error, /already been deleted/);
  });
});

describe("notes", () => {
  test("addNote saves a note for an existing recipe", () => {
    const b = backend();
    const res = b.post({ action: "addNote", key: KEY, recipe_id: "r1", author_name: "Kyle", note_text: " Used less sugar\r\nStill great " });
    assert.equal(res.ok, true);
    assert.equal(res.note.note_text, "Used less sugar\nStill great");
    assert.deepEqual(b.sheets.Notes.rows.at(-1).slice(1, 5), ["r1", res.note.timestamp, "Kyle", "Used less sugar\nStill great"]);
  });

  test("a note can be attached to one ingredient or step", () => {
    const b = backend();
    const res = b.post({
      action: "addNote", key: KEY, recipe_id: "r1", author_name: "Kyle", note_text: "Use 4",
      section: "ingredients", line_index: 0, line_text: " 3 bananas "
    });
    assert.equal(res.ok, true);
    assert.deepEqual([res.note.section, res.note.line_index, res.note.line_text], ["ingredients", "0", "3 bananas"]);
    assert.deepEqual(b.sheets.Notes.rows.at(-1).slice(4), ["Use 4", "ingredients", "0", "3 bananas"]);

    const fetched = b.post({ action: "fetchData", key: KEY }).notes.at(-1);
    assert.deepEqual([fetched.section, fetched.line_index, fetched.line_text], ["ingredients", "0", "3 bananas"]);
  });

  test("a comment (no section) ignores line fields", () => {
    const res = backend().post({ action: "addNote", key: KEY, recipe_id: "r1", author_name: "Kyle", note_text: "Yum", line_index: 3, line_text: "x" });
    assert.deepEqual([res.note.section, res.note.line_index, res.note.line_text], ["", "", ""]);
  });

  test("line notes need a valid section, line number and line text", () => {
    const post = (extra) =>
      backend().post({ action: "addNote", key: KEY, recipe_id: "r1", author_name: "Kyle", note_text: "hi", ...extra });
    assert.match(post({ section: "title", line_index: 0, line_text: "x" }).error, /ingredients or steps/);
    for (const line_index of [undefined, null, "", -1, 1.5, "abc"]) {
      assert.match(post({ section: "steps", line_index, line_text: "Mash." }).error, /which line/, `line_index ${line_index}`);
    }
    assert.match(post({ section: "steps", line_index: 0, line_text: "  " }).error, /which line/);
    assert.equal(post({ section: "steps", line_index: "2", line_text: "Bake." }).ok, true);
  });

  test("editing a line note keeps it on its line", () => {
    const b = backend();
    const { note } = b.post({ action: "addNote", key: KEY, recipe_id: "r1", author_name: "Kyle", note_text: "a", section: "steps", line_index: 1, line_text: "Bake." });
    const res = b.post({ action: "editNote", key: KEY, note_id: note.note_id, author_name: "Kyle", note_text: "b" });
    assert.deepEqual([res.note.note_text, res.note.section, res.note.line_index, res.note.line_text], ["b", "steps", "1", "Bake."]);
    assert.deepEqual(b.sheets.Notes.rows.at(-1).slice(4), ["b", "steps", "1", "Bake."]);
  });

  test("a second note from the same person on the same line replaces the first", () => {
    const b = backend();
    const add = (author_name, note_text, line_text, extra = {}) =>
      b.post({ action: "addNote", key: KEY, recipe_id: "r1", author_name, note_text, section: "steps", line_index: 1, line_text, ...extra });
    const first = add("Kyle", "a", "Bake.").note;
    const rows = b.sheets.Notes.rows.length;

    const second = add(" kyle ", "b", "  bake. ", { line_index: 3 }).note;
    assert.equal(second.note_id, first.note_id, "same note, rewritten");
    assert.deepEqual([second.note_text, second.line_index, second.line_text], ["b", "3", "bake."]);
    assert.ok(second.timestamp >= first.timestamp);
    assert.equal(b.sheets.Notes.rows.length, rows, "no new row");
    assert.deepEqual(b.sheets.Notes.rows.at(-1).slice(3), ["kyle", "b", "steps", "3", "bake."]);
    assert.ok(b.sheets.Notes.textRows.has(rows), "still stored as plain text");

    add("Mom", "c", "Bake.");
    add("Kyle", "d", "Mash.");
    add("Kyle", "e", "Bake.", { section: "ingredients" });
    b.post({ action: "addNote", key: KEY, recipe_id: "r1", author_name: "Kyle", note_text: "comment 1" });
    b.post({ action: "addNote", key: KEY, recipe_id: "r1", author_name: "Kyle", note_text: "comment 2" });
    assert.equal(b.sheets.Notes.rows.length, rows + 5, "other people, other lines, other sections and comments are all new notes");
  });

  test("rewriting a line note dates it now; a comment keeps its date", () => {
    const b = backend();
    b.sheets.Notes.rows.push(["l1", "r1", "2026-11-03T12:00:00.000Z", "Alex", "Ripe ones", "ingredients", "0", "3 bananas"]);
    const line = b.post({ action: "editNote", key: KEY, note_id: "l1", author_name: "Alex", note_text: "Very ripe ones" }).note;
    assert.ok(line.timestamp > "2026-11-03T12:00:00.000Z");
    const comment = b.post({ action: "editNote", key: KEY, note_id: "n1", author_name: "Alex", note_text: "Add pecans" }).note;
    assert.equal(comment.timestamp, "2026-11-02T00:00:00.000Z");
  });

  test("addNote rejects empty notes and unknown recipes", () => {
    assert.equal(backend().post({ action: "addNote", key: KEY, recipe_id: "r1", author_name: "Kyle", note_text: "  " }).ok, false);
    assert.match(backend().post({ action: "addNote", key: KEY, recipe_id: "zz", author_name: "Kyle", note_text: "hi" }).error, /not found/);
  });

  test("only the author (any capitalization) can edit a note", () => {
    const b = backend();
    assert.match(b.post({ action: "editNote", key: KEY, note_id: "n1", author_name: "Kyle", note_text: "mine now" }).error, /your own/);

    const res = b.post({ action: "editNote", key: KEY, note_id: "n1", author_name: "alex ", note_text: "Add pecans" });
    assert.equal(res.ok, true);
    assert.equal(res.note.note_text, "Add pecans");
    assert.equal(res.note.author_name, "Alex");
    assert.equal(b.sheets.Notes.rows[1][4], "Add pecans");
  });

  test("editing to an empty note is refused", () => {
    assert.equal(backend().post({ action: "editNote", key: KEY, note_id: "n1", author_name: "Alex", note_text: " " }).ok, false);
  });

  test("only the author can delete a note", () => {
    const b = backend();
    assert.equal(b.post({ action: "deleteNote", key: KEY, note_id: "n1", author_name: "Kyle" }).ok, false);
    assert.equal(b.sheets.Notes.rows.length, 2);

    assert.equal(b.post({ action: "deleteNote", key: KEY, note_id: "n1", author_name: "Alex" }).ok, true);
    assert.equal(b.sheets.Notes.rows.length, 1);
  });
});

describe("setFavorite", () => {
  const star = (b, fields) => b.post({ action: "setFavorite", key: KEY, author_name: "Kyle", recipe_id: "r1", ...fields });

  test("starring a recipe adds a plain-text row, creating the Favorites tab if needed", () => {
    const b = backend();
    assert.deepEqual(star(b, { favorite: true, author_name: " Kyle " }), { ok: true, recipe_id: "r1", favorite: true });
    const rows = b.sheets.Favorites.rows;
    assert.deepEqual(rows[0], FAVORITE_HEADER);
    assert.deepEqual(rows[1].slice(0, 2), ["r1", "Kyle"]);
    assert.match(rows[1][2], /^\d{4}-\d\d-\d\dT/);
    assert.ok(b.sheets.Favorites.textRows.has(2));
    assert.equal(b.sheets.Favorites.frozenRows, 1);
  });

  test("starring twice keeps one row", () => {
    const b = backend();
    star(b, { favorite: true });
    star(b, { favorite: true, author_name: "KYLE" });
    assert.equal(b.sheets.Favorites.rows.length, 2);
  });

  test("unstarring removes the person's row (any capitalization) and leaves others' alone", () => {
    const s = sheets();
    s.Favorites = [FAVORITE_HEADER, ["r1", "Alex", "x"], ["r1", "kyle", "x"], ["r2", "Kyle", "x"], ["r1", "Kyle", "x"]];
    const b = loadBackend({ sheets: s, properties: { ACCESS_KEY: KEY } });
    assert.deepEqual(star(b, { favorite: false }), { ok: true, recipe_id: "r1", favorite: false });
    assert.deepEqual(b.sheets.Favorites.rows.slice(1).map((r) => r.slice(0, 2)), [["r1", "Alex"], ["r2", "Kyle"]]);
    assert.equal(star(b, { favorite: false }).ok, true, "unstarring again is fine");
  });

  test("anything but favorite: true unstars", () => {
    const b = backend();
    star(b, { favorite: true });
    star(b, { favorite: "yes" });
    assert.equal(b.sheets.Favorites.rows.length, 1);
  });

  test("needs a name and an existing recipe", () => {
    assert.match(star(backend(), { favorite: true, author_name: " " }).error, /name/);
    assert.match(star(backend(), { favorite: true, recipe_id: "" }).error, /which recipe/);
    const b = backend();
    assert.match(star(b, { favorite: true, recipe_id: "nope" }).error, /Recipe not found/);
    assert.equal(b.sheets.Favorites.rows.length, 1);
  });
});

describe("setWantToTry", () => {
  const mark = (b, fields) => b.post({ action: "setWantToTry", key: KEY, author_name: "Kyle", recipe_id: "r1", ...fields });

  test("adding a recipe adds a plain-text row to the Want to try tab, creating it if needed", () => {
    const b = backend();
    assert.deepEqual(mark(b, { want: true, author_name: " Kyle " }), { ok: true, recipe_id: "r1", want: true });
    const rows = b.sheets["Want to try"].rows;
    assert.deepEqual(rows[0], FAVORITE_HEADER);
    assert.deepEqual(rows[1].slice(0, 2), ["r1", "Kyle"]);
    assert.match(rows[1][2], /^\d{4}-\d\d-\d\dT/);
    assert.ok(b.sheets["Want to try"].textRows.has(2));
    assert.equal(b.sheets["Want to try"].frozenRows, 1);
    assert.equal(b.sheets.Favorites, undefined, "favorites aren't touched");
  });

  test("adding twice keeps one row", () => {
    const b = backend();
    mark(b, { want: true });
    mark(b, { want: true, author_name: "KYLE" });
    assert.equal(b.sheets["Want to try"].rows.length, 2);
  });

  test("taking it off removes the person's rows (any capitalization) and leaves others' alone", () => {
    const s = sheets();
    s["Want to try"] = [FAVORITE_HEADER, ["r1", "Alex", "x"], ["r1", "kyle", "x"], ["r2", "Kyle", "x"], ["r1", "Kyle", "x"]];
    const b = loadBackend({ sheets: s, properties: { ACCESS_KEY: KEY } });
    assert.deepEqual(mark(b, { want: false }), { ok: true, recipe_id: "r1", want: false });
    assert.deepEqual(b.sheets["Want to try"].rows.slice(1).map((r) => r.slice(0, 2)), [["r1", "Alex"], ["r2", "Kyle"]]);
    assert.equal(mark(b, { want: "yes" }).want, false, "anything but want: true takes it off");
  });

  test("needs a name and an existing recipe", () => {
    assert.match(mark(backend(), { want: true, author_name: " " }).error, /name/);
    assert.match(mark(backend(), { want: true, recipe_id: "" }).error, /which recipe/);
    const b = backend();
    assert.match(mark(b, { want: true, recipe_id: "nope" }).error, /Recipe not found/);
    assert.equal(b.sheets["Want to try"].rows.length, 1);
  });
});

describe("setTag", () => {
  const tag = (b, fields) => b.post({ action: "setTag", key: KEY, author_name: "Kyle", recipe_id: "r1", tag: "low-effort", ...fields });

  test("tagging a recipe adds a plain-text row, creating the Tags tab if needed", () => {
    const b = backend();
    assert.deepEqual(tag(b, { tagged: true, author_name: " Kyle " }), { ok: true, recipe_id: "r1", tag: "low-effort", tagged: true });
    const rows = b.sheets.Tags.rows;
    assert.deepEqual(rows[0], TAG_HEADER);
    assert.deepEqual(rows[1].slice(0, 3), ["r1", "low-effort", "Kyle"]);
    assert.match(rows[1][3], /^\d{4}-\d\d-\d\dT/);
    assert.ok(b.sheets.Tags.textRows.has(2));
    assert.equal(b.sheets.Tags.frozenRows, 1);
  });

  test("tags are stored lowercase, with spaces as hyphens", () => {
    const b = backend();
    assert.equal(tag(b, { tagged: true, tag: "  #Date   Night_ " }).tag, "date-night");
    assert.equal(tag(b, { tagged: true, tag: "x".repeat(60) }).tag, "x".repeat(40));
    assert.deepEqual(b.sheets.Tags.rows.slice(1).map((r) => r[1]), ["date-night", "x".repeat(40)]);
  });

  test("a tag already on the recipe (from anyone, however written) isn't added twice", () => {
    const b = backend();
    tag(b, { tagged: true });
    tag(b, { tagged: true, author_name: "Alex", tag: "Low Effort" });
    assert.equal(b.sheets.Tags.rows.length, 2);
    assert.equal(b.sheets.Tags.rows[1][2], "Kyle", "who added it first stays");
  });

  test("anyone can take a tag off: its rows go (however written), other tags and recipes stay", () => {
    const s = sheets();
    s.Tags = [
      TAG_HEADER,
      ["r1", "low-effort", "Alex", "x"], ["r1", "Low Effort", "Mom", "x"], ["r2", "low-effort", "Kyle", "x"], ["r1", "fancy", "Kyle", "x"]
    ];
    const b = loadBackend({ sheets: s, properties: { ACCESS_KEY: KEY } });
    assert.deepEqual(tag(b, { tagged: false }), { ok: true, recipe_id: "r1", tag: "low-effort", tagged: false });
    assert.deepEqual(b.sheets.Tags.rows.slice(1).map((r) => r.slice(0, 2)), [["r2", "low-effort"], ["r1", "fancy"]]);
    assert.equal(tag(b, { tagged: false }).ok, true, "untagging again is fine");
  });

  test("anything but tagged: true untags", () => {
    const b = backend();
    tag(b, { tagged: true });
    tag(b, { tagged: "yes" });
    assert.equal(b.sheets.Tags.rows.length, 1);
  });

  test("needs a name, a tag and an existing recipe", () => {
    assert.match(tag(backend(), { tagged: true, author_name: " " }).error, /name/);
    assert.match(tag(backend(), { tagged: true, recipe_id: "" }).error, /which recipe/);
    assert.match(tag(backend(), { tagged: true, tag: " # " }).error, /tag needs a name/);
    const b = backend();
    assert.match(tag(b, { tagged: true, recipe_id: "nope" }).error, /Recipe not found/);
    assert.equal(b.sheets.Tags.rows.length, 1);
  });
});

describe("setPen", () => {
  const setPen = (b, fields) => b.post({ action: "setPen", key: KEY, author_name: "Kyle", handwriting: "apple", pen: "green", ...fields });

  test("saves a plain-text row, creating the People tab if needed", () => {
    const b = backend();
    const res = setPen(b, { author_name: " Kyle " });
    assert.equal(res.ok, true);
    assert.deepEqual([res.person.person_name, res.person.handwriting, res.person.pen], ["Kyle", "apple", "green"]);
    const rows = b.sheets.People.rows;
    assert.deepEqual(rows[0], PEOPLE_HEADER);
    assert.deepEqual(rows[1].slice(0, 3), ["Kyle", "apple", "green"]);
    assert.match(rows[1][3], /^\d{4}-\d\d-\d\dT/);
    assert.ok(b.sheets.People.textRows.has(2));
    assert.equal(b.sheets.People.frozenRows, 1);
  });

  test("updates the person's row (any capitalization), keeping their name as first written", () => {
    const s = sheets();
    s.People = [PEOPLE_HEADER, ["Mom", "kalam", "red", "x"], ["kyle", "caveat", "blue", "x"]];
    const b = loadBackend({ sheets: s, properties: { ACCESS_KEY: KEY } });
    assert.equal(setPen(b, { author_name: "KYLE", handwriting: "nanum", pen: "sepia" }).person.person_name, "kyle");
    assert.deepEqual(b.sheets.People.rows.map((r) => r.slice(0, 3)), [PEOPLE_HEADER.slice(0, 3), ["Mom", "kalam", "red"], ["kyle", "nanum", "sepia"]]);
    assert.ok(b.sheets.People.textRows.has(3));
  });

  test("needs a name and choices the site offers, and saves nothing otherwise", () => {
    const b = backend();
    assert.match(setPen(b, { author_name: " " }).error, /name/);
    assert.match(setPen(b, { handwriting: "comic-sans" }).error, /isn't one of the choices/);
    assert.match(setPen(b, { pen: "neon" }).error, /isn't one of the choices/);
    assert.match(setPen(b, { pen: undefined }).error, /isn't one of the choices/);
    assert.equal(b.sheets.People, undefined);
  });
});

describe("removeOlderLineNotes", () => {
  const note = (id, day, author, text, section = "steps", line = "Bake.") =>
    [id, "r1", `2026-11-${day}T12:00:00.000Z`, author, text, section, "1", line];

  test("keeps each person's latest note per line and moves the older ones to a Removed notes tab", () => {
    const s = sheets();
    s.Notes.push(
      note("a", "05", "Kyle", "first"),
      note("b", "07", "kyle ", "latest"),
      note("c", "06", "Kyle", "middle", "steps", " bake. "),
      note("d", "04", "Mom", "Mom's only note"),
      note("e", "03", "Kyle", "other line", "steps", "Mash."),
      note("f", "03", "Kyle", "other section", "ingredients"),
      ["g", "r1", "2026-11-08T12:00:00.000Z", "Alex", "a second comment"]
    );
    const b = loadBackend({ sheets: s });
    b.fn.removeOlderLineNotes();

    assert.deepEqual(b.sheets.Notes.rows.slice(1).map((r) => r[0]), ["n1", "b", "d", "e", "f", "g"]);
    assert.deepEqual(b.sheets["Removed notes"].rows, [NOTE_HEADER, note("a", "05", "Kyle", "first"), note("c", "06", "Kyle", "middle", "steps", " bake. ")]);
    assert.ok(b.sheets["Removed notes"].textRows.has(2), "copied as plain text");
    assert.match(b.logs.join("\n"), /Moved 2 older note/);

    b.fn.removeOlderLineNotes();
    assert.equal(b.sheets["Removed notes"].rows.length, 3, "running it again moves nothing");
    assert.match(b.logs.at(-1), /Nothing to remove/);
  });

  test("two notes with the same time keep the one further down", () => {
    const s = sheets();
    s.Notes.push(note("a", "05", "Kyle", "one"), note("b", "05", "Kyle", "two"));
    const b = loadBackend({ sheets: s });
    b.fn.removeOlderLineNotes();
    assert.deepEqual(b.sheets.Notes.rows.slice(1).map((r) => r[0]), ["n1", "b"]);
  });
});

describe("setupSheets", () => {
  test("creates missing tabs with headers", () => {
    const b = loadBackend({ sheets: { Recipes: [RECIPE_HEADER] } });
    b.fn.setupSheets();
    assert.deepEqual(b.sheets.Notes.rows, [NOTE_HEADER]);
    assert.equal(b.sheets.Notes.frozenRows, 1);
    assert.deepEqual(b.sheets.Favorites.rows, [FAVORITE_HEADER]);
    assert.deepEqual(b.sheets["Want to try"].rows, [FAVORITE_HEADER]);
    assert.deepEqual(b.sheets.People.rows, [PEOPLE_HEADER]);
    assert.equal(b.sheets.People.frozenRows, 1);
    assert.deepEqual(b.sheets.Tags.rows, [TAG_HEADER]);
  });

  test("running it again adds headers for new columns without touching anything else", () => {
    const s = sheets();
    s.Notes[0][1] = "Recipe (my label)";
    const b = loadBackend({ sheets: s });
    b.fn.setupSheets();
    assert.deepEqual(b.sheets.Notes.rows[0], ["note_id", "Recipe (my label)", ...NOTE_HEADER.slice(2)]);
    assert.deepEqual(b.sheets.Notes.rows[1], ["n1", "r1", "2026-11-02T00:00:00.000Z", "Alex", "Add walnuts"]);
    assert.deepEqual(b.sheets.Recipes.rows[0], RECIPE_HEADER);
  });

  test("the header rows match the documented columns", () => {
    const b = loadBackend({ sheets: {} });
    b.fn.setupSheets();
    assert.deepEqual(b.sheets.Recipes.rows, [RECIPE_HEADER]);
  });
});

// --- Import ---

const wrap = (jsonld, head = "") =>
  `<html><head>${head}<script type="application/ld+json">${JSON.stringify(jsonld)}</script></head><body></body></html>`;

describe("importRecipe", () => {
  const URL = "https://food.example/lasagna/";
  const fixture = fs.readFileSync(path.join(__dirname, "fixtures", "wordpress-recipe.html"), "utf8");

  test("pulls a full recipe out of a WordPress-style @graph", () => {
    const b = backend({ pages: { [URL]: { body: fixture } } });
    const res = b.post({ action: "importRecipe", key: KEY, url: URL });

    assert.equal(res.ok, true);
    assert.equal(res.complete, true);
    assert.deepEqual(res.recipe, {
      title: "Grandma's Lasagna",
      category: "",
      servings: "8 servings",
      time: "Prep 30 min, Cook 1 hr 15 min, Total 1 hr 45 min",
      ingredients: "1 lb ground beef\n2 cups ricotta & parmesan\n12 lasagna noodles",
      steps: "For the sauce:\nBrown the beef.\nAdd tomatoes & simmer 20 minutes.\nTo assemble:\nLayer noodles, sauce and cheese.\nBake at 375°F for 45 minutes.",
      description: "Layers of beef & ricotta. Feeds a crowd.",
      source_url: URL,
      image_url: "https://food.example/img/lasagna-1200.jpg"
    });
    assert.equal(b.fetched[0].options.muteHttpExceptions, true);
  });

  test("does not save anything", () => {
    const b = backend({ pages: { [URL]: { body: fixture } } });
    b.post({ action: "importRecipe", key: KEY, url: URL });
    assert.equal(b.sheets.Recipes.rows.length, 3);
  });

  test("rejects things that aren't web links without fetching", () => {
    const b = backend();
    assert.match(b.post({ action: "importRecipe", key: KEY, url: "food.example/x" }).error, /web link/);
    assert.match(b.post({ action: "importRecipe", key: KEY, url: "file:///etc/passwd" }).error, /web link/);
    assert.equal(b.fetched.length, 0);
  });

  test("explains when the site refuses or can't be reached", () => {
    const b = backend({ pages: { "https://blocked.example/": { code: 403, body: "Forbidden" } } });
    assert.match(b.post({ action: "importRecipe", key: KEY, url: "https://blocked.example/" }).error, /wouldn't share.*403/);
    assert.match(b.post({ action: "importRecipe", key: KEY, url: "https://nowhere.example/" }).error, /Couldn't reach/);
  });

  test("falls back to the page title and preview image when there's no recipe data", () => {
    const html = `<html><head><title>Ignored</title>
      <meta property="og:title" content="Aunt Jo&#39;s Pie" />
      <meta content="/pie.jpg" property="og:image">
      <meta name="description" content="Flaky." /></head></html>`;
    const b = backend({ pages: { "https://blog.example/pie": { body: html } } });
    const res = b.post({ action: "importRecipe", key: KEY, url: "https://blog.example/pie" });

    assert.equal(res.ok, true);
    assert.equal(res.complete, false);
    assert.equal(res.recipe.title, "Aunt Jo's Pie");
    assert.equal(res.recipe.image_url, "https://blog.example/pie.jpg");
    assert.equal(res.recipe.description, "Flaky.");
    assert.equal(res.recipe.ingredients, "");
  });

  test("gives up on a page with nothing usable", () => {
    const b = backend({ pages: { "https://x.example/": { body: "<html><body>hi</body></html>" } } });
    assert.match(b.post({ action: "importRecipe", key: KEY, url: "https://x.example/" }).error, /Couldn't find a recipe/);
  });

  test("doesn't mistake a bot-check page for a recipe", () => {
    const html = "<html><head><title>Just a moment...</title></head></html>";
    const b = backend({ pages: { "https://cf.example/": { body: html } } });
    assert.match(b.post({ action: "importRecipe", key: KEY, url: "https://cf.example/" }).error, /Couldn't find a recipe/);
  });
});

describe("recipe parsing variants", () => {
  const parse = (html, url = "https://site.example/r") => backend().fn.parseRecipePage(html, url);

  test("a top-level array, a string @type list, and instructions as one string", () => {
    const html = wrap([
      { "@type": "Organization", name: "Site" },
      {
        "@type": ["Recipe", "NewsArticle"],
        name: "Pancakes",
        recipeIngredient: "2 eggs",
        recipeInstructions: "1. Whisk everything.\n2) Fry in butter.<br>Step 3: Serve.",
        recipeYield: 4,
        image: "//cdn.site.example/p.jpg"
      }
    ]);
    const { recipe, complete } = parse(html);
    assert.equal(complete, true);
    assert.equal(recipe.title, "Pancakes");
    assert.equal(recipe.ingredients, "2 eggs");
    assert.equal(recipe.steps, "Whisk everything.\nFry in butter.\nServe.");
    assert.equal(recipe.servings, "4");
    assert.equal(recipe.image_url, "https://cdn.site.example/p.jpg");
  });

  test("a recipe under mainEntity, with an ItemList of plain-string steps", () => {
    const html = wrap({
      "@type": "WebPage",
      mainEntity: {
        "@type": "Recipe",
        name: "Soup",
        recipeIngredient: ["water"],
        recipeInstructions: { "@type": "ItemList", itemListElement: ["Boil.", "Season."] },
        image: { "@type": "ImageObject", contentUrl: "https://site.example/soup.jpg" }
      }
    });
    const { recipe } = parse(html);
    assert.equal(recipe.steps, "Boil.\nSeason.");
    assert.equal(recipe.image_url, "https://site.example/soup.jpg");
  });

  test("a recipe without steps is marked incomplete", () => {
    const { complete } = parse(wrap({ "@type": "Recipe", name: "Mystery", recipeIngredient: ["?"] }));
    assert.equal(complete, false);
  });

  test("JSON-LD wrapped in CDATA or an HTML comment still parses", () => {
    const cdata = `<script type="application/ld+json">//<![CDATA[
      {"@type":"Recipe","name":"Old School"}
    //]]></script>`;
    assert.equal(parse(cdata).recipe.title, "Old School");
    const comment = `<script type="application/ld+json"><!-- {"@type":"Recipe","name":"Older"} --></script>`;
    assert.equal(parse(comment).recipe.title, "Older");
  });

  test("durations", () => {
    const d = backend().fn.durationText;
    assert.equal(d("PT20M"), "20 min");
    assert.equal(d("PT90M"), "1 hr 30 min");
    assert.equal(d("PT2H"), "2 hr");
    assert.equal(d("P0DT0H45M"), "45 min");
    assert.equal(d("P1D"), "24 hr");
    assert.equal(d("PT0S"), "");
    assert.equal(d("about 20 minutes"), "about 20 minutes");
    assert.equal(d(undefined), "");
  });
});
