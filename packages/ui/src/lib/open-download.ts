/**
 * Opens a file whose URL is only known after an asynchronous request — a
 * short-lived signed download link — in a new tab, leaving the page the
 * visitor was reading where it was.
 *
 * The tab is opened before the request, not after it. Browsers let a page open
 * a window only while the click that asked for it is still being handled;
 * Safari counts a `window.open` after an `await` as an unsolicited popup and
 * blocks it. An empty tab opened inside the click and pointed at the file once
 * the URL arrives works everywhere.
 *
 * If the browser refuses even that, the file opens in the current tab, as it
 * did before — a download that navigates away beats one that silently fails.
 */
export async function openDownloadInNewTab(
  resolveUrl: () => Promise<string>,
): Promise<void> {
  const tab = window.open('', '_blank')

  let url: string
  try {
    url = await resolveUrl()
  } catch (error) {
    tab?.close()
    throw error
  }

  if (!tab) {
    window.location.assign(url)
    return
  }

  // The file's origin has no business scripting the page that opened it.
  tab.opener = null
  tab.location.replace(url)
}
