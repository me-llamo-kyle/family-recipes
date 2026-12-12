const { test, describe, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { loadApp, ACCESS_KEY } = require("./helpers");

function seed() {
  return {
    recipes: [
      {
        recipe_id: "r1", title: "Lasagna", category: "Dinner", servings: "8", time: "Prep 30 min, Cook 1 hr",
        ingredients: "For the sauce:\n- 1 lb beef\n• 1 can tomatoes\nTo assemble:\n12 noodles",
        steps: "For the sauce:\n1. Brown the beef.\nSimmer.\nTo assemble:\nLayer.\nBake.",
        description: "Grandma's.", source_url: "https://www.food.example/lasagna/?utm_source=x", image_url: "https://food.example/l.jpg",
        added_by: "Mom", timestamp: "2026-11-01T12:00:00.000Z"
      },
      { recipe_id: "r2", title: "Apple Pie", category: "dessert", servings: "1 pie", ingredients: "apples", steps: "Bake.", added_by: "Alex" },
      { recipe_id: "r3", title: "Brownies", category: "Dessert", ingredients: "cocoa", steps: "Bake.", added_by: "Kyle" },
      { recipe_id: "r4", title: "Mystery Stew", category: "", ingredients: "", steps: "", added_by: "Sam" }
    ],
    notes: [
      { note_id: "n1", recipe_id: "r1", author_name: "Alex", note_text: "Use more cheese", timestamp: "2026-11-02T00:00:00.000Z" },
      { note_id: "n2", recipe_id: "r1", author_name: "kyle", note_text: "Freezes well", timestamp: "2026-11-03T00:00:00.000Z" }
    ]
  };
}

let app;
afterEach(() => app?.close());

describe("login", () => {
  test("shows the login screen when there is no saved key", async () => {
    app = await loadApp({ loggedIn: false, seed: seed() });
    assert.equal(app.visibleView(), "login-view");
    assert.ok(app.$("#top-nav").classList.contains("hidden"));
    assert.equal(app.calls.length, 0);
  });

  test("rejects a wrong key and does not save it", async () => {
    app = await loadApp({ loggedIn: false, seed: seed() });
    app.$("#login-name").value = "Kyle";
    app.$("#login-key").value = "nope";
    app.submit(app.$("#login-form"));
    await app.settle();

    assert.equal(app.visibleView(), "login-view");
    assert.match(app.message(), /Invalid access key/);
    assert.equal(app.window.localStorage.getItem("rb_access_key"), null);
  });

  test("accepts the right key, remembers it and shows the recipes", async () => {
    app = await loadApp({ loggedIn: false, seed: seed() });
    app.$("#login-name").value = " Kyle ";
    app.$("#login-key").value = ACCESS_KEY;
    app.submit(app.$("#login-form"));
    await app.settle();

    assert.equal(app.visibleView(), "list-view");
    assert.equal(app.window.localStorage.getItem("rb_access_key"), ACCESS_KEY);
    assert.equal(app.window.localStorage.getItem("rb_user_name"), "Kyle");
    assert.equal(app.$("#nav-user").textContent, "Kyle");
  });

  test("a shared recipe link opens that recipe after signing in", async () => {
    app = await loadApp({ loggedIn: false, seed: seed(), url: "https://recipes.test/#/recipe/r2" });
    app.$("#login-name").value = "Kyle";
    app.$("#login-key").value = ACCESS_KEY;
    app.submit(app.$("#login-form"));
    await app.settle();

    assert.equal(app.visibleView(), "recipe-view");
    assert.match(app.$("#recipe-article h1").textContent, /Apple Pie/);
  });

  test("signing out forgets the key but keeps the name", async () => {
    app = await loadApp({ seed: seed() });
    app.$("#btn-logout").click();
    assert.equal(app.visibleView(), "login-view");
    assert.equal(app.window.localStorage.getItem("rb_access_key"), null);
    assert.equal(app.window.localStorage.getItem("rb_user_name"), "Kyle");
  });
});

describe("loading", () => {
  test("while a request is in flight, the Loading message and thinking robot show", async () => {
    app = await loadApp({ seed: seed(), latency: 20 });
    const loading = () => app.document.body.classList.contains("is-loading");
    assert.ok(!loading());
    assert.ok(app.$("#status-loading").classList.contains("hidden"));
    assert.ok(app.$(".site-logo-thinking"), "the thinking robot is in the header, ready to show");

    app.$("#btn-refresh").click();
    assert.ok(loading());
    assert.ok(!app.$("#status-loading").classList.contains("hidden"));

    await app.settle();
    assert.ok(!loading());
    assert.ok(app.$("#status-loading").classList.contains("hidden"));
  });

  test("a failed request still stops the loading state", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/new");
    app.$("#import-url").value = "https://down.example/";
    app.submit(app.$("#import-form"));
    await app.settle();
    assert.ok(!app.document.body.classList.contains("is-loading"));
  });
});

describe("recipe list", () => {
  const headings = () => app.$$(".category-heading").map((h) => h.textContent);
  const titles = () => app.$$(".recipe-list a").map((a) => a.textContent);

  test("groups by category ignoring capitalization, with uncategorized recipes last", async () => {
    app = await loadApp({ seed: seed() });
    assert.deepEqual(headings(), ["dessert", "Dinner", "Other"]);
    assert.deepEqual(titles(), ["Apple Pie", "Brownies", "Lasagna", "Mystery Stew"]);
    assert.equal(app.$("#list-summary").textContent, "4 recipes");
  });

  test("shows how many notes each recipe has", async () => {
    app = await loadApp({ seed: seed() });
    const lasagna = app.$$(".recipe-list li").find((li) => li.textContent.includes("Lasagna"));
    assert.match(lasagna.textContent, /2 notes/);
  });

  test("search matches titles and ingredients", async () => {
    app = await loadApp({ seed: seed() });
    app.type(app.$("#search"), "COCOA");
    assert.deepEqual(titles(), ["Brownies"]);
    assert.match(app.$("#list-summary").textContent, /1 of 4 recipes match “COCOA”/);

    app.type(app.$("#search"), "zzz");
    assert.deepEqual(titles(), []);
  });

  test("the search is still there after looking at a recipe", async () => {
    app = await loadApp({ seed: seed() });
    app.type(app.$("#search"), "pie");
    await app.go("#/recipe/r2");
    await app.go("#/");
    assert.equal(app.$("#search").value, "pie");
    assert.deepEqual(titles(), ["Apple Pie"]);
  });

  test("an empty book invites adding the first recipe", async () => {
    app = await loadApp({ seed: { recipes: [], notes: [] } });
    assert.match(app.$("#list-summary").textContent, /No recipes yet/);
    assert.equal(app.$("#list-summary a").getAttribute("href"), "#/new");
  });

  test("refresh picks up recipes others added", async () => {
    app = await loadApp({ seed: seed() });
    app.backend.db.recipes.push({ recipe_id: "r9", title: "Zucchini Bread", category: "Baking" });
    app.$("#btn-refresh").click();
    await app.settle();
    assert.ok(titles().includes("Zucchini Bread"));
  });
});

describe("recipe page", () => {
  test("opens from the list and shows the recipe", async () => {
    app = await loadApp({ seed: seed() });
    app.$$(".recipe-list a").find((a) => a.textContent === "Lasagna").click();
    await app.settle();

    assert.equal(app.window.location.hash, "#/recipe/r1");
    assert.equal(app.visibleView(), "recipe-view");
    const article = app.$("#recipe-article");
    assert.equal(article.querySelector("h1").textContent, "Lasagna");
    assert.equal(article.querySelector(".eyebrow").textContent, "Dinner");
    assert.match(article.querySelector(".recipe-meta").textContent, /Serves 8 · Prep 30 min, Cook 1 hr · Original from food\.example/);
    assert.equal(article.querySelector(".recipe-photo").getAttribute("src"), "https://food.example/l.jpg");
    assert.match(article.textContent, /Added by Mom on Nov 1, 2026/);
  });

  test("lines ending in a colon become headings, and step numbers carry on across sections", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");

    const ing = app.$(".ingredients");
    assert.deepEqual([...ing.querySelectorAll("h3")].map((h) => h.textContent), ["For the sauce", "To assemble"]);
    assert.deepEqual([...ing.querySelectorAll("li")].map((li) => li.textContent), ["1 lb beef", "1 can tomatoes", "12 noodles"]);

    const lists = app.$$(".steps ol");
    assert.deepEqual([...lists[0].querySelectorAll("li")].map((li) => li.textContent), ["Brown the beef.", "Simmer."]);
    assert.equal(lists[0].getAttribute("start"), null);
    assert.equal(lists[1].getAttribute("start"), "3");
  });

  test("a recipe with no ingredients or steps says so", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r4");
    assert.match(app.$(".ingredients").textContent, /No ingredients listed yet/);
    assert.match(app.$(".steps").textContent, /No steps listed yet/);
    assert.equal(app.$(".recipe-meta"), null);
  });

  test("text from the sheet can't inject HTML, and only web links become links", async () => {
    const s = seed();
    s.recipes.push({
      recipe_id: "x", title: `<img src=x onerror="alert(1)">`, ingredients: "<b>salt</b>", steps: "",
      source_url: "javascript:alert(1)", image_url: "javascript:alert(2)"
    });
    s.notes.push({ note_id: "nx", recipe_id: "x", author_name: "<i>Eve</i>", note_text: "<script>bad()</script>" });
    app = await loadApp({ seed: s });
    await app.go("#/recipe/x");

    assert.equal(app.$("#recipe-article img"), null);
    assert.equal(app.$("#recipe-article h1").textContent, `<img src=x onerror="alert(1)">`);
    assert.equal(app.$(".ingredients li").textContent, "<b>salt</b>");
    assert.equal(app.$$("#recipe-article a").filter((a) => /javascript/.test(a.getAttribute("href"))).length, 0);
    assert.equal(app.$("#notes-list script"), null);
    assert.match(app.$(".note-author").textContent, /<i>Eve<\/i>/);
  });

  test("an unknown recipe falls back to the list with a message", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/nope");
    assert.equal(app.visibleView(), "list-view");
    assert.match(app.message(), /wasn’t found/);
  });
});

describe("notes", () => {
  test("lists notes oldest first; only your own (any capitalization) can be edited", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");

    assert.deepEqual(app.$$(".note-text").map((n) => n.textContent), ["Use more cheese", "Freezes well"]);
    assert.equal(app.note("Use more cheese").querySelector(".note-actions"), null);
    assert.ok(app.note("Freezes well").querySelector('[data-action="edit"]'));
  });

  test("adding a note sends it once, shows it and clears the box", async () => {
    app = await loadApp({ seed: seed(), latency: 20 });
    await app.go("#/recipe/r2");
    assert.match(app.$("#notes-list").textContent, /No notes yet/);

    app.$("#note-text").value = "  Needs more cinnamon  ";
    app.submit(app.$("#note-form"));
    app.submit(app.$("#note-form"));
    await app.settle();

    assert.equal(app.callsTo("addNote").length, 1);
    assert.deepEqual(
      (({ recipe_id, author_name, note_text }) => ({ recipe_id, author_name, note_text }))(app.callsTo("addNote")[0]),
      { recipe_id: "r2", author_name: "Kyle", note_text: "Needs more cinnamon" }
    );
    assert.ok(app.note("Needs more cinnamon"));
    assert.equal(app.$("#note-text").value, "");
    assert.match(app.message(), /Note added/);
  });

  test("an empty note isn't sent", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r2");
    app.$("#note-text").value = "   ";
    app.submit(app.$("#note-form"));
    await app.settle();
    assert.equal(app.callsTo("addNote").length, 0);
  });

  test("editing your note", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");
    app.note("Freezes well").querySelector('[data-action="edit"]').click();

    const textarea = app.$("#note-edit-text");
    assert.equal(textarea.value, "Freezes well");
    textarea.value = "Freezes well for a month";
    app.submit(app.$(".note-edit-form"));
    await app.settle();

    assert.equal(app.callsTo("editNote")[0].note_id, "n2");
    assert.ok(app.note("Freezes well for a month"));
    assert.equal(app.$(".note-edit-form"), null);
  });

  test("cancelling an edit puts the note back", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");
    app.note("Freezes well").querySelector('[data-action="edit"]').click();
    app.$('[data-action="cancel-edit"]').click();
    assert.equal(app.$(".note-edit-form"), null);
    assert.ok(app.note("Freezes well"));
  });

  test("deleting asks first, and Keep cancels", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");

    app.note("Freezes well").querySelector('[data-action="delete"]').click();
    assert.match(app.note("Freezes well").textContent, /Delete this note\?/);
    app.note("Freezes well").querySelector('[data-action="cancel-delete"]').click();
    assert.equal(app.callsTo("deleteNote").length, 0);

    app.note("Freezes well").querySelector('[data-action="delete"]').click();
    app.note("Freezes well").querySelector('[data-action="confirm-delete"]').click();
    await app.settle();

    assert.equal(app.callsTo("deleteNote").length, 1);
    assert.equal(app.note("Freezes well"), undefined);
    assert.match(app.message(), /Note deleted/);
  });
});

describe("adding a recipe", () => {
  const field = (name) => app.$(`#f-${name}`);

  test("typing one in saves it and opens it", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/new");
    assert.equal(app.visibleView(), "form-view");
    assert.ok(!app.$("#import-form").classList.contains("hidden"));

    field("title").value = " Pancakes ";
    field("category").value = "Breakfast";
    field("ingredients").value = "2 eggs\nflour";
    app.submit(app.$("#recipe-form"));
    await app.settle();

    const call = app.callsTo("addRecipe")[0];
    assert.equal(call.author_name, "Kyle");
    assert.equal(call.recipe.title, "Pancakes");
    assert.equal(call.recipe.ingredients, "2 eggs\nflour");
    assert.equal(app.visibleView(), "recipe-view");
    assert.equal(app.$("#recipe-article h1").textContent, "Pancakes");
    assert.match(app.message(), /Recipe saved/);
  });

  const toggle = (name) => app.$(`[data-preview-for="${name}"]`);
  const previewing = (name) => !app.$(`#${name}-preview`).classList.contains("hidden");

  test("typing doesn't show a preview by itself", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/new");
    app.type(field("steps"), "Mix.\nBake.");
    assert.ok(!previewing("steps"));
    assert.ok(!previewing("ingredients"));
  });

  test("Preview swaps the steps box for numbered steps, and Edit swaps back", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/new");
    app.type(field("steps"), "Mix.\n\n2. Bake.\nTo serve:\nSlice.");

    toggle("steps").click();
    assert.ok(previewing("steps"));
    assert.ok(field("steps").classList.contains("hidden"));
    assert.equal(toggle("steps").textContent, "Edit");
    const preview = app.$("#steps-preview");
    assert.deepEqual([...preview.querySelectorAll("li")].map((li) => li.textContent), ["Mix.", "Bake.", "Slice."]);
    assert.equal(preview.querySelector("h3").textContent, "To serve");
    assert.equal(preview.querySelectorAll("ol")[1].getAttribute("start"), "3");
    assert.ok(!previewing("ingredients"), "each field has its own toggle");

    toggle("steps").click();
    assert.ok(!previewing("steps"));
    assert.ok(!field("steps").classList.contains("hidden"));
    assert.equal(toggle("steps").textContent, "Preview");
    assert.equal(app.document.activeElement, field("steps"));
  });

  test("the ingredients preview shows bullets and headings, and the latest text", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/new");
    app.type(field("ingredients"), "Dough:\n- 2 cups flour\n• 1 egg");
    toggle("ingredients").click();
    assert.equal(app.$("#ingredients-preview h3").textContent, "Dough");
    assert.deepEqual(app.$$("#ingredients-preview ul li").map((li) => li.textContent), ["2 cups flour", "1 egg"]);

    toggle("ingredients").click();
    app.type(field("ingredients"), "salt");
    toggle("ingredients").click();
    assert.deepEqual(app.$$("#ingredients-preview li").map((li) => li.textContent), ["salt"]);
  });

  test("an empty preview says there's nothing yet", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/new");
    toggle("ingredients").click();
    assert.match(app.$("#ingredients-preview").textContent, /Nothing to preview yet/);
  });

  test("the form goes back to editing when opened again or filled by an import", async () => {
    const url = "https://cook.example/soup";
    app = await loadApp({ seed: seed(), imports: { [url]: { recipe: { title: "Soup", steps: "Boil." }, complete: true } } });
    await app.go("#/edit/r1");
    toggle("steps").click();
    await app.go("#/new");
    assert.ok(!previewing("steps"));
    assert.equal(toggle("steps").textContent, "Preview");

    toggle("ingredients").click();
    app.$("#import-url").value = url;
    app.submit(app.$("#import-form"));
    await app.settle();
    assert.ok(!previewing("ingredients"));
  });

  test("saving works while previewing", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/new");
    field("title").value = "Toast";
    app.type(field("steps"), "Toast the bread.");
    toggle("steps").click();
    app.submit(app.$("#recipe-form"));
    await app.settle();
    assert.equal(app.callsTo("addRecipe")[0].recipe.steps, "Toast the bread.");
  });

  test("a title is required", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/new");
    app.submit(app.$("#recipe-form"));
    await app.settle();
    assert.equal(app.callsTo("addRecipe").length, 0);
    assert.match(app.message(), /title/);
  });

  test("offers existing categories once each, in their most common spelling", async () => {
    const s = seed();
    s.recipes.push({ recipe_id: "r5", title: "Fudge", category: "Dessert " });
    app = await loadApp({ seed: s });
    await app.go("#/new");
    assert.deepEqual(app.$$("#category-options option").map((o) => o.value), ["Dessert", "Dinner"]);
  });

  test("the form starts empty even after editing another recipe", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/edit/r1");
    await app.go("#/new");
    assert.equal(field("title").value, "");
    assert.equal(app.$("#form-heading").textContent, "Add a recipe");
  });

  test("importing a link fills in the form for checking", async () => {
    const url = "https://cook.example/soup";
    app = await loadApp({
      seed: seed(),
      imports: { [url]: { recipe: { title: "Soup", ingredients: "water", steps: "Boil.", source_url: url, image_url: "" }, complete: true } }
    });
    await app.go("#/new");
    app.$("#import-url").value = url;
    app.submit(app.$("#import-form"));
    await app.settle();

    assert.equal(field("title").value, "Soup");
    assert.equal(field("steps").value, "Boil.");
    assert.equal(field("source").value, url);
    assert.match(app.message(), /Check it over/);
    assert.equal(app.callsTo("addRecipe").length, 0, "importing shouldn't save until the person presses Save");
  });

  test("a partial import asks for the missing parts", async () => {
    const url = "https://blog.example/pie";
    app = await loadApp({ seed: seed(), imports: { [url]: { recipe: { title: "Pie", source_url: url }, complete: false } } });
    await app.go("#/new");
    app.$("#import-url").value = url;
    app.submit(app.$("#import-form"));
    await app.settle();

    assert.equal(field("title").value, "Pie");
    assert.match(app.message(), /couldn’t find the ingredients or steps/);
  });

  test("a failed import shows the reason", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/new");
    app.$("#import-url").value = "https://down.example/";
    app.submit(app.$("#import-form"));
    await app.settle();
    assert.match(app.message(), /Couldn't reach/);
    assert.ok(app.$("#global-msg").classList.contains("error"));
  });

  test("a link that's already in the book points to it instead of importing again", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/new");
    app.$("#import-url").value = "http://food.example/lasagna#comments";
    app.submit(app.$("#import-form"));
    await app.settle();

    assert.equal(app.callsTo("importRecipe").length, 0);
    assert.match(app.message(), /already in the book/);
    assert.equal(app.$("#global-msg a").getAttribute("href"), "#/recipe/r1");
  });
});

describe("editing a recipe", () => {
  test("fills the form, hides the import box and saves changes", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r2");
    app.$('#recipe-article a[href="#/edit/r2"]').click();
    await app.settle();

    assert.equal(app.visibleView(), "form-view");
    assert.ok(app.$("#import-form").classList.contains("hidden"));
    assert.equal(app.$("#form-heading").textContent, "Edit “Apple Pie”");
    assert.equal(app.$("#f-servings").value, "1 pie");
    assert.equal(app.$("#form-cancel").getAttribute("href"), "#/recipe/r2");

    app.$("#f-title").value = "Dutch Apple Pie";
    app.submit(app.$("#recipe-form"));
    await app.settle();

    const call = app.callsTo("updateRecipe")[0];
    assert.equal(call.recipe_id, "r2");
    assert.equal(call.recipe.title, "Dutch Apple Pie");
    assert.equal(call.recipe.servings, "1 pie");
    assert.equal(app.window.location.hash, "#/recipe/r2");
    assert.equal(app.$("#recipe-article h1").textContent, "Dutch Apple Pie");
  });

  test("editing a recipe that doesn't exist goes back to the list", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/edit/nope");
    assert.equal(app.visibleView(), "list-view");
    assert.match(app.message(), /wasn’t found/);
  });
});
