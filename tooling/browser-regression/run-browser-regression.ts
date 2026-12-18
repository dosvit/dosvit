import { randomBytes } from 'node:crypto'

const preparationCommands = [
  ['bun', 'run', 'db:up'],
  ['bun', 'run', 'db:reset:test'],
  ['bun', 'run', 'db:seed:test'],
  ['bun', 'run', 'storage:up'],
  ['bun', 'run', 'storage:seed:test'],
] as const

const runtimeEnvironment = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[0] !== 'NO_COLOR' && typeof entry[1] === 'string',
    ),
  ),
  // One source of truth is inherited by Playwright config, web servers, and
  // workers. Values live only for this runner invocation.
  DOSVIT_BROWSER_REGRESSION_MANAGER_TOKEN:
    randomBytes(32).toString('base64url'),
  DOSVIT_BROWSER_REGRESSION_MEMBER_TOKEN: randomBytes(32).toString('base64url'),
  DOSVIT_BROWSER_REGRESSION_ADMIN_TOKEN: randomBytes(32).toString('base64url'),
  DOSVIT_BROWSER_REGRESSION_PLATFORM_OPERATOR_TOKEN:
    randomBytes(32).toString('base64url'),
}

const run = async (command: readonly string[]): Promise<void> => {
  const process = Bun.spawn([...command], {
    cwd: import.meta.dir.replace(/\/tooling\/browser-regression$/u, ''),
    env: runtimeEnvironment,
    stderr: 'inherit',
    stdin: 'inherit',
    stdout: 'inherit',
  })
  const exitCode = await process.exited
  if (exitCode !== 0) {
    throw new Error(`${command.join(' ')} exited with code ${exitCode}.`)
  }
}

for (const command of preparationCommands) {
  await run(command)
}

await run(['node_modules/.bin/playwright', 'test', ...process.argv.slice(2)])
