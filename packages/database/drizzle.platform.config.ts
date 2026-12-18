import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/platform/schema.ts',
  out: '../../migrations/platform',
  casing: 'snake_case',
})
