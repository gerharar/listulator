import { rmSync } from 'node:fs'
import { test } from '@playwright/test'

/** Removes the run's own database (BL-196; `playwright.config.ts`). A directory set by hand in `E2E_DB_DIR` is left alone. */
test('the throw-away database is removed', () => {
  const directory = process.env['E2E_DB_DIR']
  if (directory !== undefined && directory.includes('listulator-e2e-')) rmSync(directory, { recursive: true, force: true })
})
