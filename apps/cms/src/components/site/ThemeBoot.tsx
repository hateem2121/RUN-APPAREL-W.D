import { MOTION_BOOT_SCRIPT, THEME_BOOT_SCRIPT } from '../../lib/themeBoot'

/** Applies a returning visitor's theme and reduced-motion choices before first paint — see lib/themeBoot.ts. */
export function ThemeBoot() {
  return (
    <script
      // biome-ignore lint/security/noDangerouslySetInnerHtml: constants built in lib/themeBoot.ts from literal keys; nothing a visitor or the CMS sends reaches them.
      dangerouslySetInnerHTML={{ __html: `${THEME_BOOT_SCRIPT};${MOTION_BOOT_SCRIPT}` }}
    />
  )
}
