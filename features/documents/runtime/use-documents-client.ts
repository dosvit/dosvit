import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  createDocumentsClientFacade,
  type DocumentsClientFacade,
} from './documents-client'

export type { DocumentsClientFacade } from './documents-client'

/**
 * Vue must not probe oRPC's dynamic proxy for serialization properties.
 */
export function useDocumentsClient(): DocumentsClientFacade {
  return createDocumentsClientFacade(useDosvitContractClient())
}
