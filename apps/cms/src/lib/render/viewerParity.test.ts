import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LIVE_RENDER } from './liveRender'

/**
 * The home page's live garment renders with the viewer's adaptive near plane and decal depth
 * bias from `@run-apparel/shared`. The lighting and decoders still live as constants and
 * attributes in the viewer, so this test reads them as text from `apps/viewer` because an app
 * may not import another's code (biome.jsonc).
 */
const VIEWER_LIB = join(import.meta.dirname, '..', '..', '..', '..', 'viewer', 'src', 'lib')

describe('the home page lights and decodes garments as the viewer does', () => {
  const VIEWER_SRC = join(VIEWER_LIB, '..')
  const stage = readFileSync(join(VIEWER_SRC, 'components', 'Stage.tsx'), 'utf8')
  const config = readFileSync(join(VIEWER_SRC, 'components', 'stageConfig.ts'), 'utf8')
  const motion = readFileSync(join(VIEWER_LIB, 'motion.ts'), 'utf8')

  it('uses the same decoder files and environment image', () => {
    expect(config).toContain(`MESHOPT_DECODER_URL = '${LIVE_RENDER.meshoptDecoderUrl}'`)
    expect(config).toContain(`DRACO_DECODER_URL = '${LIVE_RENDER.dracoDecoderUrl}'`)
    expect(config).toContain(`KTX2_TRANSCODER_URL = '${LIVE_RENDER.ktx2TranscoderUrl}'`)
    expect(config).toContain(`ENVIRONMENT_IMAGE = '${LIVE_RENDER.environmentImage}'`)
  })

  it('uses the same tone mapping, exposure, shadow and camera settle', () => {
    expect(stage).toContain(`tone-mapping="${LIVE_RENDER.toneMapping}"`)
    expect(stage).toContain(`exposure="${LIVE_RENDER.exposure}"`)
    expect(stage).toContain(`shadow-intensity="${LIVE_RENDER.shadowIntensity}"`)
    expect(stage).toContain(`shadow-softness="${LIVE_RENDER.shadowSoftness}"`)
    expect(motion).toContain(`CAMERA_DECAY_MS = ${LIVE_RENDER.cameraDecayMs}`)
  })
})
