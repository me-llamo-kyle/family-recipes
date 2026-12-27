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

// seed() plus notes on single lines of the lasagna. In its steps, "Simmer." is step 2 (index 1).
// Times are noon UTC so the dates shown don't shift a day in US time zones.
function lineSeed() {
  const s = seed();
  const line = (note_id, section, line_index, line_text, author_name, note_text, day) =>
    ({ note_id, recipe_id: "r1", section, line_index, line_text, author_name, note_text, timestamp: `2026-11-${day}T12:00:00.000Z` });
  s.notes.push(
    line("l1", "steps", "1", "Simmer.", "Alex", "Simmer for 40 minutes, not 20", "10"),
    line("l2", "steps", "1", "simmer. ", "kyle", "Agreed, and stir often", "11"),
    // Saved when "Brown the beef." was the 4th step; the recipe was since reordered.
    line("l3", "steps", "3", "Brown the beef.", "Sam", "Drain the fat first", "12"),
    // The ingredient was since changed to "1 lb beef", so this note no longer has a line.
    line("l4", "ingredients", "0", "2 lb beef", "Mom", "Half pork is nice", "13")
  );
  return s;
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

  test("signing out (from the header menu) forgets the key but keeps the name", async () => {
    app = await loadApp({ seed: seed() });
    app.$("#btn-menu").click();
    app.$("#btn-logout").click();
    assert.equal(app.visibleView(), "login-view");
    assert.ok(app.$("#site-menu").classList.contains("hidden"));
    assert.equal(app.window.localStorage.getItem("rb_access_key"), null);
    assert.equal(app.window.localStorage.getItem("rb_user_name"), "Kyle");
  });
});

describe("header menu", () => {
  const isOpen = () => !app.$("#site-menu").classList.contains("hidden");

  test("the ☰ button opens and closes a menu with Favorites, Want to try and Sign out", async () => {
    app = await loadApp({ seed: seed() });
    const button = app.$("#btn-menu");
    assert.ok(!isOpen());
    assert.equal(button.getAttribute("aria-expanded"), "false");
    assert.equal(button.getAttribute("aria-label"), "Menu");

    button.click();
    assert.ok(isOpen());
    assert.equal(button.getAttribute("aria-expanded"), "true");
    assert.deepEqual(app.$$("#site-menu li").map((li) => li.textContent.trim()), ["Favorites", "Want to try", "Sign out"]);

    button.click();
    assert.ok(!isOpen());
    assert.equal(button.getAttribute("aria-expanded"), "false");
  });

  test("Sign out is only in the menu", async () => {
    app = await loadApp({ seed: seed() });
    const signOut = app.$$(".site-top button, .site-top a").filter((b) => b.textContent.trim() === "Sign out");
    assert.equal(signOut.length, 1);
    assert.ok(signOut[0].closest("#site-menu"));
  });

  test("clicking elsewhere or pressing Escape closes it, and Escape puts focus back on the button", async () => {
    app = await loadApp({ seed: seed() });
    app.$("#btn-menu").click();
    app.$("#list-summary").click();
    assert.ok(!isOpen());

    app.$("#btn-menu").click();
    app.document.dispatchEvent(new app.window.KeyboardEvent("keydown", { key: "Escape" }));
    assert.ok(!isOpen());
    assert.equal(app.document.activeElement, app.$("#btn-menu"));
  });

  test("choosing Favorites opens your favorites and closes the menu", async () => {
    app = await loadApp({ seed: seed() });
    app.$("#btn-menu").click();
    const link = app.$('#site-menu a[href="#/favorites"]');
    link.click();
    await app.go(link.getAttribute("href"));
    assert.equal(app.visibleView(), "favorites-view");
    assert.ok(!isOpen());
  });

  test("choosing Want to try opens your want-to-try list", async () => {
    app = await loadApp({ seed: seed() });
    app.$("#btn-menu").click();
    const link = app.$('#site-menu a[href="#/want-to-try"]');
    link.click();
    await app.go(link.getAttribute("href"));
    assert.equal(app.visibleView(), "want-to-try-view");
    assert.ok(!isOpen());
  });

  test("going back or forward closes it", async () => {
    app = await loadApp({ seed: seed() });
    app.$("#btn-menu").click();
    await app.go("#/recipe/r2");
    assert.ok(!isOpen());
  });
});

describe("your handwriting", () => {
  const isOpen = () => !app.$("#pen-panel").classList.contains("hidden");
  const choose = (name, value) => {
    const input = app.$(`#pen-panel input[name="${name}"][value="${value}"]`);
    input.checked = true;
    input.dispatchEvent(new app.window.Event("change", { bubbles: true }));
  };
  const person = (person_name, handwriting, pen) => ({ person_name, handwriting, pen, timestamp: "2026-12-01T12:00:00.000Z" });
  const hasPen = (node, handwriting, pen) => node.classList.contains(`hand-${handwriting}`) && node.classList.contains(`pen-${pen}`);

  test("your name in the header is written in the default handwriting and pen until you pick", async () => {
    app = await loadApp({ seed: seed() });
    const name = app.$("#nav-user");
    assert.equal(name.tagName, "BUTTON");
    assert.equal(name.textContent, "Kyle");
    assert.ok(hasPen(name, "caveat", "blue"));
  });

  test("your saved choice comes from the Sheet, matching your name ignoring capitalization", async () => {
    app = await loadApp({ seed: { ...seed(), people: [person("kyle", "kalam", "purple"), person("Kyle", "apple", "red")] } });
    assert.ok(hasPen(app.$("#nav-user"), "kalam", "purple"), "the first row for a name counts");
  });

  test("a choice the site doesn't offer falls back to the default", async () => {
    app = await loadApp({ seed: { ...seed(), people: [person("Kyle", "comic-sans", 'x" onclick="y')] } });
    assert.ok(hasPen(app.$("#nav-user"), "caveat", "blue"));
  });

  test("tapping your name opens a picker with your name in each handwriting, and the pen colors", async () => {
    app = await loadApp({ seed: { ...seed(), people: [person("Kyle", "patrick", "sepia")] } });
    const name = app.$("#nav-user");
    assert.ok(!isOpen());
    assert.equal(name.getAttribute("aria-expanded"), "false");

    name.click();
    assert.ok(isOpen());
    assert.equal(name.getAttribute("aria-expanded"), "true");
    assert.deepEqual(app.$$(".pen-font-label").map((l) => l.textContent), ["Quick", "Neat", "Rounded", "Cursive", "Felt pen"]);
    assert.ok(app.$$(".pen-font-sample").every((s) => s.textContent === "Kyle"));
    assert.deepEqual(app.$$('input[name="pen"]').map((i) => i.labels[0].textContent.trim()), ["Blue-black", "Black", "Sepia", "Red", "Green", "Purple"]);
    assert.equal(app.$('input[name="handwriting"]:checked').value, "patrick");
    assert.equal(app.$('input[name="pen"]:checked').value, "sepia");
    assert.equal(app.document.activeElement, app.$('input[name="handwriting"]:checked'));

    name.click();
    assert.ok(!isOpen());
  });

  test("a choice shows at once and is saved to the Sheet with both settings", async () => {
    app = await loadApp({ seed: seed() });
    app.$("#nav-user").click();
    choose("handwriting", "apple");

    const name = app.$("#nav-user");
    assert.ok(hasPen(name, "apple", "blue"));
    assert.ok(!name.classList.contains("hand-caveat"));
    assert.ok(hasPen(app.$("#pen-preview"), "apple", "blue"));
    assert.ok(isOpen());
    await app.settle();
    assert.deepEqual(app.callsTo("setPen").map(({ author_name, handwriting, pen }) => ({ author_name, handwriting, pen })), [
      { author_name: "Kyle", handwriting: "apple", pen: "blue" }
    ]);
    assert.deepEqual(app.backend.db.people.map((p) => [p.person_name, p.handwriting, p.pen]), [["Kyle", "apple", "blue"]]);
    assert.equal(app.window.localStorage.getItem("rb_handwriting"), null, "not kept on the device");
  });

  test("picking several quickly sends one save at a time and ends with the last pick", async () => {
    app = await loadApp({ seed: seed(), latency: 20 });
    app.$("#nav-user").click();
    choose("handwriting", "apple");
    choose("pen", "green");
    choose("handwriting", "nanum");
    assert.equal(app.callsTo("setPen").length, 1, "the rest wait for the first");
    await app.settle();

    assert.deepEqual(app.callsTo("setPen").map((c) => [c.handwriting, c.pen]), [["apple", "blue"], ["nanum", "green"]]);
    assert.deepEqual(app.backend.db.people.map((p) => [p.handwriting, p.pen]), [["nanum", "green"]]);
    assert.ok(hasPen(app.$("#nav-user"), "nanum", "green"));
  });

  test("if saving fails, your handwriting goes back and the reason shows", async () => {
    app = await loadApp({ seed: { ...seed(), people: [person("Kyle", "kalam", "red")] } });
    app.backend.handlers.setPen = () => ({ ok: false, error: "The Sheet is busy." });
    app.$("#nav-user").click();
    choose("pen", "green");
    assert.ok(hasPen(app.$("#nav-user"), "kalam", "green"));
    await app.settle();

    assert.ok(hasPen(app.$("#nav-user"), "kalam", "red"));
    assert.equal(app.$('input[name="pen"]:checked').value, "red");
    assert.match(app.message(), /Couldn’t save your handwriting\. The Sheet is busy\./);
  });

  test("Done, clicking elsewhere, Escape or going to another page closes it", async () => {
    app = await loadApp({ seed: seed() });
    const name = app.$("#nav-user");

    name.click();
    app.$("#btn-pen-done").click();
    assert.ok(!isOpen());
    assert.equal(name.getAttribute("aria-expanded"), "false");
    assert.equal(app.document.activeElement, name);

    name.click();
    app.$(".pen-panel legend").click();
    assert.ok(isOpen(), "clicking inside keeps it open");
    app.$("#list-summary").click();
    assert.ok(!isOpen());

    name.click();
    app.document.dispatchEvent(new app.window.KeyboardEvent("keydown", { key: "Escape" }));
    assert.ok(!isOpen());
    assert.equal(app.document.activeElement, name);

    name.click();
    await app.go("#/recipe/r2");
    assert.ok(!isOpen());
  });

  test("it and the ☰ menu don't open at the same time", async () => {
    app = await loadApp({ seed: seed() });
    app.$("#nav-user").click();
    app.$("#btn-menu").click();
    assert.ok(!isOpen());
    assert.ok(!app.$("#site-menu").classList.contains("hidden"));

    app.$("#nav-user").click();
    assert.ok(isOpen());
    assert.ok(app.$("#site-menu").classList.contains("hidden"));
  });

  test("signing in as someone else shows their handwriting, not the last person's", async () => {
    app = await loadApp({ seed: { ...seed(), people: [person("Kyle", "apple", "red")] } });
    app.$("#btn-menu").click();
    app.$("#btn-logout").click();
    app.$("#login-name").value = "Mom";
    app.$("#login-key").value = ACCESS_KEY;
    app.submit(app.$("#login-form"));
    await app.settle();
    assert.ok(hasPen(app.$("#nav-user"), "caveat", "blue"));
  });

  test("a name can't inject HTML into the picker", async () => {
    app = await loadApp({ seed: seed(), userName: "<img src=x onerror=alert(1)>" });
    app.$("#nav-user").click();
    assert.equal(app.$$("#pen-panel img").length, 0);
    assert.equal(app.$(".pen-font-sample").textContent, "<img src=x onerror=alert(1)>");
  });
});

describe("favorites", () => {
  const withFavorites = (...favorites) => ({ ...seed(), favorites });
  const fav = (recipe_id, person_name = "Kyle") => ({ recipe_id, person_name, timestamp: "2026-11-05T12:00:00.000Z" });
  const star = () => app.$("#recipe-article .star-button");
  const favoriteTitles = () => app.$$("#favorites-list a").map((a) => a.textContent);

  test("the list shows your favorites (any capitalization), but not other people's", async () => {
    app = await loadApp({ seed: withFavorites(fav("r3", "kyle"), fav("r1"), fav("r2", "Alex")) });
    assert.equal(app.callsTo("fetchData")[0].author_name, "Kyle");
    await app.go("#/favorites");
    assert.equal(app.visibleView(), "favorites-view");
    assert.deepEqual(favoriteTitles(), ["Brownies", "Lasagna"]);
    assert.equal(app.$("#favorites-summary").textContent, "2 recipes");
    assert.equal(app.$("#favorites-list a").getAttribute("href"), "#/recipe/r3");
  });

  test("the list is grouped by category like the recipe list, with comment and note counts but no stars", async () => {
    app = await loadApp({ seed: withFavorites(fav("r4"), fav("r1"), fav("r3"), fav("r2")) });
    await app.go("#/favorites");
    assert.deepEqual(app.$$("#favorites-list .category-heading").map((h) => h.textContent), ["dessert", "Dinner", "Other"]);
    assert.deepEqual(favoriteTitles(), ["Apple Pie", "Brownies", "Lasagna", "Mystery Stew"]);
    const lasagna = app.$$("#favorites-list li").find((li) => li.textContent.includes("Lasagna"));
    assert.match(lasagna.textContent, /· 2 comments$/);
    assert.equal(app.$("#favorites-list .favorite-mark"), null);
  });

  test("the list has thumbnails too", async () => {
    app = await loadApp({ seed: withFavorites(fav("r1"), fav("r3")) });
    await app.go("#/favorites");
    assert.deepEqual(app.$$("#favorites-list .thumb").map((t) => t.querySelector("img")?.getAttribute("src") ?? t.dataset.initial), ["B", "https://food.example/l.jpg"]);
  });

  test("with no favorites yet, the list says how to add one", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/favorites");
    assert.deepEqual(favoriteTitles(), []);
    assert.match(app.$("#favorites-summary").textContent, /Nothing here yet. Tap the star/);
  });

  test("a favorite whose recipe was deleted is left out", async () => {
    app = await loadApp({ seed: withFavorites(fav("gone"), fav("r2")) });
    await app.go("#/favorites");
    assert.deepEqual(favoriteTitles(), ["Apple Pie"]);
  });

  test("your favorites get a star in the recipe list", async () => {
    app = await loadApp({ seed: withFavorites(fav("r1"), fav("r2", "Alex")) });
    const marked = app.$$("#recipe-list li").filter((li) => li.querySelector(".favorite-mark")).map((li) => li.querySelector("a").textContent);
    assert.deepEqual(marked, ["Lasagna"]);
    assert.match(app.$(".favorite-mark").getAttribute("aria-label"), /favorite/);
  });

  test("the star beside a recipe's title shows whether it's a favorite", async () => {
    app = await loadApp({ seed: withFavorites(fav("r1")) });
    await app.go("#/recipe/r1");
    assert.ok(star().closest(".title-row").querySelector("h1"));
    assert.equal(star().getAttribute("aria-pressed"), "true");
    assert.equal(star().getAttribute("aria-label"), "Favorite");
    assert.match(star().title, /Remove/);
    await app.go("#/recipe/r2");
    assert.equal(star().getAttribute("aria-pressed"), "false");
    assert.match(star().title, /Add/);
  });

  test("tapping the star adds the recipe at once, saves it once, and it shows in the list", async () => {
    app = await loadApp({ seed: seed(), latency: 20 });
    await app.go("#/recipe/r2");
    star().focus();
    star().click();
    star().click();
    assert.equal(star().getAttribute("aria-pressed"), "true", "the star fills before the save finishes");
    assert.ok(star().classList.contains("is-on"));
    await app.settle();

    assert.equal(app.callsTo("setFavorite").length, 1);
    assert.deepEqual(
      (({ recipe_id, author_name, favorite }) => ({ recipe_id, author_name, favorite }))(app.callsTo("setFavorite")[0]),
      { recipe_id: "r2", author_name: "Kyle", favorite: true }
    );
    assert.equal(app.document.activeElement, star(), "focus stays on the star");
    assert.match(app.message(), /Added to your favorites. See them all/);
    assert.equal(app.$("#global-msg a").getAttribute("href"), "#/favorites");

    await app.go("#/favorites");
    assert.deepEqual(favoriteTitles(), ["Apple Pie"]);
  });

  test("tapping a filled star removes the recipe", async () => {
    app = await loadApp({ seed: withFavorites(fav("r1")) });
    await app.go("#/recipe/r1");
    star().click();
    await app.settle();
    assert.equal(star().getAttribute("aria-pressed"), "false");
    assert.equal(app.callsTo("setFavorite")[0].favorite, false);
    assert.deepEqual(app.backend.db.favorites, []);
    assert.match(app.message(), /Removed from your favorites/);

    await app.go("#/favorites");
    assert.deepEqual(favoriteTitles(), []);
  });

  test("starring doesn't redraw the recipe, so a note being written stays open", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");
    app.$('[data-line-section="steps"][data-line-index="1"] .line-text').click();
    app.$("#line-note-text").value = "half-written";
    star().click();
    await app.settle();
    assert.equal(app.$("#line-note-text").value, "half-written");
  });

  test("if saving fails, the star goes back and the reason shows", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r2");
    app.backend.db.recipes = app.backend.db.recipes.filter((r) => r.recipe_id !== "r2");
    star().click();
    await app.settle();
    assert.equal(star().getAttribute("aria-pressed"), "false");
    assert.match(app.message(), /Recipe not found/);
    assert.deepEqual([...app.state.favorites], []);
  });

  test("if you leave the recipe before a failed save finishes, the next recipe's star isn't touched", async () => {
    app = await loadApp({ seed: withFavorites(fav("r3")), latency: 20 });
    await app.go("#/recipe/r2");
    app.backend.db.recipes = app.backend.db.recipes.filter((r) => r.recipe_id !== "r2");
    star().click();
    app.window.location.hash = "#/recipe/r3";
    await app.settle();
    assert.equal(star().getAttribute("aria-pressed"), "true");
    assert.deepEqual([...app.state.favorites], ["r3"]);
  });

  test("signing in as someone else shows their favorites, not the last person's", async () => {
    app = await loadApp({ seed: withFavorites(fav("r1"), fav("r2", "Alex")) });
    app.$("#btn-menu").click();
    app.$("#btn-logout").click();
    assert.deepEqual([...app.state.favorites], []);
    app.$("#login-name").value = "Alex";
    app.$("#login-key").value = ACCESS_KEY;
    app.submit(app.$("#login-form"));
    await app.settle();
    await app.go("#/favorites");
    assert.deepEqual(favoriteTitles(), ["Apple Pie"]);
  });
});

describe("want to try", () => {
  const withWants = (...wantToTry) => ({ ...seed(), wantToTry });
  const want = (recipe_id, person_name = "Kyle") => ({ recipe_id, person_name, timestamp: "2026-11-05T12:00:00.000Z" });
  const bookmark = () => app.$("#recipe-article .want-button");
  const wantTitles = () => app.$$("#want-to-try-list a").map((a) => a.textContent);

  test("the list shows your recipes (any capitalization), grouped by category, but not other people's", async () => {
    app = await loadApp({ seed: withWants(want("r3", "kyle"), want("r1"), want("r2", "Alex"), want("gone")) });
    await app.go("#/want-to-try");
    assert.equal(app.visibleView(), "want-to-try-view");
    assert.deepEqual(app.$$("#want-to-try-list .category-heading").map((h) => h.textContent), ["dessert", "Dinner"]);
    assert.deepEqual(wantTitles(), ["Brownies", "Lasagna"]);
    assert.equal(app.$("#want-to-try-summary").textContent, "2 recipes");
    assert.equal(app.$$("#want-to-try-list .thumb").length, 2);
  });

  test("with nothing on it yet, the list says how to add one", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/want-to-try");
    assert.deepEqual(wantTitles(), []);
    assert.match(app.$("#want-to-try-summary").textContent, /Nothing here yet. Tap the bookmark/);
  });

  test("the recipe list marks them with a bookmark, beside any favorite star", async () => {
    app = await loadApp({ seed: { ...withWants(want("r1"), want("r3"), want("r2", "Alex")), favorites: [want("r1")] } });
    const marks = (sel) => app.$$(`${sel} li`).map((li) => [li.querySelector("a").textContent, [...li.querySelectorAll(".list-mark")].map((m) => m.className.split(" ")[1])]);
    assert.deepEqual(marks("#recipe-list").filter(([, m]) => m.length), [["Brownies", ["want-mark"]], ["Lasagna", ["want-mark", "favorite-mark"]]]);
    assert.match(app.$(".want-mark").getAttribute("aria-label"), /want-to-try/);

    // Each list page shows the other list's mark, but not its own.
    await app.go("#/want-to-try");
    assert.equal(app.$$("#want-to-try-list .want-mark").length, 0);
    assert.equal(app.$$("#want-to-try-list .favorite-mark").length, 1);
    await app.go("#/favorites");
    assert.equal(app.$$("#favorites-list .want-mark").length, 1);
  });

  test("the bookmark sits beside the star and shows whether the recipe is on your list", async () => {
    app = await loadApp({ seed: withWants(want("r1")) });
    await app.go("#/recipe/r1");
    const buttons = app.$$(".title-row .list-button").map((b) => b.getAttribute("aria-label"));
    assert.deepEqual(buttons, ["Want to try", "Favorite"]);
    assert.equal(bookmark().getAttribute("aria-pressed"), "true");
    assert.match(bookmark().title, /Remove/);
    await app.go("#/recipe/r2");
    assert.equal(bookmark().getAttribute("aria-pressed"), "false");
    assert.match(bookmark().title, /Add/);
  });

  test("tapping the bookmark adds the recipe at once, saves it once, and leaves favorites alone", async () => {
    app = await loadApp({ seed: seed(), latency: 20 });
    await app.go("#/recipe/r2");
    bookmark().focus();
    bookmark().click();
    bookmark().click();
    assert.equal(bookmark().getAttribute("aria-pressed"), "true", "it fills before the save finishes");
    await app.settle();

    assert.equal(app.callsTo("setWantToTry").length, 1);
    assert.deepEqual(
      (({ recipe_id, author_name, want }) => ({ recipe_id, author_name, want }))(app.callsTo("setWantToTry")[0]),
      { recipe_id: "r2", author_name: "Kyle", want: true }
    );
    assert.equal(app.callsTo("setFavorite").length, 0);
    assert.equal(app.$("#recipe-article .star-button").getAttribute("aria-pressed"), "false");
    assert.equal(app.document.activeElement, bookmark(), "focus stays on the bookmark");
    assert.match(app.message(), /Added to the recipes you want to try. See them all/);
    assert.equal(app.$("#global-msg a").getAttribute("href"), "#/want-to-try");

    await app.go("#/want-to-try");
    assert.deepEqual(wantTitles(), ["Apple Pie"]);
  });

  test("tapping a filled bookmark takes the recipe off", async () => {
    app = await loadApp({ seed: withWants(want("r1")) });
    await app.go("#/recipe/r1");
    bookmark().click();
    await app.settle();
    assert.equal(bookmark().getAttribute("aria-pressed"), "false");
    assert.equal(app.callsTo("setWantToTry")[0].want, false);
    assert.deepEqual(app.backend.db.wantToTry, []);
    assert.match(app.message(), /Removed from the recipes you want to try/);
  });

  test("if saving fails, the bookmark goes back and the reason shows", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r2");
    app.backend.db.recipes = app.backend.db.recipes.filter((r) => r.recipe_id !== "r2");
    bookmark().click();
    await app.settle();
    assert.equal(bookmark().getAttribute("aria-pressed"), "false");
    assert.match(app.message(), /Recipe not found/);
    assert.deepEqual([...app.state.wantToTry], []);
  });

  test("signing out forgets your list", async () => {
    app = await loadApp({ seed: withWants(want("r1")) });
    app.$("#btn-menu").click();
    app.$("#btn-logout").click();
    assert.deepEqual([...app.state.wantToTry], []);
  });
});

describe("tags", () => {
  const tg = (recipe_id, tag, added_by = "Mom") => ({ recipe_id, tag, added_by, timestamp: "2026-11-05T12:00:00.000Z" });
  const withTags = (...tags) => ({ ...seed(), tags });
  const box = () => app.$("#recipe-article .recipe-tags");
  const chip = (tag) => app.$$("#recipe-article .tag-chips .tag").find((c) => c.dataset.tag === tag);
  const chipNames = () => app.$$("#recipe-article .tag-chips .tag").map((c) => c.dataset.tag);
  const shownTags = () => app.$$("#recipe-article .recipe-tags a.tag").map((a) => a.textContent);
  const filterChip = (tag, filter = "#tag-filter") => app.$$(`${filter} .tag`).find((c) => c.dataset.tag === tag);
  const filterChips = (filter = "#tag-filter") => app.$$(`${filter} .tag`).map((c) => c.textContent);
  const listedTitles = (list = "#recipe-list") => app.$$(`${list} a`).map((a) => a.textContent);
  const openPicker = () => app.$("#recipe-article [data-action=\"edit-tags\"]").click();

  test("the recipe page shows everyone's tags on it, linking to the recipe list", async () => {
    app = await loadApp({ seed: withTags(tg("r1", "fancy", "Kyle"), tg("r1", "low-effort"), tg("r1", "spicy", "Alex"), tg("r1", "Spicy"), tg("r2", "weeknight")) });
    await app.go("#/recipe/r1");
    assert.deepEqual(shownTags(), ["low-effort", "fancy", "spicy"], "in the picker's order, once each");
    assert.equal(app.$("#recipe-article a.tag").getAttribute("href"), "#/?tags=low-effort");
    assert.equal(app.$("#recipe-article .edit-tags").textContent, "Edit tags");
    await app.go("#/recipe/r3");
    assert.deepEqual(shownTags(), []);
    assert.equal(app.$("#recipe-article .edit-tags").textContent, "Add tags");
  });

  test("Add tags opens a picker with the suggestions and every tag in the book, this recipe's marked", async () => {
    app = await loadApp({ seed: withTags(tg("r1", "fancy"), tg("r2", "Grandma's", "Alex"), tg("r2", "brunch")) });
    await app.go("#/recipe/r1");
    openPicker();
    assert.ok(box().classList.contains("is-editing"));
    assert.deepEqual(chipNames(), ["low-effort", "fancy", "weeknight", "make-ahead", "brunch", "grandma's"]);
    assert.equal(chip("fancy").getAttribute("aria-pressed"), "true");
    assert.equal(chip("brunch").getAttribute("aria-pressed"), "false");
    assert.equal(app.document.activeElement, chip("low-effort"));
    assert.match(box().textContent, /Everyone sees these tags/);
  });

  test("tapping a chip tags the recipe at once, saves it once, and keeps focus on the chip", async () => {
    app = await loadApp({ seed: seed(), latency: 20 });
    await app.go("#/recipe/r2");
    openPicker();
    chip("fancy").focus();
    chip("fancy").click();
    chip("fancy").click();
    assert.equal(chip("fancy").getAttribute("aria-pressed"), "true", "before the save finishes");
    await app.settle();
    assert.equal(app.callsTo("setTag").length, 1);
    assert.deepEqual(
      (({ recipe_id, author_name, tag, tagged }) => ({ recipe_id, author_name, tag, tagged }))(app.callsTo("setTag")[0]),
      { recipe_id: "r2", author_name: "Kyle", tag: "fancy", tagged: true }
    );
    assert.equal(app.document.activeElement, chip("fancy"));

    app.$("#recipe-article [data-action=\"done-tags\"]").click();
    assert.deepEqual(shownTags(), ["fancy"]);
    assert.equal(app.document.activeElement, app.$("#recipe-article .edit-tags"));
  });

  test("tapping a marked chip takes the tag off, even one someone else added", async () => {
    app = await loadApp({ seed: withTags(tg("r1", "fancy", "Alex")) });
    await app.go("#/recipe/r1");
    openPicker();
    chip("fancy").click();
    await app.settle();
    assert.equal(chip("fancy").getAttribute("aria-pressed"), "false");
    assert.equal(app.callsTo("setTag")[0].tagged, false);
    assert.deepEqual(app.backend.db.tags, []);
  });

  test("a new tag is tidied up and added; commas separate several, and the box empties", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r2");
    openPicker();
    app.$("#new-tag").value = "  Date Night, fancy ,, ";
    app.submit(app.$("#recipe-article .tag-form"));
    await app.settle();
    assert.deepEqual(app.callsTo("setTag").map((c) => c.tag).sort(), ["date-night", "fancy"]);
    assert.equal(app.$("#new-tag").value, "");
    assert.equal(app.document.activeElement, app.$("#new-tag"));
    assert.equal(chip("date-night").getAttribute("aria-pressed"), "true");

    // Taking a new tag off again leaves its chip there, so it doesn't vanish under your finger.
    chip("date-night").click();
    await app.settle();
    assert.equal(chip("date-night").getAttribute("aria-pressed"), "false");
  });

  test("adding a tag the recipe already has, or an empty one, sends nothing", async () => {
    app = await loadApp({ seed: withTags(tg("r1", "fancy")) });
    await app.go("#/recipe/r1");
    openPicker();
    app.$("#new-tag").value = "FANCY";
    app.submit(app.$("#recipe-article .tag-form"));
    app.$("#new-tag").value = " , ";
    app.submit(app.$("#recipe-article .tag-form"));
    await app.settle();
    assert.equal(app.callsTo("setTag").length, 0);
  });

  test("if saving fails, the chip goes back and the reason shows", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r2");
    app.backend.db.recipes = app.backend.db.recipes.filter((r) => r.recipe_id !== "r2");
    openPicker();
    chip("fancy").click();
    await app.settle();
    assert.equal(chip("fancy").getAttribute("aria-pressed"), "false");
    assert.match(app.message(), /Recipe not found/);
    assert.deepEqual([...app.state.tags], []);
  });

  test("tagging doesn't redraw the recipe, so a note being written stays open", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");
    app.$('[data-line-section="steps"][data-line-index="1"] .line-text').click();
    app.$("#line-note-text").value = "half-written";
    openPicker();
    chip("fancy").click();
    await app.settle();
    assert.equal(app.$("#line-note-text").value, "half-written");
  });

  test("Escape closes the picker, and leaving the recipe closes it too", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");
    openPicker();
    app.document.dispatchEvent(new app.window.KeyboardEvent("keydown", { key: "Escape" }));
    assert.ok(!box().classList.contains("is-editing"));
    openPicker();
    await app.go("#/recipe/r2");
    assert.ok(!box().classList.contains("is-editing"));
  });

  test("tag names can't inject HTML", async () => {
    app = await loadApp({ seed: withTags(tg("r1", "<img src=x onerror=alert(1)>")) });
    await app.go("#/recipe/r1");
    openPicker();
    await app.go("#/");
    assert.equal(app.$$("#recipe-article img:not(.recipe-photo), #tag-filter img").length, 0);
    assert.match(app.$("#tag-filter .tag").textContent, /<img/);
  });

  test("the recipe list shows every tag under the search box, with how many recipes have it", async () => {
    app = await loadApp({ seed: withTags(tg("r1", "fancy"), tg("r3", "fancy"), tg("r2", "weeknight"), tg("r2", "fancy", "Alex"), tg("gone", "fancy")) });
    assert.deepEqual(filterChips(), ["fancy 3", "weeknight 1"], "deleted recipes aren't counted");
    assert.ok(app.$$("#tag-filter .tag").every((c) => c.getAttribute("aria-pressed") === "false"));
    assert.deepEqual(listedTitles(), ["Apple Pie", "Brownies", "Lasagna", "Mystery Stew"]);
    assert.equal(app.$("#list-summary").textContent, "4 recipes");
  });

  test("there's no Tags page any more, and with no tags there's no row of them", async () => {
    app = await loadApp({ seed: seed() });
    assert.equal(app.$("#tags-view"), null);
    assert.equal(app.$('#site-menu a[href="#/tags"]'), null);
    assert.equal(app.$$("#tag-filter .tag").length, 0);
  });

  test("picking tags shows the recipes with all of them, grouped by category; Back undoes it", async () => {
    app = await loadApp({ seed: withTags(tg("r1", "fancy"), tg("r3", "fancy"), tg("r3", "low-effort"), tg("r2", "low-effort")) });
    filterChip("fancy").click();
    assert.equal(app.window.location.hash, "#/?tags=fancy");
    assert.equal(app.document.activeElement, filterChip("fancy"));
    assert.equal(filterChip("fancy").getAttribute("aria-pressed"), "true");
    assert.deepEqual(app.$$("#recipe-list .category-heading").map((h) => h.textContent), ["dessert", "Dinner"]);
    assert.deepEqual(listedTitles(), ["Brownies", "Lasagna"]);
    assert.equal(app.$("#list-summary").textContent, "2 of 4 recipes are tagged “fancy”.");

    filterChip("low-effort").click();
    assert.equal(app.window.location.hash, "#/?tags=fancy,low-effort");
    assert.deepEqual(listedTitles(), ["Brownies"]);
    assert.equal(app.$("#list-summary").textContent, "1 of 4 recipes are tagged “fancy” and “low-effort”.");
    assert.deepEqual(filterChips(), ["fancy 2", "low-effort 2"], "counts are of the whole list");

    filterChip("fancy").click();
    assert.equal(app.window.location.hash, "#/?tags=low-effort");
    assert.deepEqual(listedTitles(), ["Apple Pie", "Brownies"]);

    app.window.history.back();
    await app.settle();
    assert.equal(app.window.location.hash, "#/?tags=fancy,low-effort");
    assert.deepEqual(listedTitles(), ["Brownies"]);
  });

  test("tags and the search box narrow the list down together", async () => {
    app = await loadApp({ seed: withTags(tg("r2", "fancy"), tg("r3", "fancy"), tg("r1", "fancy")) });
    filterChip("fancy").click();
    app.type(app.$("#search"), "bake");
    assert.deepEqual(listedTitles(), []);
    app.type(app.$("#search"), "cocoa");
    assert.deepEqual(listedTitles(), ["Brownies"]);
    assert.equal(app.$("#list-summary").textContent, "1 of 4 recipes tagged “fancy” match “cocoa”.");
    assert.equal(filterChip("fancy").getAttribute("aria-pressed"), "true", "typing keeps the tag picked");
  });

  test("a tag on the recipe page opens the recipe list with it picked", async () => {
    app = await loadApp({ seed: withTags(tg("r1", "make-ahead"), tg("r2", "make-ahead")) });
    await app.go("#/recipe/r1");
    await app.go(app.$("#recipe-article a.tag").getAttribute("href"));
    assert.equal(app.visibleView(), "list-view");
    assert.equal(filterChip("make-ahead").getAttribute("aria-pressed"), "true");
    assert.deepEqual(listedTitles(), ["Apple Pie", "Lasagna"]);
  });

  test("an old Tags page link opens the recipe list with its tags picked", async () => {
    app = await loadApp({ seed: withTags(tg("r1", "fancy"), tg("r1", "date-night")) });
    await app.go("#/tags/Date%20Night,fancy");
    assert.equal(app.visibleView(), "list-view");
    assert.equal(app.window.location.hash, "#/?tags=date-night,fancy");
    assert.deepEqual(listedTitles(), ["Lasagna"]);
  });

  test("a link to a tag no recipe has says so, and the tag can be unpicked", async () => {
    app = await loadApp({ seed: withTags(tg("r1", "fancy")) });
    await app.go("#/?tags=Date%20Night");
    assert.equal(filterChip("date-night").getAttribute("aria-pressed"), "true");
    assert.equal(filterChip("date-night").textContent, "date-night 0");
    assert.equal(app.$("#list-summary").textContent, "0 of 4 recipes are tagged “date-night”.");
    filterChip("date-night").click();
    assert.deepEqual(filterChips(), ["fancy 1"]);
    assert.equal(listedTitles().length, 4);
  });

  test("searching the recipe list finds tags too", async () => {
    app = await loadApp({ seed: withTags(tg("r4", "make-ahead"), tg("r2", "make-ahead", "Alex")) });
    app.type(app.$("#search"), "make-a");
    assert.deepEqual(app.$$("#recipe-list a").map((a) => a.textContent), ["Apple Pie", "Mystery Stew"]);
  });

  test("favorites and want to try have their own search box and tags, from their recipes only", async () => {
    app = await loadApp({
      seed: {
        ...withTags(tg("r1", "fancy"), tg("r3", "fancy"), tg("r3", "low-effort"), tg("r2", "weeknight")),
        favorites: [{ recipe_id: "r1", person_name: "Kyle" }, { recipe_id: "r3", person_name: "Kyle" }],
        wantToTry: [{ recipe_id: "r2", person_name: "Kyle" }, { recipe_id: "r3", person_name: "Kyle" }]
      }
    });
    await app.go("#/favorites");
    assert.deepEqual(filterChips("#favorites-tag-filter"), ["fancy 2", "low-effort 1"]);
    filterChip("low-effort", "#favorites-tag-filter").click();
    assert.equal(app.window.location.hash, "#/favorites?tags=low-effort");
    assert.equal(app.document.activeElement, filterChip("low-effort", "#favorites-tag-filter"));
    assert.deepEqual(listedTitles("#favorites-list"), ["Brownies"]);
    assert.equal(app.$("#favorites-summary").textContent, "1 of 2 recipes are tagged “low-effort”.");

    await app.go("#/want-to-try");
    assert.deepEqual(filterChips("#want-to-try-tag-filter"), ["fancy 1", "low-effort 1", "weeknight 1"]);
    app.type(app.$("#want-to-try-search"), "apple");
    assert.deepEqual(listedTitles("#want-to-try-list"), ["Apple Pie"]);
    assert.equal(app.$("#want-to-try-summary").textContent, "1 of 2 recipes match “apple”.");

    await app.go("#/");
    assert.equal(app.$("#search").value, "", "each page keeps its own search");
    assert.equal(listedTitles().length, 4);
    await app.go("#/want-to-try");
    assert.equal(app.$("#want-to-try-search").value, "apple");
    assert.deepEqual(listedTitles("#want-to-try-list"), ["Apple Pie"]);
  });

  test("an empty favorites list hides its search box and tags", async () => {
    app = await loadApp({ seed: withTags(tg("r1", "fancy")) });
    await app.go("#/favorites");
    assert.ok(app.$("#favorites-filters").classList.contains("hidden"));
    assert.match(app.$("#favorites-summary").textContent, /Nothing here yet/);
  });

  test("deleting a recipe drops its tags from the list's tag counts", async () => {
    app = await loadApp({ seed: withTags(tg("r1", "fancy"), tg("r3", "fancy")) });
    await app.go("#/edit/r1");
    app.$("#btn-delete-recipe").click();
    app.$("#btn-confirm-delete").click();
    await app.settle();
    await app.go("#/");
    assert.deepEqual(filterChips(), ["fancy 1"]);
  });

  test("a tag you add shows for everyone else", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r2");
    openPicker();
    chip("fancy").click();
    await app.settle();
    app.$("#btn-menu").click();
    app.$("#btn-logout").click();
    assert.deepEqual([...app.state.tags], []);
    app.$("#login-name").value = "Alex";
    app.$("#login-key").value = ACCESS_KEY;
    app.submit(app.$("#login-form"));
    await app.settle();
    await app.go("#/?tags=fancy");
    assert.deepEqual(app.$$("#tag-filter .tag").map((c) => c.dataset.tag), ["fancy"]);
    assert.deepEqual(listedTitles(), ["Apple Pie"]);
  });
});

describe("cooking mode", () => {
  const button = () => app.$("#recipe-article .cooking-switch");
  const isOn = () => button().getAttribute("aria-checked") === "true";

  test("a Cooking mode switch is at the top of the recipe, off to start", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");
    assert.equal(app.$(".recipe-header").firstElementChild, button().closest(".cooking-row"));
    assert.equal(button().getAttribute("role"), "switch");
    assert.equal(button().textContent, "Cooking mode");
    assert.equal(isOn(), false);
    assert.match(app.$("#cooking-hint").textContent, /Keeps your screen on/);
    assert.equal(app.wakeLock.requests, 0);
  });

  test("tapping it keeps the screen on, and tapping again lets it go", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");
    button().focus();
    button().click();
    assert.equal(isOn(), true);
    await app.settle();
    assert.equal(app.wakeLock.held.length, 1);
    assert.equal(app.wakeLock.held[0].type, "screen");
    assert.match(app.$("#cooking-hint").textContent, /will stay on/);
    assert.equal(app.document.activeElement, button(), "focus stays on the switch");

    button().click();
    await app.settle();
    assert.equal(isOn(), false);
    assert.equal(app.wakeLock.held.length, 0);
    assert.equal(app.wakeLock.requests, 1);
  });

  for (const [where, hash] of [["the recipe list", "#/"], ["another recipe", "#/recipe/r2"], ["favorites", "#/favorites"], ["the edit page", "#/edit/r1"]]) {
    test(`going to ${where} turns it off`, async () => {
      app = await loadApp({ seed: seed() });
      await app.go("#/recipe/r1");
      button().click();
      await app.settle();
      await app.go(hash);
      assert.equal(app.wakeLock.held.length, 0);
      assert.equal(app.state.cooking, false);
      await app.go("#/recipe/r1");
      assert.equal(isOn(), false, "it's off when you come back");
      assert.equal(app.wakeLock.held.length, 0);
    });
  }

  test("redrawing the recipe (writing a note) leaves it on", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");
    button().click();
    await app.settle();
    app.$('[data-line-section="steps"][data-line-index="1"] .line-text').click();
    assert.ok(app.$("#line-note-text"));
    assert.equal(isOn(), true);
    assert.equal(app.wakeLock.held.length, 1);
    assert.equal(app.wakeLock.requests, 1);
  });

  test("after switching away and back, it asks to keep the screen on again", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");
    button().click();
    await app.settle();
    app.wakeLock.setPageVisible(false);
    assert.equal(app.wakeLock.held.length, 0);
    app.wakeLock.setPageVisible(true);
    await app.settle();
    assert.equal(app.wakeLock.held.length, 1);
    assert.equal(isOn(), true);
  });

  test("switching away and back doesn't turn it on if it was off", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");
    app.wakeLock.setPageVisible(false);
    app.wakeLock.setPageVisible(true);
    await app.settle();
    assert.equal(app.wakeLock.requests, 0);
  });

  test("leaving before the browser answers still lets the screen go", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");
    button().click();
    app.window.location.hash = "#/";
    await app.settle();
    assert.equal(app.wakeLock.requests, 1);
    assert.equal(app.wakeLock.held.length, 0);
  });

  test("if the browser says no, it turns back off and says why", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");
    app.wakeLock.fail = new app.window.Error("NotAllowedError");
    button().click();
    await app.settle();
    assert.equal(isOn(), false);
    assert.match(app.message(), /wouldn’t keep the screen on/);
  });

  test("signing out turns it off", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");
    button().click();
    await app.settle();
    app.$("#btn-menu").click();
    app.$("#btn-logout").click();
    assert.equal(app.wakeLock.held.length, 0);
  });

  test("browsers that can't keep the screen on don't show the switch", async () => {
    app = await loadApp({ seed: seed(), wakeLock: false });
    await app.go("#/recipe/r1");
    assert.equal(button(), null);
    assert.ok(app.$(".recipe-header h1"));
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
  const headings = () => app.$$("#recipe-list .category-heading").map((h) => h.textContent);
  const titles = () => app.$$("#recipe-list a").map((a) => a.textContent);

  test("groups by category ignoring capitalization, with uncategorized recipes last", async () => {
    app = await loadApp({ seed: seed() });
    assert.deepEqual(headings(), ["dessert", "Dinner", "Other"]);
    assert.deepEqual(titles(), ["Apple Pie", "Brownies", "Lasagna", "Mystery Stew"]);
    assert.equal(app.$("#list-summary").textContent, "4 recipes");
  });

  test("shows how many comments and line notes each recipe has", async () => {
    app = await loadApp({ seed: lineSeed() });
    const row = (title) => app.$$("#recipe-list li").find((li) => li.textContent.includes(title)).textContent;
    assert.match(row("Lasagna"), /· 2 comments · 4 notes$/);
    assert.doesNotMatch(row("Apple Pie"), /comment|note/);
  });

  test("each recipe has a thumbnail of its photo, loaded lazily, or its first letter if it has none", async () => {
    const s = seed();
    s.recipes[1].title = "“apple” pie";
    s.recipes[2].image_url = "javascript:alert(1)";
    app = await loadApp({ seed: s });
    const thumb = (title) => app.$$("#recipe-list li").find((li) => li.textContent.includes(title)).querySelector(".thumb");

    const lasagna = thumb("Lasagna");
    assert.equal(lasagna.querySelector("img").getAttribute("src"), "https://food.example/l.jpg");
    assert.equal(lasagna.querySelector("img").getAttribute("loading"), "lazy");
    assert.equal(lasagna.querySelector("img").getAttribute("alt"), "");
    assert.ok(!lasagna.classList.contains("no-photo"));

    assert.ok(thumb("apple").classList.contains("no-photo"));
    assert.equal(thumb("apple").dataset.initial, "A", "skips the quote mark and capitalizes");
    assert.equal(thumb("Brownies").querySelector("img"), null, "only web links become photos");
    assert.equal(thumb("Brownies").dataset.initial, "B");
    assert.equal(lasagna.getAttribute("aria-hidden"), "true");
    assert.deepEqual(titles(), ["“apple” pie", "Brownies", "Lasagna", "Mystery Stew"], "one link per recipe");
  });

  test("a thumbnail that fails to load shows the letter, and isn't tried again", async () => {
    app = await loadApp({ seed: seed() });
    app.$("#recipe-list .thumb img").dispatchEvent(new app.window.Event("error"));
    const lasagna = () => app.$$("#recipe-list li").find((li) => li.textContent.includes("Lasagna")).querySelector(".thumb");
    assert.ok(lasagna().classList.contains("no-photo"));
    assert.equal(lasagna().querySelector("img"), null);

    app.type(app.$("#search"), "lasagna");
    assert.equal(lasagna().querySelector("img"), null, "not tried again when the list redraws");
    await app.go("#/recipe/r1");
    assert.equal(app.$(".recipe-photo"), null, "or on the recipe page");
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

  test("Add a recipe is on the list page, not in the header", async () => {
    app = await loadApp({ seed: seed() });
    const add = [...app.$$("#list-view a")].find((a) => a.textContent === "Add a recipe");
    assert.equal(add?.getAttribute("href"), "#/new");
    assert.equal(app.$('.site-top a[href="#/new"]'), null);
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
    assert.deepEqual([...ing.querySelectorAll(".line-text")].map((t) => t.textContent), ["1 lb beef", "1 can tomatoes", "12 noodles"]);

    const lists = app.$$(".steps ol");
    assert.deepEqual([...lists[0].querySelectorAll(".line-text")].map((t) => t.textContent), ["Brown the beef.", "Simmer."]);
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
    s.notes.push({ note_id: "ny", recipe_id: "x", author_name: "Eve", note_text: "<b>hi</b>", section: "ingredients", line_index: "0", line_text: "<b>salt</b>" });
    s.notes.push({ note_id: "nz", recipe_id: "x", author_name: "Eve", note_text: "x", section: "steps", line_index: "0", line_text: "<img src=x>" });
    app = await loadApp({ seed: s });
    await app.go("#/recipe/x");

    assert.equal(app.$("#recipe-article img"), null);
    assert.equal(app.$("#recipe-article h1").textContent, `<img src=x onerror="alert(1)">`);
    assert.equal(app.$(".ingredients .line-text").textContent, "<b>salt</b>");
    assert.equal(app.$(".margin-note .note-text").textContent, "<b>hi</b>");
    assert.equal(app.$(".margin-note b"), null);
    assert.match(app.$(".note-anchor").textContent, /“<img src=x>”/);
    assert.equal(app.$("#notes-list img"), null);
    assert.equal(app.$$("#recipe-article a").filter((a) => /javascript/.test(a.getAttribute("href"))).length, 0);
    assert.equal(app.$("#notes-list script"), null);
    assert.match(app.$("#notes-list .note-author").textContent, /<i>Eve<\/i>/);
  });

  test("Print, on the row with Edit recipe, opens the browser's print dialog without opening a line", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");
    let prints = 0;
    app.window.print = () => prints++;

    const print = app.$$(".recipe-actions button").find((b) => b.textContent === "Print");
    assert.ok(print);
    assert.equal(print.previousElementSibling.textContent, "Edit recipe");
    print.click();
    assert.equal(prints, 1);
    assert.equal(app.state.openLine, null);
    assert.equal(app.calls.length, 1); // just the first load
  });

  test("an unknown recipe falls back to the list with a message", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/nope");
    assert.equal(app.visibleView(), "list-view");
    assert.match(app.message(), /wasn’t found/);
  });
});

describe("comments", () => {
  test("the section is called Comments", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");
    assert.equal(app.$(".notes h2").textContent, "Comments");
    assert.equal(app.$("#note-form button").textContent, "Add comment");
  });

  test("lists comments oldest first; only your own (any capitalization) can be edited", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r1");

    assert.deepEqual(app.$$(".note-text").map((n) => n.textContent), ["Use more cheese", "Freezes well"]);
    assert.equal(app.note("Use more cheese").querySelector(".note-actions"), null);
    assert.ok(app.note("Freezes well").querySelector('[data-action="edit"]'));
  });

  test("adding a comment sends it once, shows it and clears the box", async () => {
    app = await loadApp({ seed: seed(), latency: 20 });
    await app.go("#/recipe/r2");
    assert.match(app.$("#notes-list").textContent, /No comments yet/);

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
    assert.equal(app.callsTo("addNote")[0].section, undefined, "a comment isn't attached to a line");
    assert.match(app.message(), /Comment added/);
  });

  test("an empty comment isn't sent", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r2");
    app.$("#note-text").value = "   ";
    app.submit(app.$("#note-form"));
    await app.settle();
    assert.equal(app.callsTo("addNote").length, 0);
  });

  test("editing your comment", async () => {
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

  test("cancelling an edit puts the comment back", async () => {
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
    assert.match(app.note("Freezes well").textContent, /Delete this comment\?/);
    app.note("Freezes well").querySelector('[data-action="cancel-delete"]').click();
    assert.equal(app.callsTo("deleteNote").length, 0);

    app.note("Freezes well").querySelector('[data-action="delete"]').click();
    app.note("Freezes well").querySelector('[data-action="confirm-delete"]').click();
    await app.settle();

    assert.equal(app.callsTo("deleteNote").length, 1);
    assert.equal(app.note("Freezes well"), undefined);
    assert.match(app.message(), /Comment deleted/);
  });
});

describe("line notes", () => {
  const line = (section, index) => app.$(`[data-line-section="${section}"][data-line-index="${index}"]`);
  const marginNote = (section, index) => line(section, index).querySelector(".margin-note .note-text")?.textContent;
  const sig = (section, index) => line(section, index).querySelector(".margin-sig")?.textContent;
  const alsoNames = (section, index) => [...line(section, index).querySelectorAll(".margin-name")].map((b) => b.textContent);
  const showAuthor = (section, index, name) =>
    [...line(section, index).querySelectorAll(".margin-name")].find((b) => b.textContent === name).click();

  test("each line with notes shows its latest note in the margin, signed", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");

    const simmer = line("steps", 1);
    assert.equal(simmer.querySelector(".line-text").textContent, "Simmer.");
    assert.ok(simmer.classList.contains("has-notes"));
    assert.equal(simmer.querySelectorAll(".margin-note").length, 1, "only one note per line");
    assert.equal(marginNote("steps", 1), "Agreed, and stir often");
    assert.match(sig("steps", 1), /^— kyle, Nov 11(, 2026)?$/);
    assert.equal(simmer.querySelector(".line-marker").getAttribute("aria-label"), "Change your note on step 2");

    assert.equal(marginNote("steps", 0), "Drain the fat first", "a note follows its line when steps move");
    assert.equal(line("steps", 0).querySelector(".line-marker").getAttribute("aria-label"), "Write a note on step 1");
    assert.ok(!line("steps", 2).classList.contains("has-notes"));
    assert.equal(line("steps", 2).querySelector(".margin-note"), null);
    assert.equal(line("steps", 2).querySelector(".line-marker").getAttribute("aria-label"), "Write a note on step 3");
    assert.ok(!line("ingredients", 0).classList.contains("has-notes"));
    assert.equal(app.$(".margin-form"), null, "no one is writing at first");
    assert.equal(app.$$('#recipe-article .margin-note button:not(.margin-name)').length, 0, "no buttons around the notes");
    assert.match(app.$(".line-hint").textContent, /Tap any ingredient or step/);
  });

  test("a note whose line was edited away is listed with the comments, quoting the old line", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");
    const detached = app.note("Half pork is nice");
    assert.ok(detached);
    assert.match(detached.querySelector(".note-anchor").textContent, /ingredient that has since changed: “2 lb beef”/);
    assert.deepEqual(app.$$("#notes-list .note-text").map((n) => n.textContent), ["Use more cheese", "Freezes well", "Half pork is nice"]);
  });

  test("tapping a line starts writing on it; tapping again, Cancel or Escape stops", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");

    line("ingredients", 1).querySelector(".line-text").click();
    assert.ok(line("ingredients", 1).classList.contains("is-open"));
    assert.equal(line("ingredients", 1).querySelector(".line-marker").getAttribute("aria-expanded"), "true");
    assert.equal(app.$("#line-note-text").value, "");
    assert.equal(app.$("#line-note-text").placeholder, "Write here…");
    assert.equal(app.$(".margin-form .margin-sig").textContent, "— Kyle", "already signed");
    assert.equal(app.$('.margin-form [data-action="erase"]'), null, "nothing of yours to erase");
    assert.equal(app.document.activeElement?.id, "line-note-text", "ready to type");

    line("ingredients", 1).querySelector(".line-text").click();
    assert.equal(app.$(".margin-form"), null);

    line("ingredients", 1).click();
    app.$('.margin-form [data-action="close-line"]').click();
    assert.equal(app.$(".margin-form"), null);
    assert.equal(app.document.activeElement, line("ingredients", 1).querySelector(".line-marker"));

    line("ingredients", 2).click();
    app.document.dispatchEvent(new app.window.KeyboardEvent("keydown", { key: "Escape" }));
    assert.equal(app.$(".margin-form"), null);
    assert.equal(app.calls.filter((c) => /Note$/.test(c.action)).length, 0);
  });

  test("only one line is written on at a time, and clicking inside doesn't stop it", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");
    line("steps", 1).click();
    line("steps", 0).click();
    assert.equal(app.$$(".margin-form").length, 1);
    assert.ok(line("steps", 0).querySelector(".margin-form"));
    assert.equal(marginNote("steps", 1), "Agreed, and stir often", "the other line's note is back");

    app.$("#line-note-text").click();
    app.$(".margin-form .margin-sig").click();
    assert.ok(app.$(".margin-form"));
  });

  test("writing a note on a line without notes", async () => {
    app = await loadApp({ seed: lineSeed(), latency: 20 });
    await app.go("#/recipe/r1");

    line("ingredients", 1).click();
    app.$("#line-note-text").value = "  Fire-roasted is better ";
    app.submit(app.$(".margin-form"));
    app.submit(app.$(".margin-form"));
    await app.settle();

    const calls = app.callsTo("addNote");
    assert.equal(calls.length, 1);
    assert.deepEqual(
      (({ recipe_id, author_name, note_text, section, line_index, line_text }) => ({ recipe_id, author_name, note_text, section, line_index, line_text }))(calls[0]),
      { recipe_id: "r1", author_name: "Kyle", note_text: "Fire-roasted is better", section: "ingredients", line_index: 1, line_text: "1 can tomatoes" }
    );
    assert.equal(app.$(".margin-form"), null, "done writing");
    assert.ok(line("ingredients", 1).classList.contains("has-notes"));
    assert.equal(marginNote("ingredients", 1), "Fire-roasted is better");
    assert.match(sig("ingredients", 1), /^— Kyle, /);
  });

  test("Enter saves; Shift+Enter doesn't", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");
    line("steps", 2).click();
    const textarea = app.$("#line-note-text");
    textarea.value = "Cover with foil";
    const press = (shiftKey) =>
      textarea.dispatchEvent(new app.window.KeyboardEvent("keydown", { key: "Enter", shiftKey, bubbles: true, cancelable: true }));
    assert.equal(press(true), true, "Shift+Enter types a new line");
    assert.equal(app.callsTo("addNote").length, 0);
    assert.equal(press(false), false);
    await app.settle();
    assert.equal(app.callsTo("addNote").length, 1);
    assert.equal(marginNote("steps", 2), "Cover with foil");
  });

  test("an empty note isn't saved", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");
    line("steps", 2).click();
    app.$("#line-note-text").value = "   ";
    app.submit(app.$(".margin-form"));
    await app.settle();
    assert.equal(app.callsTo("addNote").length, 0);
    assert.match(app.message(), /Write something first/);
    assert.ok(app.$(".margin-form"), "still writing");
  });

  test("writing on someone else's note puts yours on top", async () => {
    app = await loadApp({ seed: lineSeed(), userName: "Mom" });
    await app.go("#/recipe/r1");
    assert.equal(line("steps", 1).querySelector(".line-marker").getAttribute("aria-label"), "Write a note on step 2");
    line("steps", 1).click();
    assert.equal(app.$("#line-note-text").value, "", "kyle's note isn't yours to change");
    assert.equal(app.$(".margin-form").dataset.noteId, undefined);

    app.$("#line-note-text").value = "I use a lid";
    app.submit(app.$(".margin-form"));
    await app.settle();
    assert.equal(app.callsTo("addNote").length, 1);
    assert.equal(line("steps", 1).querySelectorAll(".margin-note").length, 1);
    assert.equal(marginNote("steps", 1), "I use a lid");
    assert.equal(app.window.__state.notes.filter((n) => n.section === "steps" && n.line_text.trim().toLowerCase() === "simmer.").length, 3, "the older notes are kept");
  });

  test("changing and erasing your own note", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");
    line("steps", 1).querySelector(".margin-note").click();

    assert.equal(app.$("#line-note-text").value, "Agreed, and stir often", "your note, ready to change");
    app.$("#line-note-text").value = "Agreed, and stir every 5 minutes";
    app.submit(app.$(".margin-form"));
    await app.settle();
    assert.equal(app.callsTo("editNote").length, 1);
    assert.equal(app.callsTo("addNote").length, 0);
    assert.equal(marginNote("steps", 1), "Agreed, and stir every 5 minutes");
    assert.equal(app.$(".margin-form"), null);

    line("steps", 1).click();
    app.$('.margin-form [data-action="erase"]').click();
    assert.match(app.$(".margin-controls").textContent, /Erase your note\?/);
    app.$('.margin-form [data-action="cancel-erase"]').click();
    assert.ok(app.$('.margin-form [data-action="erase"]'));

    app.$('.margin-form [data-action="erase"]').click();
    app.$('.margin-form [data-action="confirm-erase"]').click();
    await app.settle();
    assert.equal(app.callsTo("deleteNote").length, 1);
    assert.equal(app.$(".margin-form"), null);
    assert.equal(marginNote("steps", 1), "Simmer for 40 minutes, not 20", "with yours gone, the one before it shows");
    assert.match(sig("steps", 1), /— Alex, Nov 10/);
    assert.deepEqual(alsoNames("steps", 1), []);
  });

  test("the other writers on a line are listed after the signature, most recent first", async () => {
    const s = lineSeed();
    s.notes.push(
      { note_id: "l5", recipe_id: "r1", section: "steps", line_index: "1", line_text: "Simmer.", author_name: "Mom", note_text: "Low heat", timestamp: "2026-11-09T12:00:00.000Z" },
      // Alex wrote twice; only the latest counts.
      { note_id: "l6", recipe_id: "r1", section: "steps", line_index: "1", line_text: "Simmer.", author_name: "alex ", note_text: "Or 30 in a big pot", timestamp: "2026-11-10T18:00:00.000Z" }
    );
    app = await loadApp({ seed: s });
    await app.go("#/recipe/r1");

    assert.equal(marginNote("steps", 1), "Agreed, and stir often");
    assert.equal(line("steps", 1).querySelector(".margin-others").textContent.replace(/\s+/g, " ").trim(), "also alex, Mom");
    assert.equal(line("steps", 1).querySelector(".margin-name").getAttribute("aria-label"), "Show alex’s note");
    showAuthor("steps", 1, "alex");
    assert.equal(marginNote("steps", 1), "Or 30 in a big pot");
    assert.equal(line("steps", 0).querySelector(".margin-others"), null, "nobody else wrote on step 1");
  });

  test("picking whose note shows keeps the recipe photo instead of loading it again", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");
    const photo = app.$(".recipe-photo");
    assert.ok(photo);
    showAuthor("steps", 1, "Alex");
    assert.equal(app.$(".recipe-photo"), photo, "the same <img>, so the page doesn't jump while it reloads");

    await app.go("#/recipe/r2");
    await app.go("#/recipe/r1");
    assert.notEqual(app.$(".recipe-photo"), photo, "a fresh visit draws it anew");
  });

  test("a photo link that fails to load stays gone when the recipe is redrawn", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");
    app.$(".recipe-photo").dispatchEvent(new app.window.Event("error"));
    assert.equal(app.$(".recipe-photo"), null);
    showAuthor("steps", 1, "Alex");
    assert.equal(app.$(".recipe-photo"), null, "not tried again");
  });

  const person = (person_name, handwriting, pen) => ({ person_name, handwriting, pen, timestamp: "2026-12-01T12:00:00.000Z" });
  const hasPen = (node, handwriting, pen) => node.classList.contains(`hand-${handwriting}`) && node.classList.contains(`pen-${pen}`);
  const withPeople = (...people) => ({ ...lineSeed(), people });

  test("each note is written in its writer's handwriting and pen; the default for anyone who hasn't picked", async () => {
    app = await loadApp({ seed: withPeople(person("sam", "apple", "green"), person("Alex", "kalam", "red")) });
    await app.go("#/recipe/r1");

    assert.ok(hasPen(line("steps", 0), "apple", "green"), "Sam's note (names match ignoring capitalization)");
    assert.ok(hasPen(line("steps", 1), "caveat", "blue"), "Kyle hasn't picked");
    showAuthor("steps", 1, "Alex");
    assert.ok(hasPen(line("steps", 1), "kalam", "red"), "showing Alex's note switches to Alex's hand");
    assert.ok(hasPen(line("steps", 2), "caveat", "blue"), "a line without notes is ready for yours");
  });

  test("you write a note in your own handwriting, even on a line showing someone else's", async () => {
    app = await loadApp({ seed: withPeople(person("Sam", "apple", "green"), person("Kyle", "nanum", "sepia")) });
    await app.go("#/recipe/r1");
    line("steps", 0).click();
    assert.ok(hasPen(line("steps", 0), "nanum", "sepia"));
    app.$('.margin-form [data-action="close-line"]').click();
    assert.ok(hasPen(line("steps", 0), "apple", "green"));
  });

  test("changing your handwriting restyles your notes at once, and a note being written stays open", async () => {
    app = await loadApp({ seed: withPeople(person("Sam", "apple", "green")) });
    await app.go("#/recipe/r1");
    line("steps", 2).click();
    const textarea = app.$("#line-note-text");
    app.type(textarea, "Half the time");

    app.$("#nav-user").click();
    const input = app.$('#pen-panel input[name="handwriting"][value="patrick"]');
    input.checked = true;
    input.dispatchEvent(new app.window.Event("change", { bubbles: true }));

    assert.ok(hasPen(line("steps", 1), "patrick", "blue"), "your note");
    assert.ok(hasPen(line("steps", 2), "patrick", "blue"), "the note you're writing");
    assert.ok(hasPen(line("steps", 0), "apple", "green"), "Sam's note is left alone");
    assert.equal(app.$("#line-note-text"), textarea, "not redrawn");
    assert.equal(textarea.value, "Half the time");
    await app.settle();
  });

  test("notes alternate between the right and left margins, line by line", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");
    assert.ok(line("steps", 0).querySelector(".margin-note").classList.contains("margin-right"));
    assert.ok(line("steps", 1).querySelector(".margin-note").classList.contains("margin-left"));
    line("steps", 3).click();
    assert.ok(app.$(".margin-form").classList.contains("margin-left"), "writing happens where the note will go");
  });

  test("tapping a name shows that person's latest note, until you leave the recipe", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");

    showAuthor("steps", 1, "Alex");
    assert.equal(marginNote("steps", 1), "Simmer for 40 minutes, not 20");
    assert.match(sig("steps", 1), /— Alex, Nov 10/);
    assert.deepEqual(alsoNames("steps", 1), ["kyle"]);
    assert.equal(app.$(".margin-form"), null, "picking a name doesn't start writing");
    assert.equal(app.document.activeElement, line("steps", 1).querySelector(".margin-name"), "focus stays on the names");

    line("steps", 0).click();
    app.document.dispatchEvent(new app.window.KeyboardEvent("keydown", { key: "Escape" }));
    assert.equal(marginNote("steps", 1), "Simmer for 40 minutes, not 20", "writing elsewhere doesn't change it");

    await app.go("#/");
    await app.go("#/recipe/r1");
    assert.equal(marginNote("steps", 1), "Agreed, and stir often");
  });

  test("writing on a line where someone else's note shows changes your own note there, then shows it", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");
    showAuthor("steps", 1, "Alex");

    line("steps", 1).click();
    assert.equal(app.$("#line-note-text").value, "Agreed, and stir often", "your note, not a new one");
    app.$("#line-note-text").value = "Agreed, and use a lid";
    app.submit(app.$(".margin-form"));
    await app.settle();
    assert.equal(app.callsTo("editNote").length, 1);
    assert.equal(app.callsTo("addNote").length, 0);
    assert.equal(marginNote("steps", 1), "Agreed, and use a lid");
    assert.deepEqual(alsoNames("steps", 1), ["Alex"]);
  });

  test("after writing on a busy line, yours is the one showing", async () => {
    app = await loadApp({ seed: lineSeed(), userName: "Sam" });
    await app.go("#/recipe/r1");
    showAuthor("steps", 1, "Alex");
    line("steps", 1).click();
    app.$("#line-note-text").value = "Butter at the end";
    app.submit(app.$(".margin-form"));
    await app.settle();
    assert.equal(marginNote("steps", 1), "Butter at the end");
    assert.deepEqual(alsoNames("steps", 1), ["kyle", "Alex"]);
  });

  test("if you'd already written on the line on another device, yours is replaced, not doubled", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");
    app.backend.db.notes.push({
      note_id: "other-device", recipe_id: "r1", section: "ingredients", line_index: "1", line_text: "1 can tomatoes",
      author_name: "Kyle", note_text: "From my phone", timestamp: "2026-11-20T12:00:00.000Z"
    });
    line("ingredients", 1).click();
    app.$("#line-note-text").value = "From my laptop";
    app.submit(app.$(".margin-form"));
    await app.settle();
    assert.equal(marginNote("ingredients", 1), "From my laptop");
    assert.equal(app.window.__state.notes.filter((n) => n.note_id === "other-device").length, 1);
    assert.equal(app.window.__state.notes.filter((n) => n.section === "ingredients" && n.line_index === "1").length, 1);
  });

  test("changing your note to nothing asks you to erase it instead", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");
    line("steps", 1).click();
    app.$("#line-note-text").value = "";
    app.submit(app.$(".margin-form"));
    await app.settle();
    assert.equal(app.callsTo("editNote").length, 0);
    assert.match(app.message(), /Use Erase/);
  });

  test("leaving the recipe stops writing", async () => {
    app = await loadApp({ seed: lineSeed() });
    await app.go("#/recipe/r1");
    line("steps", 1).click();
    await app.go("#/");
    await app.go("#/recipe/r1");
    assert.equal(app.$(".margin-form"), null);
  });

  test("a recipe with no ingredients or steps has no hint", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/recipe/r4");
    assert.equal(app.$(".line-hint"), null);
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

describe("deleting a recipe", () => {
  const dialogOpen = () => app.$("#delete-dialog").hasAttribute("open");

  test("Delete recipe is on the edit page only, not when adding or reading", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/edit/r1");
    assert.ok(!app.$("#btn-delete-recipe").classList.contains("hidden"));
    await app.go("#/new");
    assert.ok(app.$("#btn-delete-recipe").classList.contains("hidden"));
    await app.go("#/recipe/r1");
    assert.equal(app.$$("#recipe-article button").filter((b) => /delete/i.test(b.textContent)).length, 0);
  });

  test("clicking it asks first, with Keep it focused, and Keep it sends nothing", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/edit/r1");
    assert.ok(!dialogOpen());

    app.$("#btn-delete-recipe").click();
    assert.ok(dialogOpen());
    assert.equal(app.$("#delete-dialog-title").textContent, "Delete “Lasagna”?");
    assert.equal(app.document.activeElement, app.$("#btn-cancel-delete"));
    assert.equal(app.callsTo("deleteRecipe").length, 0, "the first click doesn't delete anything");

    app.$("#btn-cancel-delete").click();
    await app.settle();
    assert.ok(!dialogOpen());
    assert.equal(app.callsTo("deleteRecipe").length, 0);
    assert.equal(app.visibleView(), "form-view");
    assert.ok(app.backend.db.recipes.some((r) => r.recipe_id === "r1"));
  });

  test("confirming deletes it once, goes to the list and says so", async () => {
    const s = seed();
    s.favorites = [{ recipe_id: "r1", person_name: "Kyle", timestamp: "2026-11-05T12:00:00.000Z" }];
    app = await loadApp({ seed: s });
    await app.go("#/edit/r1");
    app.$("#btn-delete-recipe").click();
    app.$("#btn-confirm-delete").click();
    app.$("#btn-confirm-delete").click();
    await app.settle();

    const calls = app.callsTo("deleteRecipe");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].recipe_id, "r1");
    assert.equal(calls[0].author_name, "Kyle");
    assert.ok(!dialogOpen());
    assert.equal(app.window.location.hash, "#/");
    assert.equal(app.visibleView(), "list-view");
    assert.match(app.message(), /Deleted “Lasagna”\./);
    assert.ok(!app.$("#recipe-list").textContent.includes("Lasagna"));
    assert.equal(app.state.favorites.length, 0);

    await app.go("#/recipe/r1");
    assert.match(app.message(), /wasn’t found/);
  });

  test("if deleting fails, the dialog closes, the reason shows and the recipe stays", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/edit/r1");
    // Someone else deleted it in the meantime.
    app.backend.db.recipes = app.backend.db.recipes.filter((r) => r.recipe_id !== "r1");
    app.$("#btn-delete-recipe").click();
    app.$("#btn-confirm-delete").click();
    await app.settle();

    assert.ok(!dialogOpen());
    assert.equal(app.visibleView(), "form-view");
    assert.match(app.message(), /already been deleted/);
    assert.ok(app.state.recipes.some((r) => r.recipe_id === "r1"));
  });

  test("going back closes the dialog", async () => {
    app = await loadApp({ seed: seed() });
    await app.go("#/edit/r1");
    app.$("#btn-delete-recipe").click();
    await app.go("#/recipe/r1");
    assert.ok(!dialogOpen());
    assert.equal(app.callsTo("deleteRecipe").length, 0);
  });

  test("a title can't inject HTML into the dialog", async () => {
    const s = seed();
    s.recipes[0].title = "<img src=x onerror=alert(1)>";
    app = await loadApp({ seed: s });
    await app.go("#/edit/r1");
    app.$("#btn-delete-recipe").click();
    assert.equal(app.$("#delete-dialog img"), null);
    assert.equal(app.$("#delete-dialog-title").textContent, "Delete “<img src=x onerror=alert(1)>”?");
  });
});
