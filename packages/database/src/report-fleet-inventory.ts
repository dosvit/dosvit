import { Client } from 'pg'

import { readFleetInventoryReport } from './fleet-inventory-report'
import { loadOperatorPlatformClientConfig } from './operator-platform-connection'

const main = async (): Promise<void> => {
  const platform = new Client(
    loadOperatorPlatformClientConfig(
      process.env,
      'dosvit-operator-fleet-inventory',
    ),
  )

  try {
    await platform.connect()
    const report = await readFleetInventoryReport(platform)
    console.info(JSON.stringify(report, null, 2))
  } finally {
    await platform.end()
  }
}

if (import.meta.main) {
  main().catch(() => {
    console.error(
      JSON.stringify({
        status: 'failed',
        code: 'FLEET_INVENTORY_REPORT_FAILED',
        message: 'Fleet inventory could not be read from the platform database',
      }),
    )
    process.exitCode = 1
  })
}
