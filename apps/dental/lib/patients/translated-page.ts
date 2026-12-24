/**
 * For the tests. It does to the page what the browser does when it translates it: each text is
 * taken out and another element is put in its place. React then fails if it has to move or remove
 * a loose text, or to put something next to it, and the whole screen goes away.
 */
export function translatePage(): () => void {
  const translate = (root: Node) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const texts: Node[] = []
    while (walker.nextNode()) texts.push(walker.currentNode)
    texts.forEach((text) => {
      const parent = text.parentElement
      if (!parent || !text.nodeValue?.trim() || parent.closest('font, textarea, style')) return
      const translated = document.createElement('font')
      translated.textContent = text.nodeValue
      parent.replaceChild(translated, text)
    })
  }

  translate(document.body)
  const observer = new MutationObserver((changes) => changes.forEach(({ target }) => translate(target)))
  observer.observe(document.body, { childList: true, subtree: true })
  return () => observer.disconnect()
}
