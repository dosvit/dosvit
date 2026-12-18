import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import type {
  CommunityStructureSchemaFamily,
  SupportedCommunityStructureSourceVersion,
} from './community-structure-version'

const timestamps = ['createdAt', 'updatedAt'] as const
const withTimestamps = (columns: readonly string[]) => [
  ...columns,
  ...timestamps,
]
const edgeColumns = ['A', 'B'] as const
const scalarListColumns = ['nodeId', 'position', 'value'] as const

const baseTables = {
  Activity: withTimestamps(['id']),
  ActivityTranslation: withTimestamps(['id', 'lang', 'name', 'description']),
  Attachment: withTimestamps(['id', 'title']),
  Authority: withTimestamps(['id', 'order']),
  AuthorityTranslation: withTimestamps(['id', 'lang', 'name', 'description']),
  District: withTimestamps(['id', 'number']),
  DistrictAddress: withTimestamps(['id']),
  DistrictAddressTranslation: withTimestamps(['id', 'lang', 'address']),
  DocumentsDocument: ['entityId', 'id', ...timestamps],
  File: withTimestamps([
    'id',
    'path',
    'filename',
    'mimetype',
    'encoding',
    'size',
  ]),
  GeocodingAddress: withTimestamps([
    'id',
    'lat',
    'lon',
    'postcode',
    'country',
    'country_code',
    'city',
    'state',
    'district',
    'street',
    'building',
    'apartment',
  ]),
  Report: withTimestamps(['id']),
  ReportItem: withTimestamps(['id']),
  ReportItemTranslation: withTimestamps(['id', 'lang', 'title']),
  Schedule: withTimestamps(['id', 'dayOfWeek', 'workingDays']),
  Unit: withTimestamps([
    'id',
    'order',
    'slug',
    'type',
    'status',
    'isManager',
    'birthDate',
    'isDeputat',
    'edrpou',
    'city',
    'resigned',
    'displayIfResigned',
    'isDeputyCorps',
    'displayInTree',
  ]),
  UnitAttachment: withTimestamps(['id']),
  UnitTranslation: withTimestamps([
    'id',
    'lang',
    'name',
    'surname',
    'patronymic',
    'education',
    'position',
    'title',
    'staffLabel',
    'description',
    'activity',
  ]),
  Schedule_workingTime: scalarListColumns,
  Unit_convocation: scalarListColumns,
  Unit_emails: scalarListColumns,
  Unit_phones: scalarListColumns,
  _ActivityToUnit: edgeColumns,
  _ActivityTranslation: edgeColumns,
  _AttachmentFile: edgeColumns,
  _AuthorityToUnit: edgeColumns,
  _AuthorityTranslation: edgeColumns,
  _DepartmentManager: edgeColumns,
  _District: edgeColumns,
  _DistrictAddressTranslation: edgeColumns,
  _DistrictToDistrictAddress: edgeColumns,
  _Dostricts: edgeColumns,
  _FileToReportItem: edgeColumns,
  _FileToUnitAttachment: edgeColumns,
  _Manage: edgeColumns,
  _ReportItem: edgeColumns,
  _ReportItemTranslation: edgeColumns,
  _ScheduleToUnit: edgeColumns,
  _UnitAttachments: edgeColumns,
  _UnitGeoPoint: edgeColumns,
  _UnitPhoto: edgeColumns,
  _UnitReport: edgeColumns,
  _UnitReportAttachments: edgeColumns,
  _UnitToDocumentsDocument: edgeColumns,
  _UnitTranslation: edgeColumns,
} as const

const dictionaryTables = {
  Commission: withTimestamps(['id', 'title']),
  Party: withTimestamps(['id', 'title']),
  _UnitCommission: edgeColumns,
  _UnitParty: edgeColumns,
} as const

const documentsConvocationTable = {
  DocumentsConvocation: ['entityId', 'id', ...timestamps],
} as const

const inventory = (
  tables: Readonly<Record<string, readonly string[]>>,
  convocationRelation: 'absent' | 'mismatched-name' | 'matched-name',
) => ({
  tables,
  enums: {
    DayOfWeek: [
      'FRIDAY',
      'MONDAY',
      'SATURDAY',
      'SUNDAY',
      'THURSDAY',
      'TUESDAY',
      'WEDNESDAY',
    ],
    Status: ['ACTIVE', 'INACTIVE'],
    UnitType: ['DEPARTMENT', 'PERSON'],
  },
  nullableColumns: {
    Attachment: ['title'],
    AuthorityTranslation: ['name'],
    File: ['size'],
    GeocodingAddress: [
      'lat',
      'lon',
      'postcode',
      'country',
      'country_code',
      'city',
      'state',
      'district',
      'street',
      'building',
      'apartment',
    ],
    Schedule: ['dayOfWeek', 'workingDays'],
    Unit: [
      'slug',
      'isManager',
      'birthDate',
      'isDeputat',
      'edrpou',
      'city',
      'resigned',
      'displayIfResigned',
      'isDeputyCorps',
      'displayInTree',
    ],
    UnitTranslation: [
      'name',
      'surname',
      'patronymic',
      'education',
      'position',
      'title',
      'staffLabel',
      'description',
      'activity',
    ],
  },
  relationOrientation: {
    'Schedule_workingTime.nodeId': 'Schedule.id',
    'Unit_convocation.nodeId': 'Unit.id',
    'Unit_emails.nodeId': 'Unit.id',
    'Unit_phones.nodeId': 'Unit.id',
    '_ActivityToUnit.A': 'Activity.id',
    '_ActivityToUnit.B': 'Unit.id',
    '_ActivityTranslation.A': 'Activity.id',
    '_ActivityTranslation.B': 'ActivityTranslation.id',
    '_AttachmentFile.A': 'Attachment.id',
    '_AttachmentFile.B': 'File.id',
    '_AuthorityToUnit.A': 'Authority.id',
    '_AuthorityToUnit.B': 'Unit.id',
    '_AuthorityTranslation.A': 'Authority.id',
    '_AuthorityTranslation.B': 'AuthorityTranslation.id',
    '_DepartmentManager.A': 'Unit.id',
    '_DepartmentManager.B': 'Unit.id',
    '_District.A': 'District.id',
    '_District.B': 'Unit.id',
    '_DistrictAddressTranslation.A': 'DistrictAddress.id',
    '_DistrictAddressTranslation.B': 'DistrictAddressTranslation.id',
    '_DistrictToDistrictAddress.A': 'District.id',
    '_DistrictToDistrictAddress.B': 'DistrictAddress.id',
    '_Dostricts.A': 'District.id',
    '_Dostricts.B': 'Unit.id',
    '_FileToReportItem.A': 'File.id',
    '_FileToReportItem.B': 'ReportItem.id',
    '_FileToUnitAttachment.A': 'File.id',
    '_FileToUnitAttachment.B': 'UnitAttachment.id',
    '_Manage.A': 'Unit.id',
    '_Manage.B': 'Unit.id',
    '_ReportItem.A': 'Report.id',
    '_ReportItem.B': 'ReportItem.id',
    '_ReportItemTranslation.A': 'ReportItem.id',
    '_ReportItemTranslation.B': 'ReportItemTranslation.id',
    '_ScheduleToUnit.A': 'Schedule.id',
    '_ScheduleToUnit.B': 'Unit.id',
    '_UnitAttachments.A': 'Unit.id',
    '_UnitAttachments.B': 'UnitAttachment.id',
    '_UnitGeoPoint.A': 'GeocodingAddress.id',
    '_UnitGeoPoint.B': 'Unit.id',
    '_UnitPhoto.A': 'File.id',
    '_UnitPhoto.B': 'Unit.id',
    '_UnitReport.A': 'Report.id',
    '_UnitReport.B': 'Unit.id',
    '_UnitReportAttachments.A': 'Attachment.id',
    '_UnitReportAttachments.B': 'Unit.id',
    '_UnitToDocumentsDocument.A': 'DocumentsDocument.entityId',
    '_UnitToDocumentsDocument.B': 'Unit.id',
    '_UnitTranslation.A': 'Unit.id',
    '_UnitTranslation.B': 'UnitTranslation.id',
    ...(tables._UnitParty
      ? {
          '_UnitParty.A': 'Party.id',
          '_UnitParty.B': 'Unit.id',
          '_UnitCommission.A': 'Commission.id',
          '_UnitCommission.B': 'Unit.id',
        }
      : {}),
    ...(convocationRelation !== 'absent'
      ? {
          '_UnitToDocumentsConvocation.A': 'DocumentsConvocation.entityId',
          '_UnitToDocumentsConvocation.B': 'Unit.id',
        }
      : {}),
    ...(convocationRelation === 'mismatched-name'
      ? {
          '_UnitsToDocumentsConvocation.A': 'DocumentsConvocation.entityId',
          '_UnitsToDocumentsConvocation.B': 'Unit.id',
        }
      : {}),
  },
  convocationRelation,
})

const beta15 = inventory(baseTables, 'absent')
const beta17 = inventory({ ...baseTables, ...dictionaryTables }, 'absent')
const beta20 = inventory(
  {
    ...baseTables,
    ...dictionaryTables,
    ...documentsConvocationTable,
    _UnitToDocumentsConvocation: edgeColumns,
    _UnitsToDocumentsConvocation: edgeColumns,
  },
  'mismatched-name',
)
const beta21 = inventory(
  {
    ...baseTables,
    ...dictionaryTables,
    ...documentsConvocationTable,
    _UnitToDocumentsConvocation: edgeColumns,
  },
  'matched-name',
)

export const communityStructureSchemaInventoryByFamily = {
  'serving-beta15': beta15,
  'serving-beta17': beta17,
  'serving-beta20': beta20,
  'serving-beta21': beta21,
} as const satisfies Readonly<Record<CommunityStructureSchemaFamily, JsonValue>>

export const communityStructureSchemaFingerprintByFamily = Object.fromEntries(
  Object.entries(communityStructureSchemaInventoryByFamily).map(
    ([family, value]) => [family, checksumJson(value)],
  ),
) as Readonly<Record<CommunityStructureSchemaFamily, string>>

export const communityStructureLogicalTableNamesByFamily = Object.fromEntries(
  Object.entries(communityStructureSchemaInventoryByFamily).map(
    ([family, value]) => [
      family,
      Object.keys(value.tables)
        .filter((name) => !name.startsWith('_') && !name.includes('_'))
        .sort(),
    ],
  ),
) as unknown as Readonly<
  Record<CommunityStructureSchemaFamily, readonly string[]>
>

export const communityStructurePhysicalTableNamesByVariant = {
  'beta15-base': Object.keys(beta15.tables).sort(),
  'beta17-dictionaries': Object.keys(beta17.tables).sort(),
  'beta20-dual-convocation-relations': Object.keys(beta20.tables).sort(),
  'beta21-clean': Object.keys(beta21.tables).sort(),
  'beta21-retained-beta20-relation': [
    ...Object.keys(beta21.tables),
    '_UnitsToDocumentsConvocation',
  ].sort(),
} as const

export const communityStructureSchemaVariantsByFamily = {
  'serving-beta15': ['beta15-base'],
  'serving-beta17': ['beta17-dictionaries'],
  'serving-beta20': ['beta20-dual-convocation-relations'],
  'serving-beta21': ['beta21-clean', 'beta21-retained-beta20-relation'],
} as const

const commonDatamodelBlobs = {
  'Report.graphql': '812e89357d0222a7a8fca9fb2a109eb02390689c',
  'activity.graphql': 'aba67bfef1b0e38cc4fe76040b63afc5ffae52e8',
  'attachment.graphql': '4d1aad08994da92f64b2117185032ed2ccd4ab7f',
  'authority.graphql': '2cefc017973cd633267cab1126cd4a85f9497b4a',
  'district.graphql': '7ba37e6ca926781033aec495c4963b3c41b96b95',
  'districtAddress.graphql': '5dd18d20f691b183436f9b18a0d5e18978e260fe',
  'file.graphql': '14a2e933382bd3ca90184460ff34ca98d839a8c7',
  'geo.graphql': 'd11246365780b6a2c41087eb8654052e2aa3e1df',
  'schedule.graphql': '3145d0f48bf2a24ee4f991b64025316145c27bb8',
  'status.graphql': 'd183328966d72a0d218d4316f67b7f9c82cc891d',
  'unitAttachment.graphql': '687828e4cebf7533c50f5ec22dfea5ddc51d50ad',
  'unitType.graphql': '6f95f962240424b6af1b9cd98585cfd594022eb4',
} as const

const dictionaryDatamodelBlobs = {
  'commission.graphql': 'c99bef5235f12269d4650734dd384b76a1812767',
  'party.graphql': 'eccb830c41909cfd0df928d5c09c142c29267476',
} as const

export const communityStructureDatamodelBlobFingerprints = {
  '0.8.2-beta.15': {
    ...commonDatamodelBlobs,
    'unit.graphql': '9ad73099d6f7014ecf3b40f6c62d9dd8841989bc',
  },
  '0.8.2-beta.16': {
    ...commonDatamodelBlobs,
    'unit.graphql': '9ad73099d6f7014ecf3b40f6c62d9dd8841989bc',
  },
  '0.8.2-beta.17': {
    ...commonDatamodelBlobs,
    ...dictionaryDatamodelBlobs,
    'unit.graphql': '9b8d0dc0f18e16321e64c9133280320cfd9fd04e',
  },
  '0.8.2-beta.20': {
    ...commonDatamodelBlobs,
    ...dictionaryDatamodelBlobs,
    'unit.graphql': '95aa51e41b4062116146589e2a72084b47e906a2',
  },
  '0.8.2-beta.21': {
    ...commonDatamodelBlobs,
    ...dictionaryDatamodelBlobs,
    'unit.graphql': '315b2abef56da27a2f96ca1598014ab6bb183e2e',
  },
} as const satisfies Readonly<
  Record<
    SupportedCommunityStructureSourceVersion,
    Readonly<Record<string, string>>
  >
>
