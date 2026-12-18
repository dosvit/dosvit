import { rpcSucceededEvent } from '@dosvit/nuxt-orpc'

import { saveConfirmationFor } from '../platform/save-confirmation'

/*
 * Turns successful writes into a short confirmation. Toasts live in `<UApp>`,
 * above the page, so the one raised by a save survives the navigation back to
 * the list that usually follows it.
 */
export default defineNuxtPlugin(() => {
  const toast = useToast()

  window.addEventListener(rpcSucceededEvent, (event) => {
    const procedure = (event as CustomEvent<unknown>).detail
    const title =
      typeof procedure === 'string' ? saveConfirmationFor(procedure) : null
    if (!title) {
      return
    }

    // One save is often several calls — a record, then its order, then its
    // publication. Keyed by message, they collapse into one toast.
    toast.add({
      id: `save-confirmation:${title}`,
      title,
      color: 'success',
      icon: 'i-lucide-circle-check',
      duration: 3500,
    })
  })
})
