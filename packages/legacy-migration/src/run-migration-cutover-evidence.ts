import {
  type CutoverEvidenceCliContext,
  cutoverEvidenceCliFailure,
  executeCutoverEvidenceCommand,
  parseCutoverEvidenceArguments,
  readCutoverEvidencePlan,
} from './migration-cutover-evidence-cli'

const main = async (): Promise<void> => {
  let context: CutoverEvidenceCliContext | null = null
  try {
    const args = parseCutoverEvidenceArguments(process.argv.slice(2))
    const plan = await readCutoverEvidencePlan(args.planPath)
    context = {
      mode: args.mode,
      municipalityKey: plan.municipalityKey,
      featureKey: plan.featureKey,
    }
    console.info(
      JSON.stringify(await executeCutoverEvidenceCommand(args, plan)),
    )
  } catch (error) {
    console.error(JSON.stringify(cutoverEvidenceCliFailure(error, context)))
    process.exitCode = 1
  }
}

if (import.meta.main) await main()
