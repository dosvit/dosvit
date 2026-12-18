import type { ImagorConfig } from '@dosvit/storage/config'
import { createImagorUrl } from '@dosvit/storage/imagor'

/**
 * Search projection reads still hydrate complete feature aggregates. Keep the
 * rendered rich text identical to the API by resolving managed images through
 * the same public Imagor pipeline.
 */
export const createSearchImageUrlResolver =
  (
    config: ImagorConfig,
    municipalityId: string,
  ): ((objectId: string, objectKey: string, mediaType: string) => string) =>
  (_objectId, objectKey) =>
    createImagorUrl(config, municipalityId, objectKey, {
      width: 1_600,
      height: 0,
      mode: 'fit-in',
      format: 'webp',
      quality: 85,
    })
