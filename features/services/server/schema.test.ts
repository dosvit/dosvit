import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import {
  citizenServiceDocumentLinks,
  citizenServiceKind,
  citizenServiceProviderLinks,
  citizenServiceRates,
  citizenServiceState,
  citizenServices,
  citizenServiceTemplates,
  serviceCatalogSectionState,
  serviceCatalogSections,
  serviceCatalogSettings,
} from './schema'

describe('Services Drizzle schema', () => {
  it('enforces singleton, hierarchy, lifecycle, and rich-text invariants', () => {
    expect(
      getTableConfig(serviceCatalogSettings).checks.map((value) => value.name),
    ).toEqual(
      expect.arrayContaining([
        'service_catalog_settings_singleton_check',
        'service_catalog_settings_about_check',
      ]),
    )

    expect(
      getTableConfig(serviceCatalogSections).checks.map((value) => value.name),
    ).toEqual(
      expect.arrayContaining([
        'service_catalog_sections_parent_check',
        'service_catalog_sections_responsible_check',
        'service_catalog_sections_published_root_icon_check',
        'service_catalog_sections_archive_state_check',
      ]),
    )

    expect(serviceCatalogSectionState.enumValues).toEqual([
      'draft',
      'published',
      'archived',
    ])
  })

  it('keeps Service kind, destination, archive, and content rules in PostgreSQL', () => {
    const config = getTableConfig(citizenServices)
    expect(config.checks.map((value) => value.name)).toEqual(
      expect.arrayContaining([
        'citizen_services_kind_destination_check',
        'citizen_services_archive_state_check',
        'citizen_services_documents_check',
        'citizen_services_html_size_check',
      ]),
    )
    expect(citizenServiceState.enumValues).toEqual([
      'draft',
      'published',
      'archived',
    ])
    expect(citizenServiceKind.enumValues).toEqual(['internal', 'external'])
  })

  it('uses the database itself as tenant isolation and real reference foreign keys', () => {
    const sectionConfig = getTableConfig(serviceCatalogSections)
    const serviceConfig = getTableConfig(citizenServices)

    expect(sectionConfig.columns.map((column) => column.name)).not.toContain(
      'municipalityId',
    )
    expect(serviceConfig.columns.map((column) => column.name)).not.toContain(
      'municipalityId',
    )
    expect(sectionConfig.foreignKeys).toHaveLength(5)
    expect(serviceConfig.foreignKeys).toHaveLength(1)
  })

  it('models ordered rates, providers, Documents, and templates explicitly', () => {
    expect(
      getTableConfig(citizenServiceRates).indexes.map(
        (value) => value.config.name,
      ),
    ).toContain('citizen_service_rates_order_unique')

    expect(
      getTableConfig(citizenServiceProviderLinks).primaryKeys,
    ).toHaveLength(1)
    expect(
      getTableConfig(citizenServiceDocumentLinks).primaryKeys,
    ).toHaveLength(1)
    expect(
      getTableConfig(citizenServiceTemplates).indexes.map(
        (value) => value.config.name,
      ),
    ).toEqual(
      expect.arrayContaining([
        'citizen_service_templates_order_unique',
        'citizen_service_templates_object_unique',
      ]),
    )
  })
})
