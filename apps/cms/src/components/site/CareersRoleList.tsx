'use client'

import { useEffect, useRef } from 'react'
import { bringIntoView } from '../../lib/bringIntoView'

/**
 * The careers page's roles, each a link to the form (owner, 28 Nov 2026: the rows looked tappable
 * and did nothing; "make them tappable"). Without scripting a link jumps to "What you do"
 * (`#application-role`, the group's first answer). With it, pressing a role chooses its answer
 * there and puts the focus on it, so the applicant carries on from the next box; a role that
 * covers two answers (`ROLE_ANSWERS` in `companyPages.ts`) focuses the first and chooses neither.
 * No new words: the link's text is the role's own.
 *
 * One listener on the list, not one per link: the links are real links that work without this
 * script, and this only improves where they land.
 */
export function CareersRoleList({
  groups,
  answers,
}: {
  groups: readonly { name: string; roles: readonly string[] }[]
  answers: readonly (readonly (readonly string[])[])[]
}) {
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = list.current
    if (!element) return
    const choose = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[data-answers]')
      if (!link) return
      const values = (link.dataset.answers ?? '').split('|').filter(Boolean)
      const form = document.getElementById('application-form')
      const radios = [...(form?.querySelectorAll<HTMLInputElement>('input[name="role"]') ?? [])]
      const first = radios.find((radio) => radio.value === values[0])
      if (!first) return
      event.preventDefault()
      if (values.length === 1 && !first.checked) {
        first.checked = true
        // The form's list of mistakes and the "Something else" box listen for this.
        first.dispatchEvent(new Event('change', { bubbles: true }))
      }
      first.focus({ preventScroll: true })
      bringIntoView(first.closest('fieldset') ?? first)
    }
    element.addEventListener('click', choose)
    return () => element.removeEventListener('click', choose)
  }, [])

  return (
    <div className="careers-roles__groups" ref={list}>
      {groups.map((group, g) => (
        <div className="careers-roles__group" key={group.name}>
          <h3 className="careers-roles__name">{group.name}</h3>
          <ul className="careers-roles__list">
            {group.roles.map((role, r) => (
              <li key={role}>
                <a
                  className="careers-roles__link"
                  href="#application-role"
                  data-answers={(answers[g]?.[r] ?? []).join('|')}
                >
                  {role}
                  <span className="careers-roles__arrow" aria-hidden="true">
                    ↓
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
