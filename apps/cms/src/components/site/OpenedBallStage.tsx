'use client'

import { useMemo, useState } from 'react'
import type { OpenedBallWords } from '../../lib/openedBall'
import {
  OPENED_BALL_ANIMATION,
  OPENED_BALL_REACH,
  OPENED_BALL_URL,
  OPENED_FIELD_OF_VIEW,
  OPENED_VIEW_NAMES,
  OPENED_VIEWS,
  type OpenedViewName,
  orbitFor,
} from '../../lib/openedBallViews'
import type { LiveModel } from '../../lib/projectPublic'
import { HeroGarment } from './HeroGarment'

/** The view the server draws, and the one the 3D opens in: what is inside shows before any press. */
const FIRST: OpenedViewName = 'side'

const MODEL: LiveModel = {
  url: OPENED_BALL_URL,
  variantId: null,
  variants: {},
  camera: {
    orbit: orbitFor(OPENED_VIEWS[FIRST], 1),
    target: OPENED_VIEWS[FIRST].target,
    fieldOfView: `${OPENED_FIELD_OF_VIEW}deg`,
  },
}

/**
 * The buyer pages' live 3D (`HeroGarment`, and every promise it makes) over a still, with three views.
 *
 * ⚠️ EACH VIEW HAS ITS OWN STILL, SO THE BUTTONS WORK WITHOUT THE 3D: before it is asked for on a phone, on
 * a data-saving connection, with no WebGL, and when the file fails.
 */
export function OpenedBallStage({
  views,
  viewsLabel,
}: {
  views: OpenedBallWords['views']
  viewsLabel: string
}) {
  const [name, setName] = useState<OpenedViewName>(FIRST)
  const opened = useMemo(
    () => ({
      animation: OPENED_BALL_ANIMATION,
      reach: OPENED_BALL_REACH,
      view: OPENED_VIEWS[name],
    }),
    [name],
  )
  return (
    <>
      <div className="opened-ball__views" role="group" aria-label={viewsLabel}>
        {OPENED_VIEW_NAMES.map((each) => (
          <button
            key={each}
            type="button"
            className="filter-chip"
            aria-pressed={each === name}
            onClick={() => setName(each)}
          >
            {views[each].button}
          </button>
        ))}
      </div>
      <div className="opened-ball__frame" data-view={name}>
        {/* biome-ignore lint/performance/noImgElement: pre-built files; next/image cannot resize on Workers (PhotoStage.tsx) */}
        <img
          className="opened-ball__still"
          src={`/opened-ball/orbx-${name}-800.webp`}
          srcSet={`/opened-ball/orbx-${name}-800.webp 800w, /opened-ball/orbx-${name}-1400.webp 1400w`}
          sizes="(min-width: 900px) 600px, 90vw"
          width={OPENED_VIEWS[name].width * 1000}
          height={OPENED_VIEWS[name].height * 1000}
          alt={views[name].alt}
          loading="lazy"
          decoding="async"
        />
        <HeroGarment model={MODEL} label="ORBX" opened={opened} />
      </div>
    </>
  )
}
