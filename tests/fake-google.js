// Runs Code.gs in Node with minimal stand-ins for the Apps Script services it uses
// (SpreadsheetApp, ContentService, LockService, PropertiesService, Utilities, Logger, UrlFetchApp).
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");

const CODE = fs.readFileSync(path.join(__dirname, "..", "Code.gs"), "utf8");

// A sheet is a 2D array of rows; row 0 is the header. getValues() pads rows to the widest one,
// like the real getDataRange(). Ranges written with setNumberFormat("@") are recorded in
// `textRows`, so tests can check that writes are stored as plain text.
function createSheet(rows) {
  const textRows = new Set();
  const width = () => Math.max(...rows.map((r) => r.length));
  const pad = (r) => [...r, ...Array(width() - r.length).fill("")];
  const ensure = (rowIdx, colIdx) => {
    while (rows.length <= rowIdx) rows.push([]);
    while (rows[rowIdx].length <= colIdx) rows[rowIdx].push("");
  };
  const sheet = {
    rows,
    textRows,
    frozenRows: 0,
    getDataRange: () => ({ getValues: () => rows.map((r) => pad(r)) }),
    getLastRow: () => rows.length,
    deleteRow: (n) => rows.splice(n - 1, 1),
    setFrozenRows: (n) => {
      sheet.frozenRows = n;
    },
    getRange: (row, col, numRows = 1) => {
      const range = {
        setNumberFormat: (format) => {
          if (format === "@") for (let i = 0; i < numRows; i++) textRows.add(row + i);
          return range;
        },
        setValue: (v) => {
          ensure(row - 1, col - 1);
          rows[row - 1][col - 1] = v;
          return range;
        },
        setValues: (grid) => {
          grid.forEach((r, i) =>
            r.forEach((v, j) => {
              ensure(row - 1 + i, col - 1 + j);
              rows[row - 1 + i][col - 1 + j] = v;
            })
          );
          return range;
        }
      };
      return range;
    }
  };
  return sheet;
}

/**
 * @param {object} opts
 * @param {object} opts.sheets  { SheetName: [[header...], [row...], ...] }
 * @param {object} [opts.properties]  script properties, e.g. { ACCESS_KEY: "pw" }
 * @param {object} [opts.pages]  what UrlFetchApp returns per URL: { url: { code, body } };
 *   unknown URLs throw, like a DNS failure
 */
function loadBackend({ sheets, properties = {}, pages = {} }) {
  const sheetObjs = Object.fromEntries(Object.entries(sheets).map(([name, rows]) => [name, createSheet(rows)]));
  const fetched = [];
  const logs = [];

  const context = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (n) => sheetObjs[n] || null,
        insertSheet: (n) => (sheetObjs[n] = createSheet([]))
      })
    },
    ContentService: {
      MimeType: { JSON: "json", TEXT: "text" },
      createTextOutput: (content) => ({ setMimeType: () => ({ content }) })
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => properties[k] ?? null }) },
    Utilities: { getUuid: () => crypto.randomUUID() },
    Logger: { log: (message) => logs.push(String(message)) },
    UrlFetchApp: {
      fetch: (url, options) => {
        fetched.push({ url, options });
        const page = pages[url];
        if (!page) throw new Error(`DNS error: ${url}`);
        return { getResponseCode: () => page.code ?? 200, getContentText: () => page.body ?? "" };
      }
    }
  };
  vm.createContext(context);
  vm.runInContext(CODE, context);

  return {
    sheets: sheetObjs,
    fetched,
    // What Code.gs wrote with Logger.log.
    logs,
    // Top-level functions from Code.gs, e.g. parseRecipePage, for testing them directly.
    fn: context,
    post(payload) {
      const out = context.doPost({ postData: { contents: JSON.stringify(payload) } });
      return JSON.parse(out.content);
    }
  };
}

module.exports = { loadBackend };
