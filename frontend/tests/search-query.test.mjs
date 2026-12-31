import { test } from "node:test";
import assert from "node:assert/strict";
import { readQuery, writeQuery, requestFor, invalidRange } from "../src/pages/search/query.ts";
import { appendPage } from "../src/pages/search/feed.ts";
import { describe, putChild, simpleGroup, simpleView } from "../src/pages/search/expression.ts";

test("quick match-any always applies exclusions to the whole result", () => {
  const create = { label: "Create", kind: "mod", value: "cf:328085", negated: true };
  const butchery = { label: "Butchery", kind: "mod", value: "cf:973620" };
  const blood = { label: "Blood Magic", kind: "mod", value: "cf:224791" };
  const group = simpleGroup({ terms: [create, butchery, blood], any: true });
  assert.deepEqual(group, { op: "and", children: [create, { op: "or", children: [butchery, blood] }] });
  assert.equal(describe(group), "без Create и (Butchery или Blood Magic)");
  assert.deepEqual(simpleGroup(simpleView(group)), group);
  assert.equal(simpleGroup({ any: false, terms: [] }), undefined);
  assert.deepEqual(simpleGroup({ any: true, terms: [create] }), { op: "and", children: [create] });
});

test("legacy local exclusions and negated groups stay in the group editor", () => {
  const a = { label: "A", kind: "tag", value: "1" };
  const b = { label: "B", kind: "tag", value: "2", negated: true };
  const group = { op: "or", children: [a, b] };
  assert.equal(simpleView(group), null);
  assert.equal(simpleView({ op: "and", negated: true, children: [a, b] }), null);
  assert.equal(simpleView({ op: "and", children: [group, b] }), null);
  assert.equal(describe({ ...group, negated: true }), "не (A или без B)");
});

test("adding and removing an alternative keeps the original query intact", () => {
  const [a, b, c] = ["Horror", "Magic", "Expert"].map((label) => ({ kind: "category", value: label, label }));
  const original = simpleGroup({ any: false, terms: [a, b] });
  const draft = { op: "or", children: [original] };
  const next = putChild(draft, 1, { op: "and", children: [c] });
  assert.equal(describe(next), "(Horror и Magic) или Expert");
  assert.deepEqual(putChild(next, 1), draft);
  assert.equal(draft.children.length, 1);
  assert.equal(simpleView(next), null);
  assert.deepEqual(readQuery(writeQuery({ catalog: "modpack", expression: next })).expression, next);
});

test("nested groups round-trip through the address bar, empty branches don't affect search", () => {
  const expression = {
    op: "and",
    children: [
      { kind: "mod", value: "cf:328085,mr:LNytGWDc", label: "Create", negated: true },
      {
        op: "or",
        children: [
          { kind: "category", value: "magic", label: "Magic" },
          { kind: "mod", value: "cf:224791", label: "Blood Magic" },
          { op: "and", negated: true, children: [] },
        ],
      },
    ],
  };
  const query = {
    catalog: "modpack",
    expression,
    providers: ["ftb", "curseforge"],
    loaders: ["forge"],
    versions: ["1.20.1"],
    updated_from: "2025-11-29",
    downloads_min: 0,
  };
  const parsed = readQuery(new URLSearchParams(writeQuery(query).toString()));
  assert.deepEqual(parsed, query);
  const sent = requestFor(parsed);
  assert.equal(sent.expression.children[1].children.length, 2);
  assert.equal(sent.expression.children[0].negated, true);
  assert.equal(expression.children[1].children.length, 3);
});

test("sales become relevance for a title, explicit online sorting wins", () => {
  const state = { catalog: "steam", currency: "KZT", price_max: 500.5, rating_min: 80 };
  assert.deepEqual(readQuery(writeQuery(state)), state);
  assert.equal(requestFor(state).sort, "popular");
  assert.equal(requestFor({ ...state, q: "Portal" }).sort, "relevance");
  assert.equal(requestFor({ ...state, sort: "online", q: "Portal" }).sort, "online");
  assert.equal(requestFor({ ...state, sort: "relevance", q: "  " }).sort, "popular");
});

test("malformed shared links and invalid ranges", () => {
  assert.deepEqual(readQuery(new URLSearchParams("catalog=steam&expression=%7B&providers=ftb")), {
    catalog: "steam",
  });
  assert.ok(invalidRange({ rating_min: 101 }));
  assert.ok(invalidRange({ mods_min: 50, mods_max: 12 }));
  assert.ok(invalidRange({ released_from: "2026-05-01", released_to: "2026-01-02" }));
  assert.equal(invalidRange({ price_min: 0, price_max: 0 }), undefined);
});

test("downloads merge across cursor boundaries, including a locally empty batch", () => {
  const cards = (values) => values.map((n) => ({ url: String(n), modpack_downloads: n }));
  const empty = { cards: [], failed: {}, warnings: [] };
  const page = (values, offsets, boundaries) => ({
    items: cards(values),
    failed: {},
    warnings: [],
    offsets,
    boundaries,
  });
  let feed = appendPage(empty, page([100, 25, 82, 5], { a: 2, b: 2 }, { a: 82, b: 5 }), "downloads");
  assert.deepEqual(feed.cards, cards([100, 82]));
  assert.deepEqual(feed.offsets, { a: 2 });
  feed = appendPage(feed, page([], { a: 4 }, { a: 15 }), "downloads");
  assert.deepEqual(feed.cards, cards([100, 82, 25]));
  feed = appendPage(feed, page([10, 4], {}, {}), "downloads");
  assert.deepEqual(feed.offsets, { b: 2 });
  feed = appendPage(feed, page([4, 3], {}, {}), "downloads");
  assert.deepEqual(feed.cards, cards([100, 82, 25, 10, 5, 4, 3]));
  assert.deepEqual(feed.offsets, {});
});
