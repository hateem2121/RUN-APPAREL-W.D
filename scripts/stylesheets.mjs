import { readdirSync } from 'node:fs'
import { join } from 'node:path'

// Not `new URL(…, import.meta.url)`: under Vitest that address is not a file's.
const ROOT = join(import.meta.dirname, '..')

export const SITE_STYLES = 'apps/cms/src/app/(frontend)'
const FOLDERS = ['packages/ui/src', 'apps/viewer/src/styles', SITE_STYLES]

/**
 * A folder's stylesheets, by their path from the repository root; with no folder, every stylesheet
 * of the website and the garment pages.
 * ⚠️ READ FROM THE FOLDERS, NEVER LISTED BY HAND (Loop, 2 Jan 2027): the sheets split out of
 * site.css were added to some lists and not others, so a fault planted in them passed every guard.
 */
export const stylesheets = (folder) =>
  (folder ? [folder] : FOLDERS).flatMap((each) =>
    readdirSync(join(ROOT, each))
      .filter((name) => name.endsWith('.css'))
      .map((name) => `${each}/${name}`),
  )
