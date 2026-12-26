import { test } from "node:test";
import assert from "node:assert/strict";
import { itemAt, nextPage, PAGE_SIZE, storePage, visiblePages } from "../src/lib/item-window.ts";

function batch(page, total = 10000) {
  const offset = (page - 1) * PAGE_SIZE;
  const items = Array.from({ length: Math.min(PAGE_SIZE, total - offset) }, (_, i) => ({ id: offset + i }));
  return { page, items, page_size: PAGE_SIZE, total };
}

test("jumping to the last row skips intermediate pages", () => {
  const first = storePage(undefined, "a", 0, batch(1));
  const range = visiblePages(9997, 9999);
  const requested = nextPage(first, range);
  assert.equal(requested, 834);
  const last = storePage(first, "a", 0, batch(requested), range);
  assert.equal(nextPage(last, range), null);
  assert.equal(itemAt(last, 9999).id, 9999);
  assert.equal(itemAt(last, 0), undefined);
  assert.equal(nextPage(last, visiblePages(0, 4)), 1);
});

test("a divider on the first row of a batch has access to the preceding item", () => {
  const range = visiblePages(12, 16);
  const data = storePage(undefined, "a", 0, batch(2), range);
  assert.equal(nextPage(data, range), 1);
  const loaded = storePage(data, "a", 0, batch(1), range);
  assert.equal(itemAt(loaded, 11).id, 11);
  assert.equal(itemAt(loaded, 12).id, 12);
  assert.equal(nextPage(loaded, range), null);
});

test("the cache remains bounded and resets on filters, reloads or changed totals", () => {
  let data;
  for (let page = 1; page <= 100; page++) {
    data = storePage(data, "a", 0, batch(page));
    assert.ok(data.pages.size <= 3);
  }
  assert.equal(nextPage(data, visiblePages(1180, 1184)), null);
  for (const [path, revision, total] of [
    ["b", 0, 10000],
    ["a", 1, 10000],
    ["a", 0, 9999],
  ]) {
    assert.equal(storePage(data, path, revision, batch(99, total)).pages.size, 1);
  }
});

test("deleting the last batch or emptying a list converges without a reload loop", () => {
  const range = visiblePages(26, 27);
  let data = storePage(undefined, "a", 1, batch(3, 24), range);
  assert.equal(nextPage(data, range), 2);
  data = storePage(data, "a", 1, batch(2, 24), range);
  assert.equal(nextPage(data, range), null);
  data = storePage(data, "a", 2, batch(1, 0), range);
  assert.equal(nextPage(data, range), null);
});
