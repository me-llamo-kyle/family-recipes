#!/usr/bin/env node
// Uploads Code.gs to the test or real Apps Script project and updates its web app deployment,
// keeping the same URL. Replaces pasting into the editor and Deploy → Manage deployments by hand.
//
//   npm run deploy:test
//   npm run deploy:prod        (asks before touching the real recipe book; --yes skips the question)
//
// One-time setup (npx clasp login, script IDs) is in the README under "Deploying the backend".
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline/promises");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const CLASP = path.join(ROOT, "node_modules", ".bin", "clasp");
const ENVS = {
  test: { label: "test", urlConst: "TEST_API_URL" },
  prod: { label: "REAL", urlConst: "PROD_API_URL" }
};

function fail(message) {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", ...opts });
  if (result.status !== 0) fail(`${path.basename(cmd)} ${args.join(" ")} failed.`);
}

function output(cmd, args) {
  const result = spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : "";
}

// The deployment ID is the long code in the web app URL, so read it from app.js rather than
// keeping a second copy that could drift.
function deploymentIdFor(env) {
  const appJs = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");
  const match = appJs.match(new RegExp(`const ${env.urlConst} = "https://script\\.google\\.com/macros/s/([^/"]+)/exec"`));
  if (!match) fail(`Couldn't find the ${env.urlConst} web app URL in app.js.`);
  return match[1];
}

// appsscript.json holds the project's settings (time zone, "Execute as: Me", "Anyone" access).
// Before the first push, copy the real one down so pushing doesn't change any of them.
function pullManifest(scriptId) {
  // realpath: on macOS the temp folder sits behind a symlink (/var → /private/var), which clasp
  // refuses as a project folder.
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "recipe-book-manifest-")));
  try {
    fs.writeFileSync(path.join(tmp, ".clasp.json"), JSON.stringify({ scriptId }));
    run(CLASP, ["-P", tmp, "pull"], { cwd: tmp });
    fs.copyFileSync(path.join(tmp, "appsscript.json"), path.join(ROOT, "appsscript.json"));
    console.log("Saved the project's settings to appsscript.json (commit it).");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function main() {
  const env = ENVS[process.argv[2]];
  if (!env) fail("Usage: node scripts/deploy.js test|prod [--yes]");

  const projectFile = path.join(ROOT, `.clasp-${process.argv[2]}.json`);
  const { scriptId } = JSON.parse(fs.readFileSync(projectFile, "utf8"));
  if (!scriptId || scriptId.includes("PASTE_")) {
    fail(`Put the ${env.label} script's ID in ${path.basename(projectFile)} (Apps Script editor → Project Settings → Script ID).`);
  }
  if (!fs.existsSync(CLASP)) fail("clasp isn't installed. Run npm install first.");
  const deploymentId = deploymentIdFor(env);

  // Don't ship a backend that fails its own tests.
  run("npm", ["test", "--silent"]);

  if (!fs.existsSync(path.join(ROOT, "appsscript.json"))) pullManifest(scriptId);

  if (process.argv[2] === "prod" && !process.argv.includes("--yes")) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question("\nDeploy Code.gs to the REAL recipe book the family uses? (y/N) ");
    rl.close();
    if (!/^y(es)?$/i.test(answer.trim())) fail("Cancelled; nothing was deployed.");
  }

  const commit = output("git", ["describe", "--always", "--dirty"]) || "no git";
  const description = `${commit} (${new Date().toISOString().slice(0, 10)})`;

  console.log(`\nUploading Code.gs to the ${env.label} script…`);
  run(CLASP, ["-P", projectFile, "push"]);
  console.log(`\nUpdating the ${env.label} web app deployment (same URL)…`);
  run(CLASP, ["-P", projectFile, "redeploy", deploymentId, "-d", description]);
  console.log(`\n✔ The ${env.label} backend is running the new Code.gs (${description}).`);
}

main();
