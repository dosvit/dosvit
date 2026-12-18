import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  createPetitionsClientFacade,
  type PetitionsClientFacade,
  type PetitionsClientSource,
} from './petitions-client'

export type { PetitionsClientFacade } from './petitions-client'

export const usePetitionsClient = (): PetitionsClientFacade => {
  const source = useDosvitContractClient() as unknown as PetitionsClientSource
  return createPetitionsClientFacade(source)
}
