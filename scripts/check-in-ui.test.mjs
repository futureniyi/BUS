// Local component-state and SSR regressions; no browser, credentials or API calls.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const root = new URL("../", import.meta.url);
const saved = {
  id: "synthetic-check-in", user_id: "synthetic-user", emotion: "Happy",
  note: "Synthetic saved note", created_at: "2026-11-30T12:00:00.000Z",
};
const initial = { initialLatest: null, loadError: null, latestSnapshotId: "read-1" };

function loadModule(path, mocks, cache = new Map()) {
  if (cache.has(path)) return cache.get(path).exports;
  const filename = fileURLToPath(new URL(path, root));
  const output = ts.transpileModule(readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const loaded = { exports: {} };
  cache.set(path, loaded);
  const localRequire = name => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name.startsWith("@/lib/check-ins/")) return loadModule(`${name.slice(2)}.ts`, mocks, cache);
    if (name === "@/app/check-in/check-in-form") return loadModule("app/check-in/check-in-form.tsx", mocks, cache);
    return require(name);
  };
  new Function("exports", "require", "module", output)(loaded.exports, localRequire, loaded);
  return loaded.exports;
}

function elements(node) {
  if (node === null || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(elements);
  return [node, ...elements(node.props?.children)];
}
const findClass = (tree, name) => elements(tree).find(node => node.props?.className === name);
const findType = (tree, type) => elements(tree).find(node => node.type === type);

function harness(save = async () => ({ ok: true, checkIn: saved })) {
  // Model hook persistence across prop updates without mounting or installing a
  // DOM library. JSX and render logic come from the actual component source.
  const states = [];
  let cursor = 0;
  let refreshes = 0;
  const mocks = {
    react: {
      useState(value) {
        const index = cursor++;
        if (!(index in states)) states[index] = value;
        return [states[index], next => { states[index] = typeof next === "function" ? next(states[index]) : next; }];
      },
      useSyncExternalStore: () => "UTC",
    },
    "next/navigation": { useRouter: () => ({ refresh() { refreshes++; } }) },
    "next/link": { default: "a" },
    "@/app/check-in/actions": { saveCheckIn: save },
  };
  const { CheckInForm } = loadModule("app/check-in/check-in-form.tsx", mocks);
  return {
    render(props = initial) { cursor = 0; return CheckInForm(props); },
    refreshCount: () => refreshes,
  };
}

function fillDraft(h, props = initial) {
  const tree = h.render(props);
  elements(tree).find(node => node.type === "input" && node.props.value === "Happy").props.onChange();
  findType(tree, "textarea").props.onChange({ target: { value: "Synthetic draft" } });
  return h.render(props);
}

test("confirmed save is displayed immediately before any new server snapshot", async () => {
  const h = harness();
  const draft = fillDraft(h);
  await findType(draft, "form").props.onSubmit({ preventDefault() {} });
  const tree = h.render();
  assert.equal(findClass(tree, "latest-emotion").props.children, "Happy");
  assert.equal(findType(tree, "textarea").props.value, "");
  assert.equal(h.refreshCount(), 1);
});

test("a successful empty server snapshot clears the old local saved record without clearing a new draft", async () => {
  const h = harness();
  await findType(fillDraft(h), "form").props.onSubmit({ preventDefault() {} });
  fillDraft(h); // Another unsaved draft after the first successful save.
  const tree = h.render({ ...initial, latestSnapshotId: "read-2" });
  assert(findClass(tree, "latest-check-in-empty"));
  assert.equal(findClass(tree, "latest-emotion"), undefined);
  assert.equal(findType(tree, "textarea").props.value, "Synthetic draft");
  assert(elements(tree).find(node => node.type === "input" && node.props.value === "Happy").props.checked);
});

test("new server data is authoritative even with equal timestamps, then can become empty", async () => {
  const h = harness();
  await findType(fillDraft(h), "form").props.onSubmit({ preventDefault() {} });
  const updated = { ...saved, emotion: "Calm", note: "Updated on server" };
  const tree = h.render({ initialLatest: updated, loadError: null, latestSnapshotId: "read-2" });
  assert.equal(findClass(tree, "latest-emotion").props.children, "Calm");
  assert(findClass(h.render({ ...initial, latestSnapshotId: "read-3" }), "latest-check-in-empty"));
});

test("a refreshed load error replaces the old local record, and a subsequent empty success clears the error", async () => {
  const h = harness();
  await findType(fillDraft(h), "form").props.onSubmit({ preventDefault() {} });
  const tree = h.render({ ...initial, latestSnapshotId: "read-2", loadError: { code: "LOAD_FAILED", message: "Retry loading" } });
  assert(findClass(tree, "latest-check-in-error"));
  assert.equal(findClass(tree, "latest-emotion"), undefined);
  const recovered = h.render({ ...initial, latestSnapshotId: "read-3" });
  assert(findClass(recovered, "latest-check-in-empty"));
  assert.equal(findClass(recovered, "latest-check-in-error"), undefined);
});

test("a late save response does not overwrite a server snapshot already received", async () => {
  let resolve;
  const h = harness(() => new Promise(done => { resolve = done; }));
  const pending = findType(fillDraft(h), "form").props.onSubmit({ preventDefault() {} });
  const refreshed = { ...initial, latestSnapshotId: "read-2" };
  h.render(refreshed);
  resolve({ ok: true, checkIn: saved });
  await pending;
  assert(findClass(h.render(refreshed), "latest-check-in-empty"));
});

test("save controls remain disabled while pending and failures retain the draft", async () => {
  let reject;
  const h = harness(() => new Promise((resolve, fail) => { reject = fail; }));
  const pending = findType(fillDraft(h), "form").props.onSubmit({ preventDefault() {} });
  const tree = h.render();
  for (const type of ["fieldset", "textarea", "button"]) assert.equal(findType(tree, type).props.disabled, true);
  reject(new Error("Synthetic transport failure"));
  await pending;
  const failed = h.render();
  for (const type of ["fieldset", "textarea", "button"]) assert.equal(findType(failed, type).props.disabled, false);
  assert.equal(findType(failed, "textarea").props.value, "Synthetic draft");
  assert.equal(findClass(failed, "check-in-feedback"), undefined);
});

test("server page gives each read a distinct snapshot ID, even for empty history", async () => {
  const mocks = {
    "@/lib/auth/require-user": { requireUser: async () => ({ email: "synthetic@example.invalid" }) },
    "@/lib/check-ins/server": { getLatestCheckIn: async () => null },
    "@/app/check-in/check-in-form": { CheckInForm: "test-form" },
    "@/app/components/app-shell": { AppShell: "test-shell" },
  };
  const { default: Page } = loadModule("app/check-in/page.tsx", mocks);
  const first = findType(await Page(), "test-form").props;
  const second = findType(await Page(), "test-form").props;
  assert.equal(first.initialLatest, null);
  assert.equal(second.initialLatest, null);
  assert.equal(typeof first.latestSnapshotId, "string");
  assert.notEqual(first.latestSnapshotId, second.latestSnapshotId);
});

test("initial SSR date text stays deterministic across server timezones", () => {
  const mocks = {
    "next/navigation": { useRouter: () => ({ refresh() {} }) },
    "next/link": { default: "a" },
    "@/app/check-in/actions": { saveCheckIn() { throw new Error("No API calls permitted"); } },
  };
  const { CheckInForm } = loadModule("app/check-in/check-in-form.tsx", mocks);
  const originalTZ = process.env.TZ;
  try {
    const outputs = ["UTC", "Africa/Lagos"].map(zone => {
      process.env.TZ = zone;
      const html = renderToStaticMarkup(React.createElement(CheckInForm, { ...initial, initialLatest: saved }));
      return html.match(/<time[^>]*>(.*?)<\/time>/)[1];
    });
    assert.equal(outputs[0], outputs[1]);
    assert.match(outputs[0], /12:00/);
  } finally {
    if (originalTZ === undefined) delete process.env.TZ;
    else process.env.TZ = originalTZ;
  }
});
