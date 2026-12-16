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

// App State
const state = {
  key: localStorage.getItem(STORAGE_KEY) || "",
  userName: localStorage.getItem(STORAGE_NAME) || "",
  recipes: [],
  notes: [],
  search: "",
  editingNoteId: null,
  confirmDeleteNoteId: null,
  // The ingredient or step whose notes are showing: { section, index }, or null.
  openLine: null,
  // Whose notes show on the open line (lowercased name); null means whoever wrote last.
  lineAuthor: null,
  // A message to show after the next navigation: { text, isError }.
  flash: null
};

// DOM Elements
const el = {
  loading: document.getElementById("status-loading"),
  topNav: document.getElementById("top-nav"),
  navUser: document.getElementById("nav-user"),
  globalMsg: document.getElementById("global-msg"),

  loginView: document.getElementById("login-view"),
  loginForm: document.getElementById("login-form"),
  loginName: document.getElementById("login-name"),
  loginKey: document.getElementById("login-key"),

  listView: document.getElementById("list-view"),
  search: document.getElementById("search"),
  listSummary: document.getElementById("list-summary"),
  recipeList: document.getElementById("recipe-list"),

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

const VIEWS = { login: el.loginView, list: el.listView, recipe: el.recipeView, form: el.formView };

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
  const data = await apiRequest("fetchData");
  state.recipes = data.recipes || [];
  state.notes = data.notes || [];
}

// --- Routing ---
// The page address says what to show (#/, #/recipe/<id>, #/new, #/edit/<id>), so the phone's
// back button works and a recipe link can be shared.
function currentRoute() {
  const [page, rawId] = location.hash.replace(/^#\/?/, "").split("/");
  const id = rawId ? decodeURIComponent(rawId) : null;
  if (page === "recipe" && id) return { view: "recipe", id };
  if (page === "edit" && id) return { view: "form", id };
  if (page === "new") return { view: "form", id: null };
  return { view: "list", id: null };
}

function showView(viewName) {
  Object.entries(VIEWS).forEach(([name, section]) => section.classList.toggle("hidden", name !== viewName));
  el.topNav.classList.toggle("hidden", viewName === "login");
  el.navUser.textContent = state.userName;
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
      renderList();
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
  showView("list");
  renderList();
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

// --- Recipe List ---
function renderList() {
  const total = state.recipes.length;
  const query = state.search.trim().toLowerCase();
  const matches = state.recipes.filter(
    (r) => !query || [r.title, r.category, r.ingredients].join("\n").toLowerCase().includes(query)
  );

  if (total === 0) {
    el.listSummary.innerHTML = `No recipes yet. <a href="#/new">Add the first one.</a>`;
  } else if (query) {
    el.listSummary.textContent = `${matches.length} of ${total} recipes match “${state.search.trim()}”.`;
  } else {
    el.listSummary.textContent = total === 1 ? "1 recipe" : `${total} recipes`;
  }

  // Group by category; recipes without one go last under "Other".
  const labels = categoryLabels();
  const groups = new Map();
  matches.forEach((r) => {
    const key = String(r.category ?? "").trim().toLowerCase();
    if (!groups.has(key)) groups.set(key, { name: labels.get(key) || "Other", recipes: [] });
    groups.get(key).recipes.push(r);
  });
  const sorted = [...groups.entries()]
    .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)))
    .map(([, g]) => g);

  el.recipeList.innerHTML = sorted
    .map((group) => {
      const items = group.recipes
        .sort((a, b) => a.title.localeCompare(b.title))
        .map((r) => {
          const notes = state.notes.filter((n) => String(n.recipe_id) === String(r.recipe_id));
          const comments = notes.filter((n) => !n.section).length;
          const lineNotes = notes.length - comments;
          const counts = [
            comments ? `${comments} ${comments === 1 ? "comment" : "comments"}` : "",
            lineNotes ? `${lineNotes} ${lineNotes === 1 ? "note" : "notes"}` : ""
          ].filter(Boolean);
          const countText = counts.map((c) => ` <span class="quiet">· ${c}</span>`).join("");
          return `<li><a href="${recipeHref(r.recipe_id)}">${escapeHtml(r.title)}</a>${countText}</li>`;
        })
        .join("");
      return `<h2 class="category-heading">${escapeHtml(group.name)}</h2><ul class="recipe-list">${items}</ul>`;
    })
    .join("");
}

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

// One ingredient or step: the text (underlined in pen if it has notes), a hand-circled note
// count (or "+" on hover, to add one), and, if it's the open line, its notes.
function lineItemRenderer(section, placed) {
  return (index, text) => {
    const notes = placed.get(index) || [];
    const open = isOpenLine(section, index);
    const name = lineName(section, index);
    const classes = ["line", notes.length ? "has-notes" : "", open ? "is-open" : ""].filter(Boolean).join(" ");
    const label = notes.length ? `${notes.length} ${notes.length === 1 ? "note" : "notes"} on ${name}` : `Add a note to ${name}`;
    const count = notes.length ? `<span class="line-count">${notes.length}</span>` : `<span class="line-add">+</span>`;
    return {
      attrs: ` class="${classes}" data-line-section="${section}" data-line-index="${index}"`,
      html:
        `<span class="line-text">${escapeHtml(text)}</span> ` +
        `<button type="button" class="line-marker" aria-expanded="${open}" aria-label="${label}">${count}</button>` +
        (open ? lineThreadHtml(name, notes) : "")
    };
  };
}

// Notes on one line, grouped by who wrote them, oldest writer first. Names match ignoring
// capitalization; each group shows the spelling from that person's latest note.
function notesByAuthor(notes) {
  const groups = new Map();
  notes.forEach((n) => {
    const key = String(n.author_name).trim().toLowerCase();
    if (!groups.has(key)) groups.set(key, { key, name: "", notes: [] });
    groups.get(key).notes.push(n);
    groups.get(key).name = String(n.author_name).trim();
  });
  return [...groups.values()];
}

// The open line's notes, written in the margin like notes in a cookbook. Only one person's notes
// show at a time (whoever wrote last, unless someone else is picked), so a busy line stays tidy.
function lineThreadHtml(name, notes) {
  const authors = notesByAuthor(notes);
  const latest = notes.length ? String(notes[notes.length - 1].author_name).trim().toLowerCase() : null;
  const shown = authors.find((a) => a.key === state.lineAuthor) || authors.find((a) => a.key === latest);
  const picker =
    authors.length > 1
      ? `<p class="margin-who">
           <label for="margin-author">Notes from</label>
           <select id="margin-author">
             ${authors
               .map((a) => `<option value="${escapeHtml(a.key)}"${a === shown ? " selected" : ""}>${escapeHtml(a.name)}${a.notes.length > 1 ? ` (${a.notes.length})` : ""}</option>`)
               .join("")}
           </select>
         </p>`
      : "";
  return `
    <div class="line-thread" role="group" aria-label="Notes on ${name}">
      <button type="button" class="margin-close" data-action="close-line" aria-label="Close notes">×</button>
      ${picker}
      ${shown ? `<ul class="margin-notes">${shown.notes.map((n) => noteItemHtml(n, "note")).join("")}</ul>` : ""}
      <form class="line-note-form">
        <label for="line-note-text" class="visually-hidden">Add a note to ${name}</label>
        <textarea id="line-note-text" rows="2" required placeholder="${notes.length ? "Add your own note…" : "Write a note…"}"></textarea>
        <div class="form-actions">
          <button type="submit" class="button small">Add note</button>
        </div>
      </form>
    </div>`;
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

  const photo = isWebUrl(recipe.image_url)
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

  el.recipeArticle.innerHTML = `
    <header class="recipe-header">
      ${hasText(recipe.category) ? `<p class="eyebrow">${escapeHtml(recipe.category.trim())}</p>` : ""}
      <h1>${escapeHtml(recipe.title)}</h1>
      ${meta.length ? `<p class="recipe-meta">${meta.join(" · ")}</p>` : ""}
      <p><a href="#/edit/${encodeURIComponent(recipe.recipe_id)}" class="button small">Edit recipe</a></p>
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

  // Some sites block their photos from being shown elsewhere; hide broken images.
  el.recipeArticle.querySelector(".recipe-photo")?.addEventListener("error", (e) => e.target.remove());

  renderComments(notes.filter((n) => !n.section).concat(detached));
}

// --- Comments & Notes ---
// Both are stored as notes (decision 0005). Comments are about the whole recipe and are listed at
// the bottom; notes are attached to one ingredient or step. `kind` is "comment" or "note".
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

  // Line notes are handwritten in the margin: the note first, then a signature.
  if (kind === "note") {
    return `
      <li class="note margin-note" data-note-id="${escapeHtml(n.note_id)}" data-kind="note">
        ${body}
        <p class="margin-sig">— <span class="note-author">${escapeHtml(n.author_name)}</span>, ${escapeHtml(formatShortDate(n.timestamp))}</p>
        ${actionsHtml}
      </li>`;
  }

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

function openLineElement() {
  return state.openLine ? lineElement(state.openLine.section, state.openLine.index) : null;
}

// Closes the notes card and puts keyboard focus back on that line's marker.
function closeOpenLine() {
  if (!state.openLine) return;
  const { section, index } = state.openLine;
  toggleLine(section, index);
  lineElement(section, index)?.querySelector(".line-marker")?.focus();
}

function toggleLine(section, index) {
  const closing = isOpenLine(section, index);
  state.openLine = closing ? null : { section, index };
  state.lineAuthor = null;
  state.editingNoteId = null;
  state.confirmDeleteNoteId = null;
  rerenderCurrentRecipe();
  // An empty line was opened to write a note, so start typing. A line with notes was opened to
  // read them; don't pop up a phone keyboard over them.
  const line = openLineElement();
  if (line && !line.classList.contains("has-notes")) line.querySelector("#line-note-text")?.focus();
}

// Edit / delete buttons, the same for comments and line notes.
function handleNoteAction(button) {
  const action = button.dataset.action;
  if (action === "close-line") {
    closeOpenLine();
    return;
  }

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

el.recipeArticle.addEventListener("click", (e) => {
  const button = e.target.closest("[data-action]");
  if (button) {
    handleNoteAction(button);
    return;
  }
  // Clicking an ingredient or step (or its marker) opens or closes its notes, but not clicks
  // inside the notes card, and not when someone is selecting text to copy.
  const line = e.target.closest("[data-line-section]");
  if (!line || e.target.closest(".line-thread")) return;
  if (String(window.getSelection?.() ?? "").trim()) return;
  toggleLine(line.dataset.lineSection, Number(line.dataset.lineIndex));
});

[el.notesList, el.recipeArticle].forEach((container) => {
  container.addEventListener("submit", (e) => {
    if (!e.target.classList.contains("note-edit-form")) return;
    e.preventDefault();
    handleNoteEdit(e.target);
  });
});

el.recipeArticle.addEventListener("submit", (e) => {
  if (!e.target.classList.contains("line-note-form")) return;
  e.preventDefault();
  const form = e.target;
  runOnce("addLineNote", form.querySelector('[type="submit"]'), async () => {
    const recipe = findRecipe(currentRoute().id);
    const { section, index } = state.openLine || {};
    if (!recipe || !section) return;
    const note_text = form.querySelector("textarea").value.trim();
    if (!note_text) {
      showMessage("Write something first.", true);
      return;
    }
    try {
      const res = await apiRequest("addNote", {
        recipe_id: recipe.recipe_id,
        author_name: state.userName,
        note_text,
        section,
        line_index: index,
        line_text: lineItems(recipe[section], LINE_SECTIONS[section].ordered)[index]
      });
      state.notes.push(res.note);
      state.lineAuthor = state.userName.trim().toLowerCase();
      rerenderCurrentRecipe();
    } catch (err) {
      showMessage(err.message, true);
    }
  });
});

// Picking someone in "Notes from" shows their notes on the open line.
el.recipeArticle.addEventListener("change", (e) => {
  if (e.target.id !== "margin-author") return;
  state.lineAuthor = e.target.value;
  state.editingNoteId = null;
  state.confirmDeleteNoteId = null;
  rerenderCurrentRecipe();
  document.getElementById("margin-author")?.focus();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && currentRoute().view === "recipe") closeOpenLine();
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
  showMessage("");
  showView("login");
});

el.search.addEventListener("input", () => {
  state.search = el.search.value;
  renderList();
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
