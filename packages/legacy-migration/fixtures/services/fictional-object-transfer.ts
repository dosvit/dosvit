const bytes = new TextEncoder().encode('fictional services template\n')

/** Dry-run-only adapter for the checked-in, non-personal Services fixture. */
export const createServicesObjectTransfer = () => ({
  reader: {
    read: async (source: {
      readonly storageArea: string
      readonly objectKey: string
    }) =>
      source.storageArea === 'fictional-services-fixture' &&
      source.objectKey === 'templates/fictional-template.txt'
        ? bytes
        : null,
  },
  copier: {
    inspect: async () => null,
    copy: async () => {
      throw new Error('Fictional Services adapter is dry-run only')
    },
    remove: async () => {
      throw new Error('Fictional Services adapter is dry-run only')
    },
  },
})
