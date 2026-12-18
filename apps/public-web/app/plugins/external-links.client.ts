/*
 * Links to other sites that appear inside editorial copy open in a new tab.
 *
 * Rich-text bodies are rendered to HTML when they are saved, and some arrived
 * already rendered from the legacy platform, so the markup a page receives
 * cannot be relied on to carry a `target`. Deciding at the moment of the click
 * covers every prose surface — news, pages, events, documents — whatever wrote
 * its HTML and whenever.
 *
 * Only `.dv-prose` is in scope. Navigation, cards and buttons are the site's
 * own chrome and choose their behaviour explicitly; a link an editor wrote is
 * the one place a visitor can be sent off the site without meaning to leave.
 */
export default defineNuxtPlugin(() => {
  document.addEventListener('click', (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return
    }

    const anchor =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>('.dv-prose a[href]')
        : null
    if (!anchor || anchor.target) {
      return
    }

    const url = new URL(anchor.href, window.location.href)
    if (
      (url.protocol !== 'http:' && url.protocol !== 'https:') ||
      url.origin === window.location.origin
    ) {
      return
    }

    // Read by the browser when it performs the default action, which has not
    // happened yet: this changes where the click goes without cancelling it.
    anchor.target = '_blank'
    anchor.rel = 'noopener noreferrer'
  })
})
