import { describe, expect, it } from 'vitest'
import { measureColourPills } from './ProofShowcase'

describe('ProofShowcase ColourPills.measure: batched DOM phases (no O(N) forced reflows)', () => {
  function makeButton(index: number, measuredWidth: number, log: string[], initialWidth = '') {
    const dataset: { measuring?: string } = {}
    const styleState = { width: initialWidth, transition: 'opacity 150ms' }
    const datasetProxy = new Proxy(dataset, {
      set(target, prop, value) {
        log.push(`write:btn${index}.dataset.${String(prop)}`)
        target[prop as keyof typeof dataset] = value
        return true
      },
      deleteProperty(target, prop) {
        log.push(`restore:btn${index}.dataset.${String(prop)}`)
        delete target[prop as keyof typeof dataset]
        return true
      },
    })
    let restoring = false
    const styleProxy = new Proxy(styleState, {
      set(target, prop, value) {
        if (prop === 'width' && value === initialWidth && restoring) {
          log.push(`restore:btn${index}.style.width`)
        } else if (prop === 'transition' && value === 'opacity 150ms' && restoring) {
          log.push(`restore:btn${index}.style.transition`)
        } else {
          log.push(`write:btn${index}.style.${String(prop)}`)
        }
        target[prop as keyof typeof styleState] = value
        return true
      },
    })
    return {
      dataset: datasetProxy,
      style: styleProxy,
      getBoundingClientRect() {
        restoring = true
        log.push(`read:btn${index}.rect`)
        return { width: measuredWidth }
      },
    }
  }

  it('reads row geometry first, then batches all button writes, all button reads, and all restores', () => {
    const log: string[] = []
    const row = {
      getBoundingClientRect() {
        log.push('read:row.rect')
        return { width: 420 }
      },
    }
    const buttons = [
      makeButton(0, 112.2, log, '44px'),
      makeButton(1, 98.4, log, ''),
      makeButton(2, 140.1, log, ''),
      makeButton(3, 88.9, log, ''),
    ]

    const result = measureColourPills(row, buttons, () => {
      log.push('read:row.style')
      return {
        getPropertyValue: (name: string) =>
          ({ '--pill-dot': '36px', '--pill-gap': '6px' })[name] ?? '',
      }
    })

    expect(result).toEqual({
      widths: [113, 99, 141, 89],
      room: 420,
      dot: 36,
      gap: 6,
    })

    // Phase boundaries must be strictly monotonic:
    // 1) row reads -> 2) button setup writes -> 3) button rect reads -> 4) button restores
    const phases = log.map((entry) => {
      if (entry.startsWith('read:row.')) return 1
      if (entry.startsWith('write:btn')) return 2
      if (entry.startsWith('read:btn')) return 3
      if (entry.startsWith('restore:btn')) return 4
      return 0
    })
    expect(phases).not.toContain(0)
    for (let i = 1; i < phases.length; i++) {
      expect(
        phases[i],
        `interleaved DOM phase at index ${i}: ${log[i - 1]} -> ${log[i]}`,
      ).toBeGreaterThanOrEqual(phases[i - 1]!)
    }

    // Inline styles and measuring attributes are cleanly restored.
    expect(buttons[0]?.style.width).toBe('44px')
    expect(buttons[0]?.style.transition).toBe('opacity 150ms')
    for (const button of buttons) {
      expect('measuring' in button.dataset).toBe(false)
    }
  })

  it('skips null button refs during unmount and falls back to DOT width', () => {
    const log: string[] = []
    const row = {
      getBoundingClientRect: () => ({ width: 320 }),
    }
    const buttons = [makeButton(0, 120.3, log), null, makeButton(2, 95.1, log)]

    const result = measureColourPills(row, buttons, () => ({
      getPropertyValue: () => '',
    }))

    expect(result).toEqual({
      widths: [121, 44, 96],
      room: 320,
      dot: 44,
      gap: 8,
    })
    expect(buttons[0]?.dataset.measuring).toBeUndefined()
    expect(buttons[2]?.dataset.measuring).toBeUndefined()
  })
})
