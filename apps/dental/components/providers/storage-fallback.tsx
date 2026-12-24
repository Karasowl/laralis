/**
 * With the cookies blocked, just reading the storage of the browser fails. The library of the session reads it
 * while it draws, so nothing of the app opened, not even the page where patients book.
 * What is kept here instead lasts until the page is closed.
 */
export const STORAGE_FALLBACK = `
['localStorage', 'sessionStorage'].forEach(function (name) {
  try {
    if (window[name]) return
  } catch (error) {}
  var kept = new Map()
  function Memory() {}
  Memory.prototype = {
    getItem: function (key) { return kept.has(String(key)) ? kept.get(String(key)) : null },
    setItem: function (key, value) { kept.set(String(key), String(value)) },
    removeItem: function (key) { kept.delete(String(key)) },
    clear: function () { kept.clear() },
    key: function (index) { return Array.from(kept.keys())[index] || null },
    get length() { return kept.size }
  }
  try {
    Object.defineProperty(window, name, { configurable: true, value: new Memory() })
  } catch (error) {}
})
`

/** It goes before everything else, so it is ready when React starts. */
export function StorageFallback() {
  return <script id="storage-fallback" dangerouslySetInnerHTML={{ __html: STORAGE_FALLBACK }} />
}
