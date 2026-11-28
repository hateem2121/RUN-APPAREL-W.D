/**
 * A font file imported from code is its built URL (`/_next/static/media/<name>.<hash>.woff2`, the
 * same URL a stylesheet's `url()` builds to): `components/site/HeadlineFonts.tsx` preloads them.
 */
declare module '*.woff2' {
  const url: string
  export default url
}
