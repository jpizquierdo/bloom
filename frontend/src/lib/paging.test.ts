import assert from "node:assert/strict"
import { test } from "node:test"

import { loadedItems, nextOffset, totalOf } from "./paging.ts"

// The brews and tastings logs load a page at a time; nextOffset decides whether "Load more"
// shows and where the next page starts.
const page = (items: number[], total: number) => ({ items, total })

test("nextOffset continues after the rows already loaded", () => {
  const pages = [page([1, 2], 5), page([3, 4], 5)]
  assert.equal(nextOffset(pages[1], pages), 4)
})

test("nextOffset stops once every row is loaded", () => {
  const pages = [page([1, 2], 3), page([3], 3)]
  assert.equal(nextOffset(pages[1], pages), undefined)
  assert.equal(nextOffset(page([], 0), [page([], 0)]), undefined, "empty log")
})

test("loadedItems and totalOf read across pages", () => {
  const data = { pages: [page([1, 2], 5), page([3], 5)] }
  assert.deepEqual(loadedItems(data), [1, 2, 3])
  assert.equal(totalOf(data), 5)
  assert.deepEqual(loadedItems(undefined), [])
  assert.equal(totalOf(undefined), 0)
})
