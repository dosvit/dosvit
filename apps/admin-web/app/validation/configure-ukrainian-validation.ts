import { z } from 'zod'

export const configureUkrainianValidation = (): void => {
  z.config(z.locales.uk())
}
