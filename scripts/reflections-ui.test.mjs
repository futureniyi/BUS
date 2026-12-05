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
    if (name.startsWith("@/lib/reflections/")) return loadModule(`${name.slice(2)}.ts`, mocks, cache);
    if (name.endsWith(".module.css")) return { default: new Proxy({}, { get: (_, key) => key }) };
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

const find = (tree, type) => elements(tree).find(node => node.type === type);
function harness(save) {
  const states = []; let cursor = 0, refreshes = 0;
  const mocks = {
    react: { useState(value) { const index = cursor++; if (!(index in states)) states[index] = value; return [states[index], next => { states[index] = typeof next === "function" ? next(states[index]) : next; }]; } },
    "next/navigation": { useRouter: () => ({ refresh() { refreshes++; } }) },
    "next/link": { default: "a" },
    "@/app/reflections/actions": { saveReflection: save },
  };
  const { ReflectionForm } = loadModule("app/reflections/reflection-form.tsx", mocks);
  return { render() { cursor = 0; return ReflectionForm(); }, refreshes: () => refreshes };
}
function fill(h) {
  for (const node of elements(h.render()).filter(node => node.type === "textarea")) node.props.onChange({ target: { value: `Draft ${node.props.name}` } });
  return h.render();
}
test("guided form shows five prompts, three required; invalid submissions stay local", async () => {
  let calls = 0; const h = harness(async () => { calls++; });
  const fields = elements(h.render()).filter(node => node.type === "textarea");
  assert.equal(fields.length, 5); assert.equal(fields.filter(node => node.props.required).length, 3);
  await find(h.render(), "form").props.onSubmit({ preventDefault() {} });
  assert.equal(calls, 0); assert(find(h.render(), "div").props);
  assert(elements(h.render()).some(node => node.props?.role === "alert"));
});
test("successful save clears answers, links saved entry and supports refresh recovery", async () => {
  const h = harness(async () => ({ ok: true, reflection: { id: "synthetic-id" }, refreshRequired: true }));
  await find(fill(h), "form").props.onSubmit({ preventDefault() {} });
  assert.equal(find(h.render(), "textarea").props.value, "");
  assert(elements(h.render()).some(node => node.props?.href === "/reflections/synthetic-id"));
  assert.equal(h.refreshes(), 1);
});
test("pending form is disabled; rejected transport preserves every draft answer", async () => {
  let reject; const h = harness(() => new Promise((resolve, fail) => { reject = fail; }));
  const pending = find(fill(h), "form").props.onSubmit({ preventDefault() {} });
  assert.equal(find(h.render(), "fieldset").props.disabled, true);
  reject(Error("PRIVATE_DETAIL")); await pending;
  for (const node of elements(h.render()).filter(node => node.type === "textarea")) assert.equal(node.props.value, `Draft ${node.props.name}`);
  assert.equal(find(h.render(), "fieldset").props.disabled, false);
  assert(!JSON.stringify(h.render()).includes("PRIVATE_DETAIL"));
});
test("server validation failure preserves draft and offers sign-in recovery", async () => {
  const h = harness(async () => ({ ok: false, error: { code: "AUTH_REQUIRED", message: "Sign in again" } }));
  await find(fill(h), "form").props.onSubmit({ preventDefault() {} });
  assert.equal(find(h.render(), "textarea").props.value, "Draft situation");
  assert(elements(h.render()).some(node => node.props?.href === "/login?next=%2Freflections"));
});
test("saved dates render consistently across server timezones", () => {
  const { ReflectionDate } = loadModule("app/reflections/reflection-date.tsx", {});
  const old = process.env.TZ;
  try {
    const html = ["UTC", "Africa/Lagos"].map(zone => { process.env.TZ = zone; return renderToStaticMarkup(React.createElement(ReflectionDate, { value: "2026-12-05T12:00:00Z" })); });
    assert.equal(html[0], html[1]); assert.match(html[0], /UTC/);
  } finally { if (old === undefined) delete process.env.TZ; else process.env.TZ = old; }
});
