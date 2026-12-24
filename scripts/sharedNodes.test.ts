import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import test, { after, before, beforeEach } from "node:test";
import { applySharedNode, matchNodes, type LibraryNode } from "../src/engine/sharedNodes";
import { conceptToGroup, deleteConceptFromBundle, dissolveGroup, updateEntityDefinitionInBundle, updateEntityNameInBundle } from "../src/engine/mutations";
import type { DatasetBundle } from "../src/schema";
import { createStorageMiddleware } from "../vite-plugin-kg-storage";

let dir = "";
let server: http.Server;
let base = "";
const previousDir = process.env.KG_DATA_DIR;

function map(slug: string, names: string[]): DatasetBundle {
  return {
    subject: { schemaVersion: 1, slug, title: `Map ${slug}`, scope: "Test", omissions: [], learningGoals: ["Test"], groups: [
      { id: "parent", name: "Parent", color: "#54c8ed", definition: "About the parent", notes: [{ text: "Parent note" }] },
    ] },
    concepts: { concepts: names.map((name, i) => ({
      id: `n${i}`, name, aliases: [], groupId: "parent", definition: `${name} on ${slug}`,
      qa: [], notes: [], sources: [], attachments: [], parentTags: [],
    })) },
    relationships: { relationships: [] },
    taxonomy: { categories: [] },
  };
}

async function call(method: string, url: string, body?: unknown) {
  const res = await fetch(base + url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}
const load = async (slug: string): Promise<DatasetBundle> => (await call("GET", `/api/graphs/${slug}`)).body.bundle;
const save = (bundle: DatasetBundle, sharedBase?: unknown) =>
  call("PUT", `/api/graphs/${bundle.subject.slug}`, { ...bundle, sharedBase });
const node = (bundle: DatasetBundle, id: string) => bundle.concepts.concepts.find((c) => c.id === id)!;

/** Reuse a node of map a as node `id` on map b, as the app does. */
async function reuse(from: string, id = "n0") {
  const { body } = await call("POST", "/api/nodes/link", { slug: "a", id: from });
  const res = await save(applySharedNode(await load("b"), id, body.sharedId, body.content));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return body;
}

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "kg-shared-"));
  process.env.KG_DATA_DIR = dir;
  const middleware = createStorageMiddleware(path.join(dir, "no-demo"));
  server = http.createServer((req, res) => middleware(req as never, res, () => res.end()));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  server.close();
  if (previousDir === undefined) delete process.env.KG_DATA_DIR;
  else process.env.KG_DATA_DIR = previousDir;
  await fs.rm(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  await fs.rm(path.join(dir, "graphs"), { recursive: true, force: true });
  assert.equal((await save(map("a", ["Attention", "Tokens"]))).status, 200);
  assert.equal((await save(map("b", ["New node", "Loss"]))).status, 200);
});

test("suggestions start with the typed text, ignore capitals and skip this map", async () => {
  const library: LibraryNode[] = (await call("GET", "/api/nodes")).body.nodes;
  assert.ok(!library.some((n) => n.name === "New node"));
  const here = { slug: "b", takenNames: ["Loss"] };
  assert.deepEqual(matchNodes(library, "ATT", here).map((n) => n.name), ["Attention"]);
  assert.deepEqual(matchNodes(library, " par", here).map((n) => n.places[0].slug), ["a"]);
  assert.deepEqual(matchNodes(library, "tention", here), []);
  assert.deepEqual(matchNodes(library, "", here), []);
  assert.deepEqual(matchNodes(library, "att", { slug: "b", takenNames: ["attention"] }), []);
});

test("an edit on either map reaches the other, and a node on two maps is listed once", async () => {
  await reuse("n0");
  assert.equal(node(await load("b"), "n0").definition, "Attention on a");
  await save(updateEntityDefinitionInBundle(await load("b"), "n0", "Changed on b"));
  assert.equal(node(await load("a"), "n0").definition, "Changed on b");
  await save(updateEntityNameInBundle(await load("a"), "n0", "Self-attention"));
  assert.equal(node(await load("b"), "n0").name, "Self-attention");
  const library: LibraryNode[] = (await call("GET", "/api/nodes")).body.nodes;
  assert.deepEqual(library.find((n) => n.name === "Self-attention")!.places.map((p) => p.slug), ["a", "b"]);
});

test("a reused parent arrives as a single child node and stays linked when either changes kind", async () => {
  const { sharedId } = await reuse("parent");
  let b = await load("b");
  assert.equal(node(b, "n0").name, "Parent");
  assert.deepEqual(node(b, "n0").notes, [{ text: "Parent note" }]);
  assert.equal(b.concepts.concepts.length, 2);
  assert.equal(b.subject.groups.length, 1);

  b = conceptToGroup(b, "n0");
  assert.equal(b.subject.groups[0].subgroups![0].sharedId, sharedId);
  await save(updateEntityDefinitionInBundle(dissolveGroup(b, "n0", true), "n0", "New text"));
  assert.equal((await load("a")).subject.groups[0].definition, "New text");
  assert.equal((await load("a")).subject.groups[0].color, "#54c8ed");
});

test("deleting a reused node leaves it on the other map", async () => {
  await reuse("n0");
  await save(deleteConceptFromBundle(await load("a"), "n0"));
  assert.equal(node(await load("b"), "n0").name, "Attention");
});

test("a map left open in another window does not undo newer edits", async () => {
  const { sharedId, content } = await reuse("n0");
  const opened = await load("a");
  await save(updateEntityDefinitionInBundle(await load("b"), "n0", "Newer"));
  const stale = structuredClone(opened);
  node(stale, "n0").aliases = ["QKV"];
  await save(stale, { [sharedId]: content });
  for (const slug of ["a", "b"]) {
    assert.equal(node(await load(slug), "n0").definition, "Newer");
    assert.deepEqual(node(await load(slug), "n0").aliases, ["QKV"]);
  }
});

test("a map opened before its node was reused keeps the link when it saves", async () => {
  const opened = await load("a");
  await reuse("n0");
  await save(updateEntityDefinitionInBundle(opened, "n0", "From the older window"));
  assert.equal(node(await load("b"), "n0").definition, "From the older window");
});

test("a rename that clashes on the other map is refused and changes neither", async () => {
  await reuse("n0");
  const res = await save(updateEntityNameInBundle(await load("a"), "n0", "Loss"));
  assert.equal(res.status, 400);
  assert.match(res.body.issues.join(), /also on "Map b".*already has another node/);
  assert.equal(node(await load("a"), "n0").name, "Attention");
  assert.equal(node(await load("b"), "n0").name, "Attention");
});

test("attachments and tags come along", async () => {
  const files = path.join(dir, "graphs", "a", "attachments");
  await fs.mkdir(files, { recursive: true });
  await fs.writeFile(path.join(files, "pic.png"), "image");
  const a = await load("a");
  node(a, "n0").attachments = [{ id: "pic", filename: "pic.png", mimeType: "image/png" }];
  node(a, "n0").parentTags = ["models"];
  a.taxonomy.categories.push({ id: "models", parents: [] });
  assert.equal((await save(a)).status, 200);
  await reuse("n0");
  assert.equal(await fs.readFile(path.join(dir, "graphs", "b", "attachments", "pic.png"), "utf8"), "image");
  assert.deepEqual((await load("b")).taxonomy.categories.map((c) => c.id), ["models"]);
});

test("a cloned map is independent", async () => {
  await reuse("n0");
  const { body } = await call("POST", "/api/graphs/a/clone", {});
  await save(updateEntityDefinitionInBundle(await load(body.slug), "n0", "Clone only"));
  assert.equal(node(await load("a"), "n0").definition, "Attention on a");
});

test("a new map can start with nodes from other maps", async () => {
  const res = await call("POST", "/api/graphs", {
    title: "Third", firstGroupName: "Parent", firstGroupRef: { slug: "a", id: "parent" },
    firstConceptName: "Attention", firstConceptRef: { slug: "a", id: "n0" },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const third = await load("third");
  assert.equal(third.subject.groups[0].definition, "About the parent");
  assert.equal(third.concepts.concepts[0].sharedId, node(await load("a"), "n0").sharedId);
});
