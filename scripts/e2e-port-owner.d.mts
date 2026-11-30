/** Types for `e2e-port-owner.mjs`, so the Playwright configs (TypeScript) can import it. */
type Run = (
  command: string,
  args: string[],
) => { status: number | null; stdout?: string | Buffer; error?: Error }
export declare function foreignServer(port: number, ownRoot: string, run?: Run): string | null
export declare function checkoutRoot(folder: string, run?: Run): string
