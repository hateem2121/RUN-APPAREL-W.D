/**
 * A stand-in for the `cloudflare:workers` module, for vitest only (the alias in
 * ../vitest.config.ts). Only the Workers runtime provides the real one, which kept
 * src/index.ts out of every test until 9 Dec 2026. With this, queuePath.test.ts runs the
 * real queue handler and the real ShrinkContainer class against a fake `ctx.container`.
 *
 * It holds only what index.ts uses: the two base classes, which store `ctx` and `env`
 * exactly as the runtime's do (`this.ctx`, `this.env`). Nothing in it decides anything,
 * so it cannot make a test pass that production would fail, except by storing them
 * differently, and both tests read them back.
 */
export class DurableObject<Env = unknown> {
  protected ctx: DurableObjectState
  protected env: Env
  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx
    this.env = env
  }
}

export class WorkerEntrypoint<Env = unknown> {
  protected ctx: ExecutionContext
  protected env: Env
  constructor(ctx: ExecutionContext, env: Env) {
    this.ctx = ctx
    this.env = env
  }
}
