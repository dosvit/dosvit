import type {
  MigrationFailure,
  MigrationLoadReport,
  ReconciliationReport,
} from './migration-model'

export type MigrationDiagnosticDetails = {
  readonly 'run.started': {
    readonly mode: 'apply' | 'dry-run'
  }
  readonly 'checkpoint.loaded': {
    readonly revision: number
    readonly status: 'not-read' | 'absent' | 'running' | 'ready' | 'completed'
  }
  readonly 'extract.completed': {
    readonly recordCount: number
    readonly hasNextPage: boolean
  }
  readonly 'transform.completed': {
    readonly sourceRecordCount: number
    readonly targetRecordCount: number
  }
  readonly 'load.completed': MigrationLoadReport
  readonly 'checkpoint.saved': {
    readonly revision: number
    readonly status: 'running' | 'ready' | 'completed'
  }
  readonly 'reconciliation.completed': ReconciliationReport
  readonly 'run.completed': {
    readonly status: 'completed' | 'dry-run'
  }
  readonly 'run.failed': MigrationFailure
}

export type MigrationDiagnosticEvent = keyof MigrationDiagnosticDetails

export type MigrationDiagnostic<
  Event extends MigrationDiagnosticEvent = MigrationDiagnosticEvent,
> = {
  readonly timestamp: string
  readonly runId: string
  readonly scopeId: string
  readonly municipalityKey: string
  readonly featureKey: string
  readonly event: Event
  readonly details: MigrationDiagnosticDetails[Event]
}

export type MigrationDiagnosticSink = (
  diagnostic: MigrationDiagnostic,
) => void | Promise<void>

export const serializeMigrationDiagnostic = (
  diagnostic: MigrationDiagnostic,
): string => JSON.stringify(diagnostic)
