import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const readPage = (name: string): string =>
  readFileSync(new URL(`./runtime/app/pages/${name}`, import.meta.url), 'utf8')

describe('Broadcast cover views', () => {
  it('renders responsive, accessible public cards and detail metadata', () => {
    const index = readPage('PublicBroadcastsIndexPage.vue')
    const detail = readPage('PublicBroadcastDetailPage.vue')

    expect(index).toContain('v-if="video.cover?.imageUrl"')
    expect(index).toContain(':alt="`Обкладинка трансляції')
    expect(index).toContain('loading="lazy"')
    expect(index).toContain('object-fit: cover')
    expect(detail).toContain("property: 'og:image'")
    expect(detail).toContain("name: 'twitter:card'")
    expect(detail).toContain('class="broadcast-detail__cover"')
    expect(detail).toContain('aspect-ratio: 16 / 9')
  })

  it('keeps upload, preview, removal, and optimistic save in the admin UI', () => {
    const form = readPage('AdminBroadcastFormPage.vue')
    const list = readPage('AdminBroadcastsListPage.vue')

    expect(form).toContain('await client.uploadObject(file)')
    expect(form).toContain('draft.coverObjectId = object.id')
    expect(form).toContain('@click="removeCover"')
    expect(form).toContain('expectedUpdatedAt: initialVideo.updatedAt')
    expect(form).toContain('class="cover-editor"')
    expect(list).toContain('v-if="video.cover?.imageUrl"')
    expect(list).toContain('class="broadcasts-admin__identity"')
  })
})
