import { z } from 'zod'

const keySchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

const cohortAssignmentsSchema = z
  .object({
    version: z.literal(1),
    cohorts: z.array(
      z
        .object({
          key: keySchema,
          municipalityKeys: z.array(keySchema).min(1),
        })
        .strict(),
    ),
  })
  .strict()

export type MigrationCohortAssignments = z.infer<typeof cohortAssignmentsSchema>

export const emptyMigrationCohortAssignments: MigrationCohortAssignments = {
  version: 1,
  cohorts: [],
}

export const parseMigrationCohortAssignments = (
  input: unknown,
): MigrationCohortAssignments => {
  const assignments = cohortAssignmentsSchema.parse(input)
  const cohortKeys = new Set<string>()
  const municipalityKeys = new Set<string>()
  for (const cohort of assignments.cohorts) {
    if (cohortKeys.has(cohort.key)) {
      throw new Error(`Migration cohort key is duplicated: ${cohort.key}`)
    }
    cohortKeys.add(cohort.key)
    for (const municipalityKey of cohort.municipalityKeys) {
      if (municipalityKeys.has(municipalityKey)) {
        throw new Error(
          `Municipality belongs to multiple migration cohorts: ${municipalityKey}`,
        )
      }
      municipalityKeys.add(municipalityKey)
    }
  }
  return assignments
}
