import { defineNuxtPlugin } from 'nuxt/app'

import { configureUkrainianValidation } from '../validation/configure-ukrainian-validation'

export default defineNuxtPlugin(() => {
  configureUkrainianValidation()
})
