const { test, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { loadApp, RAW_APP_JS } = require("./helpers");

// file:// previews (hostname "") are also treated as local, but jsdom can't test them:
// it blocks localStorage on file:// pages, which real browsers allow.
const LOCAL_URLS = ["http://localhost:8000/", "http://127.0.0.1:8000/"];
const HOSTED_URL = "https://example.github.io/recipe-book/";

let apps = [];
afterEach(() => {
  apps.forEach((a) => a.close());
  apps = [];
});

async function open(url, opts = {}) {
  const app = await loadApp({ url, ...opts });
  apps.push(app);
  return app;
}

const configured = (name) => {
  const value = RAW_APP_JS.match(new RegExp(`const ${name} = "([^"]*)"`))[1];
  return value.includes("PASTE_YOUR") ? null : value;
};

test("the real and test backends are different web apps", () => {
  const prod = configured("PROD_API_URL");
  const testUrl = configured("TEST_API_URL");
  if (prod && testUrl) assert.notEqual(prod, testUrl, "TEST_API_URL must not be the real backend");
  for (const url of [prod, testUrl].filter(Boolean)) {
    assert.match(url, /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/);
  }
});

test("the hosted site uses the real backend and shows no test badge", async () => {
  const hosted = await open(HOSTED_URL);
  assert.ok(hosted.calls.length > 0);
  assert.match(hosted.calls[0].apiUrl, /FAKE_PROD|^https:\/\/script\.google\.com\//);
  assert.doesNotMatch(hosted.calls[0].apiUrl, /FAKE_TEST/);
  assert.ok(hosted.$("#env-badge").classList.contains("hidden"));
});

for (const url of LOCAL_URLS) {
  test(`a local preview at ${url} never talks to the real backend`, async () => {
    const local = await open(url);
    assert.ok(!local.$("#env-badge").classList.contains("hidden"));
    assert.ok(local.calls.length > 0);
    assert.ok(local.calls.every((c) => !/FAKE_PROD/.test(c.apiUrl)), "local preview sent a request to PROD_API_URL");
    const prod = configured("PROD_API_URL");
    if (prod) assert.ok(local.calls.every((c) => c.apiUrl !== prod));
  });
}

test("an unconfigured backend URL is explained instead of failing silently", async () => {
  if (configured("TEST_API_URL")) return;
  const local = await open(LOCAL_URLS[0], { rawConfig: true });
  assert.equal(local.calls.length, 0);
  assert.match(local.message(), /TEST_API_URL/);
});
