// Test harness: loads index.html + app.js into jsdom with an in-memory fake of the
// Apps Script backend, so tests can drive the real UI without touching Google Sheets.
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.join(__dirname, "..");
const HTML = fs
  .readFileSync(path.join(ROOT, "index.html"), "utf8")
  .replace(/<script src="app.js"><\/script>/, "");
// `state` is a top-level const, which isn't reachable from outside the page, so expose it.
const RAW_APP_JS = fs.readFileSync(path.join(ROOT, "app.js"), "utf8") + "\nwindow.__state = state;";
// Until the real web app URLs are pasted into app.js, stand in fake ones so the app runs.
const APP_JS = RAW_APP_JS
  .replace("PASTE_YOUR_PROD_WEB_APP_URL_HERE", "https://script.google.com/macros/s/FAKE_PROD/exec")
  .replace("PASTE_YOUR_TEST_WEB_APP_URL_HERE", "https://script.google.com/macros/s/FAKE_TEST/exec");

const ACCESS_KEY = "test-key";

function sameName(a, b) {
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

// Minimal stand-in for the Apps Script API. Mirrors the request/response shapes app.js expects.
// `imports` maps a URL to what importRecipe returns ({ recipe, complete } or { error }).
const HANDWRITINGS = ["caveat", "kalam", "patrick", "apple", "nanum"];
const PENS = ["blue", "black", "sepia", "red", "green", "purple"];
const comparableLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim().toLowerCase();
// Like normalizeTag in Code.gs.
const normalizeTag = (text) => String(text ?? "").trim().toLowerCase().replace(/^#+/, "").replace(/[\s_]+/g, "-")
  .replace(/-+/g, "-").slice(0, 40).replace(/^-+|-+$/g, "");

function createFakeBackend(seed = {}, imports = {}) {
  const db = { recipes: [], notes: [], favorites: [], wantToTry: [], tags: [], people: [], deletedRecipes: [], ...structuredClone(seed) };
  let nextId = 1;
  const id = (prefix) => `${prefix}-new${nextId++}`;

  const handlers = {
    // Like Code.gs: everyone's recipes, notes, tags and handwriting, but only your own favorites.
    fetchData: (b) => structuredClone({
      recipes: db.recipes,
      notes: db.notes,
      favorites: db.favorites.filter((f) => sameName(f.person_name, b.author_name ?? "")),
      want_to_try: db.wantToTry.filter((w) => sameName(w.person_name, b.author_name ?? "")),
      tags: db.tags,
      people: db.people
    }),

    addRecipe: (b) => {
      const recipe = { ...b.recipe, recipe_id: id("r"), added_by: b.author_name, timestamp: new Date().toISOString() };
      db.recipes.push(recipe);
      return { recipe: structuredClone(recipe) };
    },

    updateRecipe: (b) => {
      const existing = db.recipes.find((r) => r.recipe_id === b.recipe_id);
      Object.assign(existing, b.recipe);
      return { recipe: structuredClone(existing) };
    },

    // Like Code.gs: the recipe moves to deletedRecipes; its notes and favorites stay.
    deleteRecipe: (b) => {
      if (!String(b.author_name ?? "").trim()) return { ok: false, error: "Missing your name. Try signing out and back in." };
      const recipe = db.recipes.find((r) => r.recipe_id === b.recipe_id);
      if (!recipe) return { ok: false, error: "Recipe not found. It may have already been deleted." };
      db.recipes = db.recipes.filter((r) => r !== recipe);
      db.deletedRecipes.push({ ...recipe, deleted_by: b.author_name.trim(), deleted_at: new Date().toISOString() });
      return { recipe_id: b.recipe_id };
    },

    importRecipe: (b) => {
      const result = imports[b.url];
      if (!result) return { ok: false, error: "Couldn't reach that website." };
      return structuredClone(result);
    },

    // Like Code.gs: a second note from the same person on the same line replaces their latest one.
    addNote: (b) => {
      const note = {
        note_id: id("n"), recipe_id: b.recipe_id, author_name: b.author_name, note_text: b.note_text, timestamp: new Date().toISOString(),
        section: b.section || "", line_index: b.section ? String(b.line_index) : "", line_text: b.section ? b.line_text : ""
      };
      const existing = db.notes
        .filter((n) => note.section && n.recipe_id === note.recipe_id && n.section === note.section &&
          comparableLine(n.line_text) === comparableLine(note.line_text) && sameName(n.author_name, note.author_name))
        .sort((x, y) => String(x.timestamp).localeCompare(String(y.timestamp)))
        .pop();
      if (existing) {
        Object.assign(existing, note, { note_id: existing.note_id });
        return { note: structuredClone(existing) };
      }
      db.notes.push(note);
      return { note: structuredClone(note) };
    },

    editNote: (b) => {
      const note = db.notes.find((n) => n.note_id === b.note_id);
      if (!sameName(note.author_name, b.author_name)) return { ok: false, error: "You can only change your own notes." };
      note.note_text = b.note_text;
      if (note.section) note.timestamp = new Date().toISOString();
      return { note: structuredClone(note) };
    },

    setFavorite: (b) => {
      if (!String(b.author_name ?? "").trim()) return { ok: false, error: "Missing your name. Try signing out and back in." };
      const mine = (f) => f.recipe_id === b.recipe_id && sameName(f.person_name, b.author_name);
      if (b.favorite === true && !db.favorites.some(mine)) {
        if (!db.recipes.some((r) => r.recipe_id === b.recipe_id)) return { ok: false, error: "Recipe not found. It may have been deleted." };
        db.favorites.push({ recipe_id: b.recipe_id, person_name: b.author_name.trim(), timestamp: new Date().toISOString() });
      }
      if (b.favorite !== true) db.favorites = db.favorites.filter((f) => !mine(f));
      return { recipe_id: b.recipe_id, favorite: b.favorite === true };
    },

    setWantToTry: (b) => {
      if (!String(b.author_name ?? "").trim()) return { ok: false, error: "Missing your name. Try signing out and back in." };
      const mine = (w) => w.recipe_id === b.recipe_id && sameName(w.person_name, b.author_name);
      if (b.want === true && !db.wantToTry.some(mine)) {
        if (!db.recipes.some((r) => r.recipe_id === b.recipe_id)) return { ok: false, error: "Recipe not found. It may have been deleted." };
        db.wantToTry.push({ recipe_id: b.recipe_id, person_name: b.author_name.trim(), timestamp: new Date().toISOString() });
      }
      if (b.want !== true) db.wantToTry = db.wantToTry.filter((w) => !mine(w));
      return { recipe_id: b.recipe_id, want: b.want === true };
    },

    setTag: (b) => {
      if (!String(b.author_name ?? "").trim()) return { ok: false, error: "Missing your name. Try signing out and back in." };
      const tag = normalizeTag(b.tag);
      if (!tag) return { ok: false, error: "A tag needs a name." };
      // Like Code.gs: shared, so anyone's tag counts and anyone can take it off.
      const same = (t) => t.recipe_id === b.recipe_id && normalizeTag(t.tag) === tag;
      if (b.tagged === true && !db.tags.some(same)) {
        if (!db.recipes.some((r) => r.recipe_id === b.recipe_id)) return { ok: false, error: "Recipe not found. It may have been deleted." };
        db.tags.push({ recipe_id: b.recipe_id, tag, added_by: b.author_name.trim(), timestamp: new Date().toISOString() });
      }
      if (b.tagged !== true) db.tags = db.tags.filter((t) => !same(t));
      return { recipe_id: b.recipe_id, tag, tagged: b.tagged === true };
    },

    // Like Code.gs: updates the person's row (any capitalization), or adds one.
    setPen: (b) => {
      const person_name = String(b.author_name ?? "").trim();
      if (!person_name) return { ok: false, error: "Missing your name. Try signing out and back in." };
      if (!HANDWRITINGS.includes(b.handwriting) || !PENS.includes(b.pen)) return { ok: false, error: "That handwriting or pen isn't one of the choices." };
      const person = { person_name, handwriting: b.handwriting, pen: b.pen, timestamp: new Date().toISOString() };
      const existing = db.people.find((p) => sameName(p.person_name, person_name));
      if (existing) Object.assign(existing, person, { person_name: existing.person_name });
      else db.people.push(person);
      return { person: structuredClone(existing || person) };
    },

    deleteNote: (b) => {
      db.notes = db.notes.filter((n) => n.note_id !== b.note_id);
      return {};
    }
  };

  return { db, handlers };
}

// Stand-in for the Screen Wake Lock API (navigator.wakeLock). `requests` counts asks and `held` is
// the locks not yet let go of. Set `fail` to an Error to turn asks down. `setPageVisible(false)`
// lets go of every lock, as browsers do when the page is hidden.
function installFakeWakeLock(window) {
  const fake = { requests: 0, held: [], fail: null, visible: true };
  const letGo = (lock) => {
    if (lock.released) return;
    lock.released = true;
    fake.held = fake.held.filter((l) => l !== lock);
    lock.dispatchEvent(new window.Event("release"));
  };
  fake.request = (type) => {
    fake.requests++;
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        if (fake.fail) return reject(fake.fail);
        const lock = Object.assign(new window.EventTarget(), { type, released: false });
        lock.release = async () => letGo(lock);
        fake.held.push(lock);
        resolve(lock);
      }, 2);
    });
  };
  fake.setPageVisible = (visible) => {
    fake.visible = visible;
    if (!visible) [...fake.held].forEach(letGo);
    window.document.dispatchEvent(new window.Event("visibilitychange"));
  };
  Object.defineProperty(window.navigator, "wakeLock", { value: fake, configurable: true });
  Object.defineProperty(window.document, "visibilityState", { get: () => (fake.visible ? "visible" : "hidden"), configurable: true });
  return fake;
}

// jsdom has <dialog> but not showModal() or close(), so stand in simple versions: they set the
// `open` attribute (which jsdom does reflect) and close() fires "close", like browsers.
function installFakeDialog(window) {
  const proto = window.HTMLDialogElement.prototype;
  if (!proto.showModal) {
    proto.showModal = function () {
      this.setAttribute("open", "");
    };
  }
  if (!proto.close) {
    proto.close = function () {
      if (!this.hasAttribute("open")) return;
      this.removeAttribute("open");
      this.dispatchEvent(new window.Event("close"));
    };
  }
}

/**
 * Boots the app in jsdom.
 * @param {object} opts
 * @param {object} [opts.seed] initial backend data ({ recipes, notes, favorites, wantToTry, tags, people })
 * @param {object} [opts.imports] canned importRecipe results by URL
 * @param {boolean} [opts.loggedIn=true] pre-store a user name + access key so the app skips the login screen
 * @param {string} [opts.userName="Kyle"]
 * @param {number} [opts.latency=5] fake network delay in ms (needed for double-click tests)
 * @param {string} [opts.url] page address; defaults to a non-local host so the app uses PROD_API_URL
 * @param {boolean} [opts.rawConfig=false] run app.js exactly as written, without stand-in API URLs
 * @param {boolean} [opts.wakeLock=true] give the browser a (fake) Screen Wake Lock API
 */
async function loadApp({ seed, imports, loggedIn = true, userName = "Kyle", latency = 5, url = "https://recipes.test/", rawConfig = false, wakeLock = true } = {}) {
  const backend = createFakeBackend(seed, imports);
  const calls = [];
  let pending = 0;

  const dom = new JSDOM(HTML, { runScripts: "outside-only", url });
  const window = dom.window;
  window.scrollTo = () => {};
  installFakeDialog(window);
  const fakeWakeLock = wakeLock ? installFakeWakeLock(window) : null;

  window.fetch = (apiUrl, opts) => {
    const body = JSON.parse(opts.body);
    calls.push({ ...body, apiUrl });
    pending++;
    return new Promise((resolve) => {
      setTimeout(() => {
        pending--;
        let result;
        if (body.key !== ACCESS_KEY) {
          result = { ok: false, error: "Invalid access key." };
        } else if (!backend.handlers[body.action]) {
          result = { ok: false, error: `Unknown action: ${body.action}` };
        } else {
          result = { ok: true, ...backend.handlers[body.action](body) };
        }
        resolve({ json: async () => result });
      }, latency);
    });
  };

  if (loggedIn) {
    window.localStorage.setItem("rb_access_key", ACCESS_KEY);
    window.localStorage.setItem("rb_user_name", userName);
  }

  window.eval(rawConfig ? RAW_APP_JS : APP_JS);

  const app = {
    window,
    document: window.document,
    state: window.__state,
    backend,
    calls,
    wakeLock: fakeWakeLock,
    callsTo: (action) => calls.filter((c) => c.action === action),

    // Waits until every in-flight request has finished and hash navigation has been handled.
    async settle() {
      for (let i = 0; i < 2000; i++) {
        await new Promise((r) => setTimeout(r, 1));
        if (pending === 0) {
          await new Promise((r) => setTimeout(r, 5));
          if (pending === 0) return;
        }
      }
      throw new Error("Requests never settled");
    },

    $: (sel) => window.document.querySelector(sel),
    $$: (sel) => [...window.document.querySelectorAll(sel)],

    submit(formEl) {
      formEl.dispatchEvent(new window.Event("submit", { cancelable: true, bubbles: true }));
    },

    type(inputEl, value) {
      inputEl.value = value;
      inputEl.dispatchEvent(new window.Event("input", { bubbles: true }));
    },

    // Navigates like following a link, then waits for the page to update.
    async go(hash) {
      window.location.hash = hash;
      await app.settle();
    },

    visibleView() {
      return ["login-view", "list-view", "favorites-view", "want-to-try-view", "tags-view", "recipe-view", "form-view"].find((v) => !app.$(`#${v}`).classList.contains("hidden"));
    },

    message: () => (app.$("#global-msg").classList.contains("hidden") ? "" : app.$("#global-msg").textContent),

    note(text) {
      return app.$$("#notes-list .note").find((n) => n.querySelector(".note-text")?.textContent.includes(text));
    },

    close: () => window.close()
  };

  await app.settle();
  return app;
}

module.exports = { loadApp, ACCESS_KEY, RAW_APP_JS };
