// ============================================================
// CONFIGURATION: Google Apps Script Web App URLs
// ============================================================
// The real backend, used by the hosted site.
const PROD_API_URL = "https://script.google.com/macros/s/AKfycbxHn1vRGPjmKRBBi54z-enUXyashQvIHASFTgGqUeyUP5vFtxv7MThpElk5K83MMpX-/exec";
// A copy of the backend for local previews, so testing never touches the real sheet (see README).
const TEST_API_URL = "https://script.google.com/macros/s/AKfycbxN9ddmEBx6_K5AABMs22dPtcvwLO-Pfg4UCl3DSYL_0VwKNoOIOfeSLwbyF7JJdUC8-Q/exec";

// Local previews (localhost, or opening index.html directly) always use the test backend.
const IS_LOCAL = ["localhost", "127.0.0.1", "[::1]", ""].includes(location.hostname);
const API_URL = IS_LOCAL ? TEST_API_URL : PROD_API_URL;

// LocalStorage Keys
const STORAGE_KEY = "rb_access_key";
const STORAGE_NAME = "rb_user_name";

// Each person picks their own handwriting and pen color, from their name in the header, and their
// line notes are written in it. The fonts and inks themselves are in style.css (.hand-… and .pen-…
// classes); Code.gs has the same lists. The first of each is the default (decision 0011).
const HANDWRITINGS = [
  { id: "caveat", label: "Quick" },
  { id: "kalam", label: "Neat" },
  { id: "patrick", label: "Rounded" },
  { id: "apple", label: "Cursive" },
  { id: "nanum", label: "Felt pen" }
];
const PENS = [
  { id: "blue", label: "Blue-black" },
  { id: "black", label: "Black" },
  { id: "sepia", label: "Sepia" },
  { id: "red", label: "Red" },
  { id: "green", label: "Green" },
  { id: "purple", label: "Purple" }
];
const PEN_CLASSES = [...HANDWRITINGS.map((h) => `hand-${h.id}`), ...PENS.map((p) => `pen-${p.id}`)];

// Tags the picker offers before anyone has made up their own (decision 0013).
const SUGGESTED_TAGS = ["low-effort", "fancy", "weeknight", "make-ahead", "vegan"];
const MAX_TAG_LENGTH = 40;

// App State
const state = {
  key: localStorage.getItem(STORAGE_KEY) || "",
  userName: localStorage.getItem(STORAGE_NAME) || "",
  // Everyone's handwriting and pen, by lowercased name: { "mom": { handwriting, pen } }.
  people: {},
  recipes: [],
  notes: [],
  // IDs of the recipes you starred, and of the ones you want to try. The backend only sends your
  // own (decisions 0010 and 0014).
  favorites: [],
  wantToTry: [],
  // Every recipe's tags, shared by everyone: [{ recipe_id, tag }] (decision 0013).
  tags: [],
  // Whether the recipe page shows the tag picker instead of just its tags.
  editingTags: false,
  // What's typed in each list page's search box.
  search: { list: "", favorites: "", wantToTry: "" },
  editingNoteId: null,
  confirmDeleteNoteId: null,
  // The ingredient or step someone is writing a note on: { section, index }, or null.
  openLine: null,
  // Whose note shows on a line, if someone other than the latest writer was picked:
  // { "steps:1": "mom" } (lowercased names).
  lineAuthors: {},
  // Cooking mode: the screen stays on while the recipe is open. Off again on leaving it.
  cooking: false,
  // A message to show after the next navigation: { text, isError }.
  flash: null
};

// Photo links that failed to load (some sites block their photos from being shown elsewhere, and
// some links aren't photos at all). They're left out from then on, so redrawing a recipe doesn't
// try them again and shift the page while they fail.
const brokenPhotos = new Set();

// DOM Elements
const el = {
  loading: document.getElementById("status-loading"),
  topNav: document.getElementById("top-nav"),
  navUser: document.getElementById("nav-user"),
  penPanel: document.getElementById("pen-panel"),
  penPreview: document.getElementById("pen-preview"),
  penFonts: document.getElementById("pen-fonts"),
  penColors: document.getElementById("pen-colors"),
  menuButton: document.getElementById("btn-menu"),
  menu: document.getElementById("site-menu"),
  globalMsg: document.getElementById("global-msg"),

  loginView: document.getElementById("login-view"),
  loginForm: document.getElementById("login-form"),
  loginName: document.getElementById("login-name"),
  loginKey: document.getElementById("login-key"),

  listView: document.getElementById("list-view"),
  search: document.getElementById("search"),
  tagFilter: document.getElementById("tag-filter"),
  listSummary: document.getElementById("list-summary"),
  recipeList: document.getElementById("recipe-list"),

  favoritesView: document.getElementById("favorites-view"),
  favoritesFilters: document.getElementById("favorites-filters"),
  favoritesSearch: document.getElementById("favorites-search"),
  favoritesTagFilter: document.getElementById("favorites-tag-filter"),
  favoritesSummary: document.getElementById("favorites-summary"),
  favoritesList: document.getElementById("favorites-list"),

  wantToTryView: document.getElementById("want-to-try-view"),
  wantToTryFilters: document.getElementById("want-to-try-filters"),
  wantToTrySearch: document.getElementById("want-to-try-search"),
  wantToTryTagFilter: document.getElementById("want-to-try-tag-filter"),
  wantToTrySummary: document.getElementById("want-to-try-summary"),
  wantToTryList: document.getElementById("want-to-try-list"),

  recipeView: document.getElementById("recipe-view"),
  recipeArticle: document.getElementById("recipe-article"),
  notesList: document.getElementById("notes-list"),
  noteForm: document.getElementById("note-form"),
  noteText: document.getElementById("note-text"),

  formView: document.getElementById("form-view"),
  formHeading: document.getElementById("form-heading"),
  importForm: document.getElementById("import-form"),
  importUrl: document.getElementById("import-url"),
  btnImport: document.getElementById("btn-import"),
  recipeForm: document.getElementById("recipe-form"),
  btnSaveRecipe: document.getElementById("btn-save-recipe"),
  formCancel: document.getElementById("form-cancel"),
  btnDeleteRecipe: document.getElementById("btn-delete-recipe"),
  deleteDialog: document.getElementById("delete-dialog"),
  deleteDialogTitle: document.getElementById("delete-dialog-title"),
  btnConfirmDelete: document.getElementById("btn-confirm-delete"),
  btnCancelDelete: document.getElementById("btn-cancel-delete"),
  categoryOptions: document.getElementById("category-options"),
  fields: {
    title: document.getElementById("f-title"),
    category: document.getElementById("f-category"),
    servings: document.getElementById("f-servings"),
    time: document.getElementById("f-time"),
    ingredients: document.getElementById("f-ingredients"),
    steps: document.getElementById("f-steps"),
    description: document.getElementById("f-description"),
    source_url: document.getElementById("f-source"),
    image_url: document.getElementById("f-image")
  }
};

const VIEWS = { login: el.loginView, list: el.listView, favorites: el.favoritesView, wantToTry: el.wantToTryView, recipe: el.recipeView, form: el.formView };

// --- Helpers ---
let loadingCount = 0;
function setLoading(isLoading) {
  loadingCount = Math.max(0, loadingCount + (isLoading ? 1 : -1));
  el.loading.classList.toggle("hidden", loadingCount === 0);
  document.body.classList.toggle("is-loading", loadingCount > 0);
}

// `link` is optional: { href, label } appended after the text.
function showMessage(text, isError = false, link = null) {
  if (!text) {
    el.globalMsg.classList.add("hidden");
    return;
  }
  el.globalMsg.textContent = text;
  if (link) {
    const a = document.createElement("a");
    a.href = link.href;
    a.textContent = link.label;
    el.globalMsg.append(" ", a);
  }
  el.globalMsg.classList.toggle("error", isError);
  el.globalMsg.classList.remove("hidden");
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatDate(isoStr) {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return isoStr;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

// "Dec 3", or "Dec 3, 2025" if it's not from this year: for signing notes.
function formatShortDate(isoStr) {
  const d = new Date(isoStr);
  if (!isoStr || isNaN(d.getTime())) return formatDate(isoStr);
  const options = { month: "short", day: "numeric" };
  if (d.getFullYear() !== new Date().getFullYear()) options.year = "numeric";
  return d.toLocaleDateString(undefined, options);
}

function sameName(a, b) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}

function hasText(value) {
  return String(value ?? "").trim() !== "";
}

function isWebUrl(value) {
  return /^https?:\/\/\S+$/i.test(String(value ?? ""));
}

function recipeHref(id) {
  return `#/recipe/${encodeURIComponent(id)}`;
}

// For spotting a recipe that's already in the book: ignores http/https, "www.", tracking
// parameters, #fragments and a trailing slash.
function comparableUrl(url) {
  try {
    const u = new URL(String(url).trim());
    [...u.searchParams.keys()].filter((k) => /^utm_|^fbclid$|^gclid$/i.test(k)).forEach((k) => u.searchParams.delete(k));
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    return `${host}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  } catch (err) {
    return String(url).trim().toLowerCase();
  }
}

function hostName(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch (err) {
    return url;
  }
}

// Prevents double-submits: ignores repeat clicks for the same action while its request is in flight.
const pendingActions = new Set();
async function runOnce(actionKey, button, fn) {
  if (pendingActions.has(actionKey)) return;
  pendingActions.add(actionKey);
  if (button) button.disabled = true;
  try {
    await fn();
  } finally {
    pendingActions.delete(actionKey);
    if (button) button.disabled = false;
  }
}

// Ingredients and steps are stored one per line. A line ending in ":" starts a new section
// ("For the sauce:"); see docs/decisions/0004. Leading bullets ("- ") and step numbers ("1. ")
// are dropped, since the page adds its own.
function lineGroups(text, ordered) {
  const groups = [{ heading: "", items: [] }];
  String(text ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .forEach((line) => {
      if (line.endsWith(":") && line.length <= 80) {
        groups.push({ heading: line.slice(0, -1).trim(), items: [] });
      } else {
        groups[groups.length - 1].items.push(
          ordered ? line.replace(/^(step\s*)?\d+\s*[.):]\s+/i, "") : line.replace(/^[-*•]\s+/, "")
        );
      }
    });
  return groups.filter((g) => g.heading || g.items.length > 0);
}

// All the lines of a list in order, without headings. Line notes point into this list.
function lineItems(text, ordered) {
  return lineGroups(text, ordered).flatMap((g) => g.items);
}

// `renderItem(index, text)` returns { attrs, html } for each <li>; by default just the text.
function renderLines(text, ordered, renderItem = (index, line) => ({ attrs: "", html: escapeHtml(line) })) {
  const tag = ordered ? "ol" : "ul";
  let count = 0;
  return lineGroups(text, ordered)
    .map((group) => {
      const start = ordered && count > 0 ? ` start="${count + 1}"` : "";
      const items = group.items.map((line, i) => {
        const { attrs, html } = renderItem(count + i, line);
        return `<li${attrs}>${html}</li>`;
      });
      count += items.length;
      const heading = group.heading ? `<h3>${escapeHtml(group.heading)}</h3>` : "";
      const list = items.length ? `<${tag}${start}>${items.join("")}</${tag}>` : "";
      return heading + list;
    })
    .join("");
}

// --- API Communication ---
async function apiRequest(action, data = {}) {
  if (!API_URL || API_URL.includes("PASTE_YOUR")) {
    throw new Error(
      IS_LOCAL
        ? "Local preview needs a test backend: set TEST_API_URL in app.js (see README)."
        : "PROD_API_URL is not configured yet in app.js."
    );
  }

  setLoading(true);

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      redirect: "follow",
      headers: {
        "Content-Type": "text/plain;charset=utf-8"
      },
      body: JSON.stringify({
        action,
        key: state.key,
        ...data
      })
    });

    const result = await response.json();
    if (!result.ok) {
      throw new Error(result.error || "Unknown server error.");
    }
    return result;
  } finally {
    setLoading(false);
  }
}

async function loadAllData() {
  const data = await apiRequest("fetchData", { author_name: state.userName });
  state.recipes = data.recipes || [];
  state.notes = data.notes || [];
  state.favorites = (data.favorites || []).map((f) => String(f.recipe_id));
  state.wantToTry = (data.want_to_try || []).map((w) => String(w.recipe_id));
  // Tidied the way the backend stores them, in case some were typed into the Sheet by hand.
  const tagKeys = new Set();
  state.tags = [];
  (data.tags || []).forEach((t) => {
    const tag = { recipe_id: String(t.recipe_id), tag: normalizeTag(t.tag) };
    const key = `${tag.recipe_id}\n${tag.tag}`;
    if (!tag.tag || tagKeys.has(key)) return;
    tagKeys.add(key);
    state.tags.push(tag);
  });
  // If a name is in the People tab twice, the first row counts (Code.gs updates that one).
  state.people = {};
  (data.people || []).forEach((p) => {
    const key = authorKey(p.person_name);
    if (!state.people[key]) state.people[key] = { handwriting: p.handwriting, pen: p.pen };
  });
  savedPen = penFor(state.userName);
}

// --- Routing ---
// The page address says what to show (#/, #/favorites, #/want-to-try, #/recipe/<id>, #/new, #/edit/<id>),
// so the phone's back button works and a recipe link can be shared. On the list pages, ?tags=<tag>,<tag>
// shows just the recipes with all of those tags (#/favorites?tags=fancy,weeknight).
function currentRoute() {
  const [path, query = ""] = location.hash.replace(/^#\/?/, "").split("?");
  const [page, rawId] = path.split("/");
  // #/tags/<tag>,<tag> was the old Tags page; it opens the recipe list with those tags picked.
  const rawTags = page === "tags" ? rawId : query.match(/(?:^|&)tags=([^&]*)/)?.[1];
  const tags = [...new Set((rawTags || "").split(",").map((t) => normalizeTag(decodeURIComponent(t))).filter(Boolean))];
  const id = rawId ? decodeURIComponent(rawId) : null;
  if (page === "recipe" && id) return { view: "recipe", id, tags: [] };
  if (page === "edit" && id) return { view: "form", id, tags: [] };
  if (page === "new") return { view: "form", id: null, tags: [] };
  if (page === "favorites") return { view: "favorites", id: null, tags };
  if (page === "want-to-try") return { view: "wantToTry", id: null, tags };
  return { view: "list", id: null, tags };
}

function showView(viewName) {
  Object.entries(VIEWS).forEach(([name, section]) => section.classList.toggle("hidden", name !== viewName));
  el.topNav.classList.toggle("hidden", viewName === "login");
  el.navUser.textContent = state.userName;
  applyPen();
}

function findRecipe(id) {
  return state.recipes.find((r) => String(r.recipe_id) === String(id));
}

// Runs when arriving at a page: resets per-page state, then draws it.
function enterRoute() {
  const route = currentRoute();
  state.editingNoteId = null;
  state.confirmDeleteNoteId = null;
  state.openLine = null;
  state.lineAuthors = {};
  state.editingTags = false;
  setCooking(false);
  closeMenu();
  closePenPanel();
  if (el.deleteDialog.open) el.deleteDialog.close();
  if (/^#\/tags(\/|$)/.test(location.hash)) history.replaceState(null, "", listHref("list", route.tags));

  if (state.flash) {
    showMessage(state.flash.text, state.flash.isError);
    state.flash = null;
  } else {
    showMessage("");
  }

  if (route.view === "form" && !prepareForm(route.id)) return;
  window.scrollTo(0, 0);
  render();
}

function render() {
  const route = currentRoute();
  if (route.view === "recipe") {
    const recipe = findRecipe(route.id);
    if (!recipe) {
      showView("list");
      renderListPage("list");
      showMessage("That recipe wasn’t found. It may have been deleted.", true);
      return;
    }
    showView("recipe");
    renderRecipe(recipe);
    return;
  }
  if (route.view === "form") {
    showView("form");
    return;
  }
  showView(route.view);
  renderListPage(route.view);
}

// Categories are matched ignoring capitalization ("dessert" = "Dessert"); each is shown with
// its most common spelling. Returns Map(lowercase key -> label), in no particular order.
function categoryLabels() {
  const counts = new Map();
  state.recipes.forEach((r) => {
    const name = String(r.category ?? "").trim();
    if (!name) return;
    const key = name.toLowerCase();
    if (!counts.has(key)) counts.set(key, new Map());
    counts.get(key).set(name, (counts.get(key).get(name) || 0) + 1);
  });
  const labels = new Map();
  counts.forEach((spellings, key) => {
    labels.set(key, [...spellings.entries()].reduce((best, cur) => (cur[1] > best[1] ? cur : best))[0]);
  });
  return labels;
}

// --- Recipe lists ---
// Three pages list recipes: every recipe (#/), your favorites and your want-to-try list. Each has a
// search box (titles, categories, ingredients and tags) and a row of the tags on its recipes, with
// how many have each. Tapping tags shows just the recipes with all of them, and the search narrows
// that down further. The picked tags are in the address, so Back undoes a tap and a tag on a recipe
// page can link to the list; what's typed in a search box stays while you look at a recipe.
// `empty` is shown when the page has no recipes at all; the favorites and want-to-try pages then hide
// their search box and tags (`filters`).
const LIST_PAGES = {
  list: {
    href: "#/",
    search: el.search,
    tagFilter: el.tagFilter,
    summary: el.listSummary,
    items: el.recipeList,
    empty: `No recipes yet. <a href="#/new">Add the first one.</a>`
  },
  favorites: {
    href: "#/favorites",
    filters: el.favoritesFilters,
    search: el.favoritesSearch,
    tagFilter: el.favoritesTagFilter,
    summary: el.favoritesSummary,
    items: el.favoritesList,
    empty: "Nothing here yet. Tap the star beside a recipe’s title to add it."
  },
  wantToTry: {
    href: "#/want-to-try",
    filters: el.wantToTryFilters,
    search: el.wantToTrySearch,
    tagFilter: el.wantToTryTagFilter,
    summary: el.wantToTrySummary,
    items: el.wantToTryList,
    empty: "Nothing here yet. Tap the bookmark beside a recipe’s title to save it for later."
  }
};

function listHref(view, tags) {
  const { href } = LIST_PAGES[view];
  return tags.length ? `${href}?tags=${tags.map(encodeURIComponent).join(",")}` : href;
}

function matchesSearch(recipe, query) {
  const text = [recipe.title, recipe.category, recipe.ingredients, ...tagsFor(recipe.recipe_id)].join("\n");
  return !query || text.toLowerCase().includes(query.toLowerCase());
}

// The tags on a page's recipes as on/off chips, A–Z, each with how many of the page's recipes have
// it. A picked tag stays even if none of them have it (from an old link, say), so it can be unpicked.
function tagFilterHtml(recipes, picked) {
  const counts = tagCounts(recipes);
  return [...new Set([...counts.keys(), ...picked])]
    .sort((a, b) => a.localeCompare(b))
    .map((t) => `<button type="button" class="tag" data-tag="${escapeHtml(t)}" aria-pressed="${picked.includes(t)}">${escapeHtml(t)} <span class="tag-count">${counts.get(t) || 0}</span></button>`)
    .join(" ");
}

function listSummaryText(shown, total, picked, query) {
  if (!picked.length && !query) return total === 1 ? "1 recipe" : `${total} recipes`;
  const which = new Intl.ListFormat("en", { type: "conjunction" }).format(picked.map((t) => `“${t}”`));
  if (!query) return `${shown} of ${total} recipes are tagged ${which}.`;
  return `${shown} of ${total} recipes ${picked.length ? `tagged ${which} ` : ""}match “${query}”.`;
}

// Draws a list page, grouped by category. The favorites and want-to-try pages show the other list's
// marks but not their own (every recipe there has it).
function renderListPage(view) {
  const page = LIST_PAGES[view];
  const recipes = view === "list" ? state.recipes : state.recipes.filter((r) => isOnPersonalList(view, r.recipe_id));
  const picked = currentRoute().tags;
  const query = state.search[view].trim();
  const matches = recipes.filter((r) => picked.every((t) => hasTag(r.recipe_id, t)) && matchesSearch(r, query));

  page.filters?.classList.toggle("hidden", !recipes.length);
  page.tagFilter.innerHTML = tagFilterHtml(recipes, picked);
  if (recipes.length) page.summary.textContent = listSummaryText(matches.length, recipes.length, picked, query);
  else page.summary.innerHTML = page.empty;
  page.items.innerHTML = recipesByCategoryHtml(matches, { marks: PERSONAL_LIST_NAMES.filter((l) => l !== view) });
}

Object.entries(LIST_PAGES).forEach(([view, page]) => {
  page.search.addEventListener("input", () => {
    state.search[view] = page.search.value;
    renderListPage(view);
  });

  // Tapping a tag picks it or unpicks it. The address changes too, so Back undoes it, but the page
  // doesn't jump to the top and focus stays on the tag.
  page.tagFilter.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-tag]");
    if (!chip) return;
    const tag = chip.dataset.tag;
    const picked = currentRoute().tags;
    history.pushState(null, "", listHref(view, picked.includes(tag) ? picked.filter((t) => t !== tag) : [...picked, tag]));
    showMessage("");
    renderListPage(view);
    [...page.tagFilter.querySelectorAll("[data-tag]")].find((c) => c.dataset.tag === tag)?.focus();
  });

  // Load errors don't bubble, so this listens while the event travels down instead.
  page.items.addEventListener("error", dropBrokenThumbnail, true);
});

// A small square of the recipe's photo, cropped to fit, beside its title in the lists. Recipes
// without a photo (or whose photo won't load) get the first letter of their title instead, so the
// titles still line up. Photos load only as they scroll into view, since recipe sites' photos are
// full size. The title link stretches over the whole row (see style.css), so tapping the photo
// opens the recipe too, without a second link for screen readers to read out.
function thumbnailHtml(recipe) {
  const initial = escapeHtml((String(recipe.title ?? "").match(/[\p{L}\p{N}]/u)?.[0] ?? "").toUpperCase());
  const hasPhoto = isWebUrl(recipe.image_url) && !brokenPhotos.has(recipe.image_url);
  const photo = hasPhoto
    ? `<img src="${escapeHtml(recipe.image_url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`
    : "";
  return `<span class="thumb${hasPhoto ? "" : " no-photo"}" data-initial="${initial}" aria-hidden="true">${photo}</span>`;
}

// A thumbnail that fails to load is swapped for the letter, and left out from then on.
function dropBrokenThumbnail(e) {
  if (e.target.tagName !== "IMG" || !e.target.parentElement?.classList.contains("thumb")) return;
  brokenPhotos.add(e.target.getAttribute("src"));
  e.target.parentElement.classList.add("no-photo");
  e.target.remove();
}

// One row of a recipe list: a thumbnail, the title, how many comments and notes it has, and a
// small mark for each of your lists named in `marks` that it's on ("favorites", "wantToTry").
function recipeItemHtml(r, { marks = [] } = {}) {
  const notes = state.notes.filter((n) => String(n.recipe_id) === String(r.recipe_id));
  const comments = notes.filter((n) => !n.section).length;
  const lineNotes = notes.length - comments;
  const counts = [
    comments ? `${comments} ${comments === 1 ? "comment" : "comments"}` : "",
    lineNotes ? `${lineNotes} ${lineNotes === 1 ? "note" : "notes"}` : ""
  ].filter(Boolean);
  const countText = counts.map((c) => ` <span class="quiet">· ${c}</span>`).join("");
  const mark = PERSONAL_LIST_NAMES.filter((list) => marks.includes(list) && isOnPersonalList(list, r.recipe_id))
    .map((list) => ` ${personalListMarkHtml(list)}`)
    .join("");
  return `<li>${thumbnailHtml(r)}<span class="recipe-line"><a href="${recipeHref(r.recipe_id)}" class="recipe-link">${escapeHtml(r.title)}</a>${mark}${countText}</span></li>`;
}

const byTitle = (a, b) => a.title.localeCompare(b.title);

// Recipes grouped by category, categories A–Z with recipes without one last under "Other", and
// titles A–Z within each. Used by all three list pages.
function recipesByCategoryHtml(recipes, options = {}) {
  const labels = categoryLabels();
  const groups = new Map();
  recipes.forEach((r) => {
    const key = String(r.category ?? "").trim().toLowerCase();
    if (!groups.has(key)) groups.set(key, { name: labels.get(key) || "Other", recipes: [] });
    groups.get(key).recipes.push(r);
  });
  const sorted = [...groups.entries()]
    .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)))
    .map(([, g]) => g);

  return sorted
    .map((group) => {
      const items = group.recipes
        .sort(byTitle)
        .map((r) => recipeItemHtml(r, options))
        .join("");
      return `<h2 class="category-heading">${escapeHtml(group.name)}</h2><ul class="recipe-list">${items}</ul>`;
    })
    .join("");
}

// --- Your lists: Favorites and Want to try ---
// Each person stars the recipes they love and bookmarks the ones they want to try, just for
// themselves. Both buttons are beside the recipe's title, and each list has a page in the header
// menu (decisions 0010 and 0014).
const STAR_SVG = `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M12 2.8l2.8 5.9 6.5.8-4.8 4.5 1.2 6.4L12 17.3l-5.7 3.1 1.2-6.4-4.8-4.5 6.5-.8z" /></svg>`;
// A bookmark ribbon, the usual sign for “saved for later”.
const BOOKMARK_SVG = `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M6.5 3.5h11v17.2l-5.5-4.4-5.5 4.4z" /></svg>`;

// What differs between the lists. `action` and `flag` are the backend request and its true/false
// field. The order here is the order of the buttons beside the title and the marks in the lists.
const PERSONAL_LISTS = {
  wantToTry: {
    action: "setWantToTry",
    flag: "want",
    icon: BOOKMARK_SVG,
    buttonClass: "want-button",
    markClass: "want-mark",
    label: "Want to try",
    markLabel: "(on your want-to-try list)",
    addTitle: "Add to the recipes you want to try",
    removeTitle: "Remove from the recipes you want to try",
    added: "Added to the recipes you want to try.",
    removed: "Removed from the recipes you want to try."
  },
  favorites: {
    action: "setFavorite",
    flag: "favorite",
    icon: STAR_SVG,
    buttonClass: "star-button",
    markClass: "favorite-mark",
    label: "Favorite",
    markLabel: "(one of your favorites)",
    addTitle: "Add to your favorites",
    removeTitle: "Remove from your favorites",
    added: "Added to your favorites.",
    removed: "Removed from your favorites."
  }
};
const PERSONAL_LIST_NAMES = Object.keys(PERSONAL_LISTS);

function isOnPersonalList(list, id) {
  return state[list].includes(String(id));
}

// The small filled star or bookmark after a title in the recipe list.
function personalListMarkHtml(list) {
  const { markClass, markLabel, icon } = PERSONAL_LISTS[list];
  return `<span class="list-mark ${markClass}" role="img" aria-label="${markLabel}">${icon}</span>`;
}

function personalListButtonHtml(list, recipe) {
  const { buttonClass, label, addTitle, removeTitle, icon } = PERSONAL_LISTS[list];
  const on = isOnPersonalList(list, recipe.recipe_id);
  return `<button type="button" class="list-button ${buttonClass}${on ? " is-on" : ""}" data-action="toggle-list" data-list="${list}" aria-pressed="${on}" aria-label="${label}" title="${on ? removeTitle : addTitle}">${icon}</button>`;
}

// Puts a recipe on one of your lists or takes it off, and shows it on whatever page is open. On the
// recipe's own page only the button changes, so the page doesn't redraw and keyboard focus stays on it.
function setOnPersonalList(list, id, on) {
  const { buttonClass, addTitle, removeTitle } = PERSONAL_LISTS[list];
  state[list] = state[list].filter((f) => f !== id).concat(on ? [id] : []);
  const route = currentRoute();
  const button = el.recipeArticle.querySelector(`.${buttonClass}`);
  if (route.view === "recipe" && String(route.id) === id && button) {
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-pressed", String(on));
    button.title = on ? removeTitle : addTitle;
  } else if (LIST_PAGES[route.view]) {
    render();
  }
}

// The button changes as soon as it's tapped; if saving fails, it changes back and says why.
// Taps while a save is still going are ignored.
function togglePersonalList(list) {
  const recipe = findRecipe(currentRoute().id);
  if (!recipe || !PERSONAL_LISTS[list]) return;
  const { action, flag, added, removed } = PERSONAL_LISTS[list];
  const { href } = LIST_PAGES[list];
  const id = String(recipe.recipe_id);
  runOnce(`${action}:${id}`, null, async () => {
    const on = !isOnPersonalList(list, id);
    setOnPersonalList(list, id, on);
    try {
      await apiRequest(action, { recipe_id: id, author_name: state.userName, [flag]: on });
      if (on) showMessage(added, false, { href, label: "See them all" });
      else showMessage(removed);
    } catch (err) {
      setOnPersonalList(list, id, !on);
      showMessage(err.message, true);
    }
  });
}

// --- Tags ---
// Anyone can put tags on a recipe (“low-effort”, “make-ahead”) or take them off, and everyone sees
// them. On the recipe page the tags show under the title, each a link to the recipe list showing just
// the recipes with it; Add tags (or Edit tags) opens a picker there. Every list page can be narrowed
// down by tags (see “Recipe lists” above; decision 0013).

// Lowercase, with spaces as hyphens ("Date night" -> "date-night"), so the same tag typed two ways
// is one tag. Code.gs does the same.
function normalizeTag(text) {
  return String(text ?? "")
    .trim()
    .toLowerCase()
    .replace(/^#+/, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, MAX_TAG_LENGTH)
    .replace(/^-+|-+$/g, "");
}

// Tags typed in the picker this session, kept as choices even after being taken off again, so a
// chip doesn't vanish from under your finger.
const typedTags = new Set();

function hasTag(id, tag) {
  return state.tags.some((t) => t.recipe_id === String(id) && t.tag === tag);
}

// Every tag you can pick, in an order that stays put while you tap them: the suggestions first,
// then every other tag in the book, A–Z.
function tagChoices() {
  const own = new Set([...state.tags.map((t) => t.tag), ...typedTags]);
  SUGGESTED_TAGS.forEach((t) => own.delete(t));
  return [...SUGGESTED_TAGS, ...[...own].sort((a, b) => a.localeCompare(b))];
}

// One recipe's tags, in the same order as the picker.
function tagsFor(id) {
  return tagChoices().filter((t) => hasTag(id, t));
}

// How many of these recipes have each tag.
function tagCounts(recipes) {
  const ids = new Set(recipes.map((r) => String(r.recipe_id)));
  const counts = new Map();
  state.tags.forEach((t) => {
    if (ids.has(t.recipe_id)) counts.set(t.tag, (counts.get(t.tag) || 0) + 1);
  });
  return counts;
}

function tagChipsHtml(recipe) {
  return tagChoices()
    .map((t) => `<button type="button" class="tag" data-action="toggle-tag" data-tag="${escapeHtml(t)}" aria-pressed="${hasTag(recipe.recipe_id, t)}">${escapeHtml(t)}</button>`)
    .join(" ");
}

// Under the recipe's title: its tags, each a link to the recipe list showing those with it, or the picker:
// every tag as an on/off chip, and a box for a new one.
function recipeTagsHtml(recipe) {
  if (state.editingTags) {
    return `
      <div class="recipe-tags is-editing">
        <div class="tag-chips" role="group" aria-label="Tags">${tagChipsHtml(recipe)}</div>
        <form class="tag-form">
          <label for="new-tag" class="visually-hidden">New tag</label>
          <input type="text" id="new-tag" maxlength="${MAX_TAG_LENGTH}" placeholder="New tag" autocomplete="off" autocapitalize="none" enterkeyhint="done" />
          <button type="submit" class="button small">Add</button>
          <button type="button" class="link-button" data-action="done-tags">Done</button>
        </form>
        <p class="quiet small">Everyone sees these tags.</p>
      </div>`;
  }
  const tags = tagsFor(recipe.recipe_id);
  const links = tags.map((t) => `<a class="tag" href="${listHref("list", [t])}">${escapeHtml(t)}</a>`).join(" ");
  return `
    <div class="recipe-tags">
      ${tags.length ? `<span class="visually-hidden">Tags:</span> ${links}` : ""}
      <button type="button" class="link-button edit-tags" data-action="edit-tags">${tags.length ? "Edit tags" : "Add tags"}</button>
    </div>`;
}

// Redraws just the tags on the open recipe, if it's this one, so a note being written stays open.
// While picking, only the chips are redrawn (so a half-typed tag stays), and focus stays on the
// chip it was on.
function showRecipeTags(id) {
  const route = currentRoute();
  const box = el.recipeArticle.querySelector(".recipe-tags");
  if (route.view !== "recipe" || String(route.id) !== String(id) || !box) return;
  const recipe = findRecipe(id);
  const chips = box.querySelector(".tag-chips");
  if (state.editingTags && chips) {
    const focused = chips.contains(document.activeElement) ? document.activeElement.dataset.tag : null;
    chips.innerHTML = tagChipsHtml(recipe);
    if (focused) [...chips.querySelectorAll("[data-tag]")].find((c) => c.dataset.tag === focused)?.focus();
  } else {
    box.outerHTML = recipeTagsHtml(recipe);
  }
}

function setEditingTags(on) {
  const recipe = findRecipe(currentRoute().id);
  if (!recipe) return;
  state.editingTags = on;
  showRecipeTags(recipe.recipe_id);
  el.recipeArticle.querySelector(on ? ".recipe-tags .tag" : ".edit-tags")?.focus();
}

function setTagState(id, tag, on) {
  state.tags = state.tags.filter((t) => !(t.recipe_id === id && t.tag === tag)).concat(on ? [{ recipe_id: id, tag }] : []);
  showRecipeTags(id);
}

// Like the star: the chip changes as soon as it's tapped, and changes back if saving fails.
function toggleTag(tag) {
  const recipe = findRecipe(currentRoute().id);
  if (!recipe) return;
  const id = String(recipe.recipe_id);
  runOnce(`setTag:${id}:${tag}`, null, async () => {
    const tagged = !hasTag(id, tag);
    setTagState(id, tag, tagged);
    try {
      await apiRequest("setTag", { recipe_id: id, author_name: state.userName, tag, tagged });
    } catch (err) {
      setTagState(id, tag, !tagged);
      showMessage(err.message, true);
    }
  });
}

// A new tag goes on the recipe straight away. Commas separate several ("fancy, for guests").
function addTypedTags(form) {
  const input = form.querySelector("input");
  const recipe = findRecipe(currentRoute().id);
  const tags = [...new Set(input.value.split(",").map(normalizeTag).filter(Boolean))];
  if (!recipe || !tags.length) {
    input.focus();
    return;
  }
  input.value = "";
  tags.forEach((t) => {
    typedTags.add(t);
    if (!hasTag(recipe.recipe_id, t)) toggleTag(t);
  });
  showRecipeTags(recipe.recipe_id);
  input.focus();
}

// --- Cooking mode ---
// A switch at the top of each recipe keeps the screen from dimming or locking while you cook (the
// Screen Wake Lock API). It starts off on every recipe and turns off when you leave, so a forgotten
// one doesn't keep a phone awake all day. It isn't automatic because recipes get opened to read or
// plan as often as to cook. Browsers without the API don't show it.
const CAN_KEEP_SCREEN_ON = "wakeLock" in navigator;
let wakeLock = null;

const cookingHint = (on) => (on ? "Your screen will stay on." : "Keeps your screen on while you cook.");

// A button that looks and reads (role="switch") like an on/off switch. The words are part of it,
// so tapping "Cooking mode" flips it too.
function cookingSwitchHtml() {
  if (!CAN_KEEP_SCREEN_ON) return "";
  const on = state.cooking;
  return `<p class="cooking-row"><button type="button" class="cooking-switch" role="switch" data-action="toggle-cooking" aria-checked="${on}" aria-describedby="cooking-hint"><span class="switch-track" aria-hidden="true"><span class="switch-thumb"></span></span>Cooking mode</button> <span id="cooking-hint" class="quiet small">${cookingHint(on)}</span></p>`;
}

// Like the star: only the switch and its hint change, so keyboard focus stays on the switch.
function showCooking() {
  const toggle = el.recipeArticle.querySelector(".cooking-switch");
  if (!toggle) return;
  toggle.setAttribute("aria-checked", String(state.cooking));
  document.getElementById("cooking-hint").textContent = cookingHint(state.cooking);
}

function setCooking(on) {
  state.cooking = on;
  showCooking();
  if (on) {
    keepScreenOn();
  } else if (wakeLock) {
    const lock = wakeLock;
    wakeLock = null;
    lock.release();
  }
}

// Asks the browser to keep the screen on. It lets go by itself when the page is hidden (switching
// apps, locking the phone), so this asks again when the page comes back.
async function keepScreenOn() {
  if (wakeLock) return;
  try {
    const lock = await navigator.wakeLock.request("screen");
    // Cooking mode was turned off, or you left the recipe, while asking (or an earlier ask won).
    if (!state.cooking || wakeLock) {
      lock.release();
      return;
    }
    wakeLock = lock;
    lock.addEventListener("release", () => {
      if (wakeLock === lock) wakeLock = null;
    });
  } catch (err) {
    if (!state.cooking) return;
    setCooking(false);
    showMessage("This browser wouldn’t keep the screen on. Battery saver can stop it.", true);
  }
}

document.addEventListener("visibilitychange", () => {
  if (state.cooking && document.visibilityState === "visible") keepScreenOn();
});

// --- One Recipe ---
const LINE_SECTIONS = { ingredients: { ordered: false }, steps: { ordered: true } };

function notesFor(recipe) {
  return state.notes
    .filter((n) => String(n.recipe_id) === String(recipe.recipe_id))
    .sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
}

const comparableLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim().toLowerCase();

// Puts each line note on its line. A note remembers the line's position and text; if the recipe
// has been edited since, it follows its text to the nearest line that still matches. If no line
// matches any more, the note is "detached" and listed with the comments instead (decision 0005).
function placeLineNotes(recipe, notes) {
  const placed = { ingredients: new Map(), steps: new Map() };
  const detached = [];
  Object.entries(LINE_SECTIONS).forEach(([section, { ordered }]) => {
    const lines = lineItems(recipe[section], ordered).map(comparableLine);
    notes
      .filter((n) => n.section === section)
      .forEach((n) => {
        const target = comparableLine(n.line_text);
        const want = Number(n.line_index) || 0;
        let best = -1;
        lines.forEach((line, i) => {
          if (line === target && (best === -1 || Math.abs(i - want) < Math.abs(best - want))) best = i;
        });
        if (best === -1) {
          detached.push(n);
        } else {
          if (!placed[section].has(best)) placed[section].set(best, []);
          placed[section].get(best).push(n);
        }
      });
  });
  return { placed, detached };
}

function lineName(section, index) {
  return section === "steps" ? `step ${index + 1}` : "this ingredient";
}

function isOpenLine(section, index) {
  return state.openLine?.section === section && state.openLine.index === index;
}

const authorKey = (name) => String(name ?? "").trim().toLowerCase();
const lineKey = (section, index) => `${section}:${index}`;

// Each person's latest note on a line, most recent first. Names match ignoring capitalization.
// The server keeps one note per person per line (decision 0009), so older ones only turn up if
// rows were added to the Sheet by hand.
function latestByAuthor(notes) {
  const latest = new Map();
  [...notes].reverse().forEach((n) => {
    if (!latest.has(authorKey(n.author_name))) latest.set(authorKey(n.author_name), n);
  });
  return [...latest].map(([key, note]) => ({ key, note }));
}

// One ingredient or step: the text (underlined in pen if someone wrote about it) and one note on
// it, written in the margin: the latest, unless another writer was picked. The hidden button lets
// keyboard users write on the line too.
function lineItemRenderer(section, placed) {
  return (index, text) => {
    const writers = latestByAuthor(placed.get(index) || []);
    const shown = writers.find((w) => w.key === state.lineAuthors[lineKey(section, index)]) || writers[0];
    const mine = writers.find((w) => w.key === authorKey(state.userName))?.note || null;
    const writing = isOpenLine(section, index);
    const name = lineName(section, index);
    // The line (its pen underline and the note beside it) is in the hand of whoever wrote the note
    // showing, or yours while you write.
    const penName = writing || !shown ? state.userName : shown.note.author_name;
    const classes = ["line", shown ? "has-notes" : "", writing ? "is-open" : "", penClasses(penName)].filter(Boolean).join(" ");
    const label = mine ? `Change your note on ${name}` : `Write a note on ${name}`;
    const others = writers.filter((w) => w !== shown);
    // On wide windows, notes alternate between the right and left margins, line by line, so notes
    // on neighbouring lines sit beside their own lines instead of stacking up on one side.
    const side = index % 2 ? "margin-left" : "margin-right";
    const margin = writing ? marginFormHtml(name, mine, side) : shown ? marginNoteHtml(shown.note, others, side) : "";
    return {
      attrs: ` class="${classes}" data-line-section="${section}" data-line-index="${index}" data-pen="${escapeHtml(authorKey(penName))}"`,
      html:
        `<span class="line-text">${escapeHtml(text)}</span> ` +
        `<button type="button" class="line-marker" aria-expanded="${writing}" aria-label="${label}">✎</button>` +
        margin
    };
  };
}

// One note shows per line, signed like a note in a family cookbook. Anyone else who wrote on the
// line is listed after the signature in pencil ("also Alex, Sam"); tapping a name shows their
// latest note instead (decision 0006).
function marginNoteHtml(n, others, side) {
  const names = others
    .map((w) => `<button type="button" class="margin-name" data-action="show-author" data-author="${escapeHtml(w.key)}" aria-label="Show ${escapeHtml(w.note.author_name.trim())}’s note">${escapeHtml(w.note.author_name.trim())}</button>`)
    .join(", ");
  return `
    <div class="margin-note ${side}">
      <p class="note-text">${escapeHtml(n.note_text)}</p>
      <p class="margin-sig">— <span class="note-author">${escapeHtml(n.author_name)}</span>, ${escapeHtml(formatShortDate(n.timestamp))}</p>
      ${names ? `<p class="margin-others">also ${names}</p>` : ""}
    </div>`;
}

// Writing on a line: the note's place turns into a spot to write, already signed. If you've
// written on this line before, you change your note; otherwise you start one. Either way, yours
// is the one showing afterwards. The few controls only show here.
function marginFormHtml(name, mine, side) {
  const erasing = mine && state.confirmDeleteNoteId === mine.note_id;
  const controls = erasing
    ? `<span>Erase your note?</span>
       <button type="button" class="link-button danger" data-action="confirm-erase">Erase</button>
       <button type="button" class="link-button" data-action="cancel-erase">Keep</button>`
    : `<button type="submit" class="link-button">Save</button>
       <button type="button" class="link-button" data-action="close-line">Cancel</button>
       ${mine ? `<button type="button" class="link-button" data-action="erase">Erase</button>` : ""}`;
  return `
    <form class="margin-note margin-form ${side}"${mine ? ` data-note-id="${escapeHtml(mine.note_id)}"` : ""}>
      <label for="line-note-text" class="visually-hidden">${mine ? "Your note" : "Write a note"} on ${name}</label>
      <textarea id="line-note-text" rows="1" required placeholder="Write here…">${mine ? escapeHtml(mine.note_text) : ""}</textarea>
      <p class="margin-sig">— ${escapeHtml(state.userName)}</p>
      <p class="margin-controls">${controls}</p>
    </form>`;
}

// On wide windows the notes sit beside their lines in the margins (see style.css). Where notes in
// the same margin are close together, a note moves down just enough not to run into the one above.
function spaceMarginNotes() {
  const above = { left: -Infinity, right: -Infinity };
  el.recipeArticle.querySelectorAll(".margin-note").forEach((note) => {
    note.style.marginTop = "";
    if (getComputedStyle(note).position !== "absolute") return;
    const side = note.classList.contains("margin-left") ? "left" : "right";
    const { top, bottom } = note.getBoundingClientRect();
    const shift = Math.max(0, above[side] + 6 - top);
    if (shift) note.style.marginTop = `${shift}px`;
    above[side] = bottom + shift;
  });
}

function renderRecipe(recipe) {
  const meta = [];
  if (hasText(recipe.servings)) {
    const servings = recipe.servings.trim();
    meta.push(/^\d+(\s*(-|–|to)\s*\d+)?$/.test(servings) ? `Serves ${escapeHtml(servings)}` : escapeHtml(servings));
  }
  if (hasText(recipe.time)) meta.push(escapeHtml(recipe.time.trim()));
  if (isWebUrl(recipe.source_url)) {
    meta.push(`<a href="${escapeHtml(recipe.source_url)}" target="_blank" rel="noopener noreferrer">Original from ${escapeHtml(hostName(recipe.source_url))}</a>`);
  }

  const notes = notesFor(recipe);
  const { placed, detached } = placeLineNotes(recipe, notes);

  const photo = isWebUrl(recipe.image_url) && !brokenPhotos.has(recipe.image_url)
    ? `<img class="recipe-photo" src="${escapeHtml(recipe.image_url)}" alt="" referrerpolicy="no-referrer" />`
    : "";
  const ingredients =
    renderLines(recipe.ingredients, false, lineItemRenderer("ingredients", placed.ingredients)) ||
    `<p class="quiet">No ingredients listed yet.</p>`;
  const steps =
    renderLines(recipe.steps, true, lineItemRenderer("steps", placed.steps)) || `<p class="quiet">No steps listed yet.</p>`;
  const hasLines = lineItems(recipe.ingredients, false).length + lineItems(recipe.steps, true).length > 0;
  const added = [recipe.added_by ? `Added by ${escapeHtml(recipe.added_by)}` : "", formatDate(recipe.timestamp)]
    .filter(Boolean)
    .join(" on ");

  // Redrawing the same recipe (e.g. after picking whose note shows) keeps the photo already on the
  // page. A new <img> has no height until it loads again, and Chrome scrolls the page to make up.
  const oldPhoto = el.recipeArticle.querySelector(".recipe-photo");

  el.recipeArticle.innerHTML = `
    <header class="recipe-header">
      ${cookingSwitchHtml()}
      ${hasText(recipe.category) ? `<p class="eyebrow">${escapeHtml(recipe.category.trim())}</p>` : ""}
      <div class="title-row">
        <h1>${escapeHtml(recipe.title)}</h1>
        <span class="list-buttons">${PERSONAL_LIST_NAMES.map((list) => personalListButtonHtml(list, recipe)).join("")}</span>
      </div>
      ${meta.length ? `<p class="recipe-meta">${meta.join(" · ")}</p>` : ""}
      ${recipeTagsHtml(recipe)}
      <p class="recipe-actions"><a href="#/edit/${encodeURIComponent(recipe.recipe_id)}" class="button small">Edit recipe</a> <button type="button" class="button small print-button" data-action="print">Print</button></p>
    </header>
    ${photo}
    ${hasText(recipe.description) ? `<p class="description">${escapeHtml(recipe.description.trim())}</p>` : ""}
    <div class="recipe-body">
      ${hasLines ? `<p class="quiet small line-hint">Tap any ingredient or step to add a note to it.</p>` : ""}
      <section class="ingredients"><h2>Ingredients</h2>${ingredients}</section>
      <section class="steps"><h2>Steps</h2>${steps}</section>
    </div>
    ${added ? `<p class="quiet small">${added}</p>` : ""}
  `;

  const newPhoto = el.recipeArticle.querySelector(".recipe-photo");
  if (oldPhoto && newPhoto && oldPhoto.getAttribute("src") === newPhoto.getAttribute("src")) {
    newPhoto.replaceWith(oldPhoto);
  } else {
    newPhoto?.addEventListener("error", (e) => {
      brokenPhotos.add(e.target.getAttribute("src"));
      e.target.remove();
    });
  }
  spaceMarginNotes();

  renderComments(notes.filter((n) => !n.section).concat(detached));
}

// --- Comments & Notes ---
// Both are stored as notes (decision 0005). Comments are about the whole recipe and are listed at
// the bottom, along with notes whose line has since changed (`kind` "comment"). Notes on a line
// are written in the margin (see lineItemRenderer).
function noteItemHtml(n, kind) {
  const mine = sameName(n.author_name, state.userName);
  const editing = mine && state.editingNoteId === n.note_id;
  let body;
  if (editing) {
    body = `
      <form class="note-edit-form stacked-form">
        <label for="note-edit-text" class="visually-hidden">Edit ${kind}</label>
        <textarea id="note-edit-text" rows="3" required>${escapeHtml(n.note_text)}</textarea>
        <div class="form-actions">
          <button type="submit" class="button primary small">Save</button>
          <button type="button" class="link-button" data-action="cancel-edit">Cancel</button>
        </div>
      </form>`;
  } else {
    body = `<p class="note-text">${escapeHtml(n.note_text)}</p>`;
  }

  let actions = "";
  if (mine && !editing) {
    actions =
      state.confirmDeleteNoteId === n.note_id
        ? `<span>Delete this ${kind}?</span>
           <button type="button" class="link-button danger" data-action="confirm-delete">Delete</button>
           <button type="button" class="link-button" data-action="cancel-delete">Keep</button>`
        : `<button type="button" class="link-button" data-action="edit">Edit</button>
           <button type="button" class="link-button" data-action="delete">Delete</button>`;
  }

  // A note whose line was edited away is shown with the comments, quoting the line it was on.
  const anchor = n.section && kind === "comment"
    ? `<p class="note-anchor quiet small">Note on ${n.section === "steps" ? "a step" : "an ingredient"} that has since changed: “${escapeHtml(n.line_text)}”</p>`
    : "";

  const actionsHtml = actions ? `<div class="note-actions">${actions}</div>` : "";

  return `
    <li class="note" data-note-id="${escapeHtml(n.note_id)}" data-kind="${kind}">
      <p class="note-meta"><span class="note-author">${escapeHtml(n.author_name)}</span> <span class="quiet">· ${escapeHtml(formatDate(n.timestamp))}</span></p>
      ${anchor}
      ${body}
      ${actionsHtml}
    </li>`;
}

function renderComments(comments) {
  el.notesList.innerHTML = comments.length
    ? comments
        .sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)))
        .map((n) => noteItemHtml(n, "comment"))
        .join("")
    : `<li class="quiet">No comments yet.</li>`;
}

function rerenderCurrentRecipe() {
  const recipe = findRecipe(currentRoute().id);
  if (recipe) renderRecipe(recipe);
}

function lineElement(section, index) {
  return el.recipeArticle.querySelector(`[data-line-section="${section}"][data-line-index="${index}"]`);
}

// Stops writing on a line and puts keyboard focus back on that line's (hidden) button.
function closeOpenLine() {
  if (!state.openLine) return;
  const { section, index } = state.openLine;
  state.openLine = null;
  state.confirmDeleteNoteId = null;
  rerenderCurrentRecipe();
  lineElement(section, index)?.querySelector(".line-marker")?.focus();
}

// Tapping a line starts writing on it, with the cursor at the end of your note if you're changing one.
function openLine(section, index) {
  state.openLine = { section, index };
  state.confirmDeleteNoteId = null;
  rerenderCurrentRecipe();
  const textarea = document.getElementById("line-note-text");
  if (textarea) fitToText(textarea);
  textarea?.focus();
  textarea?.setSelectionRange(textarea.value.length, textarea.value.length);
}

// Edit / delete buttons on comments.
function handleNoteAction(button) {
  const action = button.dataset.action;
  const item = button.closest(".note");
  const noteId = item.dataset.noteId;
  const kind = item.dataset.kind;
  const Kind = kind === "note" ? "Note" : "Comment";

  if (action === "edit") {
    state.editingNoteId = noteId;
    state.confirmDeleteNoteId = null;
    rerenderCurrentRecipe();
    document.getElementById("note-edit-text")?.focus();
  } else if (action === "cancel-edit") {
    state.editingNoteId = null;
    rerenderCurrentRecipe();
  } else if (action === "delete") {
    state.confirmDeleteNoteId = noteId;
    rerenderCurrentRecipe();
  } else if (action === "cancel-delete") {
    state.confirmDeleteNoteId = null;
    rerenderCurrentRecipe();
  } else if (action === "confirm-delete") {
    runOnce(`deleteNote:${noteId}`, button, async () => {
      try {
        await apiRequest("deleteNote", { note_id: noteId, author_name: state.userName });
        state.notes = state.notes.filter((n) => n.note_id !== noteId);
        state.confirmDeleteNoteId = null;
        rerenderCurrentRecipe();
        showMessage(`${Kind} deleted.`);
      } catch (err) {
        showMessage(err.message, true);
      }
    });
  }
}

function handleNoteEdit(form) {
  const item = form.closest(".note");
  const noteId = item.dataset.noteId;
  const kind = item.dataset.kind;
  const Kind = kind === "note" ? "Note" : "Comment";
  const textarea = form.querySelector("textarea");
  runOnce(`editNote:${noteId}`, form.querySelector('[type="submit"]'), async () => {
    const note_text = textarea.value.trim();
    if (!note_text) {
      showMessage(`A ${kind} can’t be empty. Use Delete to remove it.`, true);
      return;
    }
    try {
      const res = await apiRequest("editNote", { note_id: noteId, author_name: state.userName, note_text });
      state.notes = state.notes.map((n) => (n.note_id === noteId ? res.note : n));
      state.editingNoteId = null;
      rerenderCurrentRecipe();
      showMessage(`${Kind} updated.`);
    } catch (err) {
      showMessage(err.message, true);
    }
  });
}

el.notesList.addEventListener("click", (e) => {
  const button = e.target.closest("[data-action]");
  if (button) handleNoteAction(button);
});

// A name after a signature, or Cancel, Erase and its confirmation while writing on a line.
function handleMarginAction(button) {
  const action = button.dataset.action;
  const noteId = button.closest(".margin-form")?.dataset.noteId;
  if (action === "show-author") {
    // Show that person's note. Focus goes to whichever name takes the clicked one's place.
    const { lineSection: section, lineIndex } = button.closest("[data-line-section]").dataset;
    const index = Number(lineIndex);
    const names = (line) => [...line.querySelectorAll('[data-action="show-author"]')];
    const position = names(button.closest("[data-line-section]")).indexOf(button);
    state.lineAuthors[lineKey(section, index)] = button.dataset.author;
    rerenderCurrentRecipe();
    const now = names(lineElement(section, index));
    now[Math.min(position, now.length - 1)]?.focus();
  } else if (action === "close-line") {
    closeOpenLine();
  } else if (action === "erase" || action === "cancel-erase") {
    state.confirmDeleteNoteId = action === "erase" ? noteId : null;
    rerenderCurrentRecipe();
    el.recipeArticle.querySelector(`[data-action="${action === "erase" ? "cancel-erase" : "erase"}"]`)?.focus();
  } else if (action === "confirm-erase") {
    runOnce(`deleteNote:${noteId}`, button, async () => {
      try {
        await apiRequest("deleteNote", { note_id: noteId, author_name: state.userName });
        state.notes = state.notes.filter((n) => n.note_id !== noteId);
        delete state.lineAuthors[lineKey(state.openLine.section, state.openLine.index)];
        closeOpenLine();
      } catch (err) {
        showMessage(err.message, true);
      }
    });
  }
}

// Saving what was written on a line: a new note, or a change to yours.
function saveMarginNote(form) {
  runOnce("saveLineNote", form.querySelector('[type="submit"]'), async () => {
    const recipe = findRecipe(currentRoute().id);
    const { section, index } = state.openLine || {};
    if (!recipe || !section) return;
    const noteId = form.dataset.noteId;
    const note_text = form.querySelector("textarea").value.trim();
    if (!note_text) {
      showMessage(noteId ? "A note can’t be empty. Use Erase to remove it." : "Write something first.", true);
      return;
    }
    try {
      if (noteId) {
        const res = await apiRequest("editNote", { note_id: noteId, author_name: state.userName, note_text });
        state.notes = state.notes.map((n) => (n.note_id === noteId ? res.note : n));
      } else {
        const res = await apiRequest("addNote", {
          recipe_id: recipe.recipe_id,
          author_name: state.userName,
          note_text,
          section,
          line_index: index,
          line_text: lineItems(recipe[section], LINE_SECTIONS[section].ordered)[index]
        });
        // If you'd already written on this line elsewhere (another device), the server replaces
        // that note rather than adding a second one (decision 0009).
        state.notes = state.notes.filter((n) => n.note_id !== res.note.note_id).concat(res.note);
      }
      state.lineAuthors[lineKey(section, index)] = authorKey(state.userName);
      closeOpenLine();
    } catch (err) {
      showMessage(err.message, true);
    }
  });
}

el.recipeArticle.addEventListener("click", (e) => {
  const button = e.target.closest("[data-action]");
  if (button?.dataset.action === "toggle-list") {
    togglePersonalList(button.dataset.list);
    return;
  }
  if (button?.dataset.action === "toggle-tag") {
    toggleTag(button.dataset.tag);
    return;
  }
  if (button?.dataset.action === "edit-tags" || button?.dataset.action === "done-tags") {
    setEditingTags(button.dataset.action === "edit-tags");
    return;
  }
  if (button?.dataset.action === "toggle-cooking") {
    setCooking(!state.cooking);
    return;
  }
  // Ctrl+P works too; the button is for phones and anyone who doesn't know it. What the printout
  // leaves out is in the @media print styles at the end of style.css.
  if (button?.dataset.action === "print") {
    window.print();
    return;
  }
  if (button) {
    handleMarginAction(button);
    return;
  }
  // Clicking an ingredient or step (or its note) starts or stops writing on it, but not clicks
  // where you're writing, and not when someone is selecting text to copy.
  const line = e.target.closest("[data-line-section]");
  if (!line || e.target.closest(".margin-form")) return;
  if (String(window.getSelection?.() ?? "").trim()) return;
  const { lineSection: section, lineIndex } = line.dataset;
  if (isOpenLine(section, Number(lineIndex))) closeOpenLine();
  else openLine(section, Number(lineIndex));
});

el.notesList.addEventListener("submit", (e) => {
  if (!e.target.classList.contains("note-edit-form")) return;
  e.preventDefault();
  handleNoteEdit(e.target);
});

el.recipeArticle.addEventListener("submit", (e) => {
  if (e.target.classList.contains("tag-form")) {
    e.preventDefault();
    addTypedTags(e.target);
    return;
  }
  if (!e.target.classList.contains("margin-form")) return;
  e.preventDefault();
  saveMarginNote(e.target);
});

// In the margin, Enter saves (Shift+Enter starts a new line), so writing a note feels quick.
el.recipeArticle.addEventListener("keydown", (e) => {
  if (e.target.id !== "line-note-text" || e.key !== "Enter" || e.shiftKey || e.isComposing) return;
  e.preventDefault();
  e.target.form.requestSubmit();
});

// The spot to write in grows with the note, like ink on the page, not a fixed-size box.
function fitToText(textarea) {
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

el.recipeArticle.addEventListener("input", (e) => {
  if (e.target.id !== "line-note-text") return;
  fitToText(e.target);
  spaceMarginNotes();
});

window.addEventListener("resize", spaceMarginNotes);
// Handwriting takes a different amount of room once its font arrives.
document.fonts?.ready.then(spaceMarginNotes);

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (menuIsOpen()) {
    closeMenu();
    el.menuButton.focus();
  } else if (penPanelIsOpen()) {
    closePenPanel();
    el.navUser.focus();
  } else if (currentRoute().view === "recipe" && state.editingTags) {
    setEditingTags(false);
  } else if (currentRoute().view === "recipe") {
    closeOpenLine();
  }
});

el.noteForm.addEventListener("submit", (e) => {
  e.preventDefault();
  runOnce("addNote", el.noteForm.querySelector('[type="submit"]'), async () => {
    const recipe_id = currentRoute().id;
    const note_text = el.noteText.value.trim();
    if (!note_text) {
      showMessage("Write something first.", true);
      return;
    }
    try {
      const res = await apiRequest("addNote", { recipe_id, author_name: state.userName, note_text });
      state.notes.push(res.note);
      el.noteText.value = "";
      rerenderCurrentRecipe();
      showMessage("Comment added.");
    } catch (err) {
      showMessage(err.message, true);
    }
  });
});

// --- Add / Edit Form ---
function fillForm(recipe) {
  Object.entries(el.fields).forEach(([name, input]) => {
    input.value = recipe[name] ?? "";
  });
  setPreview("ingredients", false);
  setPreview("steps", false);
}

// The Preview button next to Ingredients and Steps swaps the text box for the list as it will
// appear on the recipe page (bullets or step numbers, headings), and back again.
function setPreview(field, on) {
  const input = el.fields[field];
  const preview = document.getElementById(`${field}-preview`);
  if (on) {
    preview.innerHTML = renderLines(input.value, field === "steps") || `<p class="quiet">Nothing to preview yet.</p>`;
  }
  preview.classList.toggle("hidden", !on);
  input.classList.toggle("hidden", on);
  el.recipeForm.querySelector(`[data-preview-for="${field}"]`).textContent = on ? "Edit" : "Preview";
}

el.recipeForm.querySelectorAll(".preview-toggle").forEach((button) => {
  button.addEventListener("click", () => {
    const field = button.dataset.previewFor;
    const turningOn = !el.fields[field].classList.contains("hidden");
    setPreview(field, turningOn);
    if (!turningOn) el.fields[field].focus();
  });
});

function readForm() {
  return Object.fromEntries(Object.entries(el.fields).map(([name, input]) => [name, input.value.trim()]));
}

// Returns false (and leaves the page) if the recipe to edit doesn't exist.
function prepareForm(recipeId) {
  const categories = [...categoryLabels().values()].sort((a, b) => a.localeCompare(b));
  el.categoryOptions.innerHTML = categories.map((c) => `<option value="${escapeHtml(c)}"></option>`).join("");
  el.importUrl.value = "";

  if (recipeId === null) {
    el.formHeading.textContent = "Add a recipe";
    el.importForm.classList.remove("hidden");
    el.formCancel.setAttribute("href", "#/");
    el.btnDeleteRecipe.classList.add("hidden");
    fillForm({});
    return true;
  }

  const recipe = findRecipe(recipeId);
  if (!recipe) {
    state.flash = { text: "That recipe wasn’t found. It may have been deleted.", isError: true };
    location.hash = "#/";
    return false;
  }
  el.formHeading.textContent = `Edit “${recipe.title}”`;
  el.importForm.classList.add("hidden");
  el.formCancel.setAttribute("href", recipeHref(recipe.recipe_id));
  el.btnDeleteRecipe.classList.remove("hidden");
  fillForm(recipe);
  return true;
}

el.importForm.addEventListener("submit", (e) => {
  e.preventDefault();
  runOnce("importRecipe", el.btnImport, async () => {
    const url = el.importUrl.value.trim();
    if (!url) return;

    const existing = state.recipes.find((r) => hasText(r.source_url) && comparableUrl(r.source_url) === comparableUrl(url));
    if (existing) {
      showMessage(`That recipe is already in the book:`, false, { href: recipeHref(existing.recipe_id), label: existing.title });
      return;
    }

    try {
      const res = await apiRequest("importRecipe", { url });
      fillForm({ ...res.recipe, source_url: res.recipe.source_url || url });
      if (res.complete) {
        showMessage("Got it! Check it over, then press Save recipe.");
      } else {
        showMessage("Got the title, but couldn’t find the ingredients or steps. Please add those, then press Save recipe.");
      }
    } catch (err) {
      showMessage(err.message, true);
    }
  });
});

el.recipeForm.addEventListener("submit", (e) => {
  e.preventDefault();
  runOnce("saveRecipe", el.btnSaveRecipe, async () => {
    const recipe = readForm();
    if (!recipe.title) {
      showMessage("Please give the recipe a title.", true);
      return;
    }

    const editingId = currentRoute().id;
    try {
      let saved;
      if (editingId) {
        saved = (await apiRequest("updateRecipe", { recipe_id: editingId, recipe })).recipe;
        state.recipes = state.recipes.map((r) => (String(r.recipe_id) === String(editingId) ? saved : r));
      } else {
        saved = (await apiRequest("addRecipe", { author_name: state.userName, recipe })).recipe;
        state.recipes.push(saved);
      }
      state.flash = { text: "Recipe saved." };
      location.hash = recipeHref(saved.recipe_id);
    } catch (err) {
      showMessage(err.message, true);
    }
  });
});

// --- Deleting a recipe ---
// "Delete recipe" is on the edit page, out of the way of anyone just reading or cooking. It opens a
// dialog asking "Delete “…”?", with Keep it focused, so deleting always takes a second, deliberate
// click. The backend keeps the row in a "Deleted recipes" tab, so it can be put back from the Sheet
// (decision 0012).
el.btnDeleteRecipe.addEventListener("click", () => {
  const recipe = findRecipe(currentRoute().id);
  if (!recipe) return;
  el.deleteDialogTitle.textContent = `Delete “${recipe.title}”?`;
  el.deleteDialog.showModal();
  el.btnCancelDelete.focus();
});

el.btnCancelDelete.addEventListener("click", () => el.deleteDialog.close());

el.btnConfirmDelete.addEventListener("click", () => {
  const recipe = findRecipe(currentRoute().id);
  if (!recipe) return;
  const id = String(recipe.recipe_id);
  runOnce(`deleteRecipe:${id}`, el.btnConfirmDelete, async () => {
    try {
      await apiRequest("deleteRecipe", { recipe_id: id, author_name: state.userName });
      state.recipes = state.recipes.filter((r) => String(r.recipe_id) !== id);
      state.notes = state.notes.filter((n) => String(n.recipe_id) !== id);
      state.favorites = state.favorites.filter((f) => f !== id);
      state.wantToTry = state.wantToTry.filter((w) => w !== id);
      state.tags = state.tags.filter((t) => t.recipe_id !== id);
      state.flash = { text: `Deleted “${recipe.title}”.` };
      location.hash = "#/";
    } catch (err) {
      el.deleteDialog.close();
      showMessage(err.message, true);
    }
  });
});

// --- Header menu ---
// The ☰ button opens a short list: Favorites, Want to try and Sign out. Choosing something, clicking anywhere
// else or pressing Escape closes it.
function menuIsOpen() {
  return !el.menu.classList.contains("hidden");
}

function closeMenu() {
  el.menu.classList.add("hidden");
  el.menuButton.setAttribute("aria-expanded", "false");
}

el.menuButton.addEventListener("click", () => {
  const opening = !menuIsOpen();
  closePenPanel();
  el.menu.classList.toggle("hidden", !opening);
  el.menuButton.setAttribute("aria-expanded", String(opening));
});

el.menu.addEventListener("click", (e) => {
  if (e.target.closest("a, button")) closeMenu();
});

document.addEventListener("click", (e) => {
  if (menuIsOpen() && !e.target.closest(".menu")) closeMenu();
});

// Tabbing out of the menu closes it too.
el.menu.parentElement.addEventListener("focusout", (e) => {
  if (menuIsOpen() && !el.menu.parentElement.contains(e.relatedTarget)) closeMenu();
});

// --- Your handwriting ---
// Tapping your name in the header opens a small panel: your name written in each handwriting, and
// a row of pen colors. A choice shows at once, in the header and on your notes, and is saved in the
// People tab so it follows you to other devices (decision 0011).

// Someone's handwriting and pen: what they picked, or the default if they haven't picked (or the
// Sheet has something the site doesn't offer).
function penFor(name) {
  const picked = state.people[authorKey(name)] || {};
  return {
    handwriting: HANDWRITINGS.some((h) => h.id === picked.handwriting) ? picked.handwriting : HANDWRITINGS[0].id,
    pen: PENS.some((p) => p.id === picked.pen) ? picked.pen : PENS[0].id
  };
}

function penClasses(name) {
  const { handwriting, pen } = penFor(name);
  return `hand-${handwriting} pen-${pen}`;
}

// Swaps an element's handwriting and pen classes for this person's, leaving its other classes.
function setPenClasses(node, name) {
  node.classList.remove(...PEN_CLASSES);
  node.classList.add(...penClasses(name).split(" "));
}

// Shows your current choice everywhere it appears: the header, the panel, and your notes on the
// open recipe. Notes are restyled in place rather than redrawn, so a note being written stays open.
function applyPen() {
  [el.navUser, el.penPanel, el.penPreview].forEach((node) => setPenClasses(node, state.userName));
  const me = authorKey(state.userName);
  el.recipeArticle.querySelectorAll("[data-pen]").forEach((node) => {
    if (node.dataset.pen === me) setPenClasses(node, state.userName);
  });
  const mine = penFor(state.userName);
  el.penPanel.querySelectorAll("input").forEach((input) => {
    input.checked = input.value === mine[input.name];
  });
  spaceMarginNotes();
}

function renderPenPanel() {
  const name = escapeHtml(state.userName);
  const mine = penFor(state.userName);
  el.penPreview.innerHTML = `Double the garlic! <span class="pen-preview-sig">— ${name}</span>`;
  el.penFonts.innerHTML = HANDWRITINGS.map((h) => `
    <label class="pen-font">
      <input type="radio" name="handwriting" value="${h.id}"${h.id === mine.handwriting ? " checked" : ""} />
      <span class="pen-font-sample hand-${h.id}">${name}</span>
      <span class="pen-font-label">${h.label}</span>
    </label>`).join("");
  el.penColors.innerHTML = PENS.map((p) => `
    <label class="pen-color" title="${p.label}">
      <input type="radio" name="pen" value="${p.id}" class="visually-hidden"${p.id === mine.pen ? " checked" : ""} />
      <span class="pen-swatch pen-${p.id}" aria-hidden="true"></span>
      <span class="visually-hidden">${p.label}</span>
    </label>`).join("");
}

function penPanelIsOpen() {
  return !el.penPanel.classList.contains("hidden");
}

function closePenPanel() {
  el.penPanel.classList.add("hidden");
  el.navUser.setAttribute("aria-expanded", "false");
}

el.navUser.addEventListener("click", () => {
  if (penPanelIsOpen()) {
    closePenPanel();
    return;
  }
  closeMenu();
  renderPenPanel();
  el.penPanel.classList.remove("hidden");
  el.navUser.setAttribute("aria-expanded", "true");
  el.penFonts.querySelector("input:checked")?.focus();
});

el.penPanel.addEventListener("change", (e) => {
  if (e.target.name !== "handwriting" && e.target.name !== "pen") return;
  state.people[authorKey(state.userName)] = { ...penFor(state.userName), [e.target.name]: e.target.value };
  applyPen();
  savePen();
});

// What the People tab has for you, to go back to if saving fails.
let savedPen = null;
let penSaving = false;
let penChangedWhileSaving = false;

// One save at a time: picks made while one is going are sent together when it finishes, so the
// Sheet ends up with your last pick, and quickly trying a few doesn't send a request for each.
// Both choices are sent each time. If saving fails, your handwriting goes back and says why.
async function savePen() {
  if (penSaving) {
    penChangedWhileSaving = true;
    return;
  }
  penSaving = true;
  const choice = penFor(state.userName);
  try {
    await apiRequest("setPen", { author_name: state.userName, ...choice });
    savedPen = choice;
  } catch (err) {
    if (!penChangedWhileSaving) {
      state.people[authorKey(state.userName)] = savedPen;
      applyPen();
      showMessage(`Couldn’t save your handwriting. ${err.message}`, true);
    }
  } finally {
    penSaving = false;
    if (penChangedWhileSaving) {
      penChangedWhileSaving = false;
      savePen();
    }
  }
}

document.getElementById("btn-pen-done").addEventListener("click", () => {
  closePenPanel();
  el.navUser.focus();
});

document.addEventListener("click", (e) => {
  if (penPanelIsOpen() && !e.target.closest("#pen-panel, #nav-user")) closePenPanel();
});

// Tabbing out of the panel closes it too. (Clicking a blank spot inside it moves focus nowhere,
// which leaves it open.)
el.penPanel.addEventListener("focusout", (e) => {
  if (penPanelIsOpen() && e.relatedTarget && !el.penPanel.contains(e.relatedTarget) && e.relatedTarget !== el.navUser) closePenPanel();
});

// --- Login / Logout / Search ---
el.loginForm.addEventListener("submit", (e) => {
  e.preventDefault();
  runOnce("login", el.loginForm.querySelector('[type="submit"]'), async () => {
    const name = el.loginName.value.trim();
    const key = el.loginKey.value.trim();
    if (!name || !key) return;

    state.userName = name;
    state.key = key;

    try {
      await loadAllData();
      localStorage.setItem(STORAGE_NAME, name);
      localStorage.setItem(STORAGE_KEY, key);
      el.loginKey.value = "";
      enterRoute();
    } catch (err) {
      state.key = "";
      showMessage(err.message, true);
    }
  });
});

document.getElementById("btn-logout").addEventListener("click", () => {
  localStorage.removeItem(STORAGE_KEY);
  state.key = "";
  state.recipes = [];
  state.notes = [];
  state.favorites = [];
  state.wantToTry = [];
  state.tags = [];
  typedTags.clear();
  state.people = {};
  setCooking(false);
  closeMenu();
  closePenPanel();
  showMessage("");
  showView("login");
});

document.getElementById("btn-refresh").addEventListener("click", () => {
  runOnce("refresh", null, async () => {
    try {
      await loadAllData();
      render();
    } catch (err) {
      showMessage(err.message, true);
    }
  });
});

window.addEventListener("hashchange", () => {
  if (state.key) enterRoute();
});

// --- Boot ---
(async function init() {
  document.getElementById("env-badge").classList.toggle("hidden", !IS_LOCAL);
  el.loginName.value = state.userName;

  if (!state.key) {
    showView("login");
    return;
  }
  try {
    await loadAllData();
    enterRoute();
  } catch (err) {
    showView("login");
    showMessage(err.message, true);
  }
})();
