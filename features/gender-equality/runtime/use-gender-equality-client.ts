import { useDosvitContractClient } from '@dosvit/nuxt-orpc'

import {
  createGenderEqualityClientFacade,
  type GenderEqualityClientSource,
} from './gender-equality-client'

export const useGenderEqualityClient = () =>
  createGenderEqualityClientFacade(
    useDosvitContractClient() as unknown as GenderEqualityClientSource,
  )
