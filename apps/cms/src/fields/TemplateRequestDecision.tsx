'use client'

import { Button, useAuth, useDocumentInfo, useFormFields } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import type { UIFieldClientComponent } from 'payload'
import { useRef, useState } from 'react'

/**
 * The owner's decision on a template request (owner, 11 Dec 2026: "Treat it as a request that comes
 * to me and I decide"): "Approve and send" emails the template to the person, "Decline" sends nothing.
 * Both call the collection's endpoints (`TemplateDownloads.ts`), which do the work and refuse a
 * request already decided (`lib/templateRequest.ts`), so a second press sends nothing twice.
 *
 * Each asks once before it acts: an email to a stranger cannot be taken back. Only an admin sees the
 * buttons, as only an admin's press is accepted (`isAdminPerson` on the endpoints); an editor is told
 * so instead of being shown buttons that refuse (review pass, 11 Dec 2026).
 */
export const TemplateRequestDecision: UIFieldClientComponent = () => {
  const { id } = useDocumentInfo()
  const { user } = useAuth()
  const isAdmin = (user as { role?: string } | null)?.role === 'admin'
  const router = useRouter()
  const fields = useFormFields(([f]) => ({
    status: f?.requestStatus?.value as string | null | undefined,
    email: f?.email?.value as string | undefined,
    decidedBy: f?.decidedBy?.value as string | undefined,
    decidedAt: f?.decidedAt?.value as string | undefined,
    sendError: f?.sendError?.value as string | undefined,
  }))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const status = useRef<HTMLParagraphElement>(null)

  if (!id) return null

  // `unsure`: the email service did not answer in time, so it may have gone (`templateRequest.ts`).
  const unsure = fields.status === 'unsure'
  const decided = fields.status !== 'requested' && !unsure
  const canDecide = !decided && isAdmin
  const said = !decided
    ? !isAdmin
      ? 'Waiting for a decision. Only an admin can approve or decline it.'
      : unsure
        ? `May have been sent: the email service did not answer in time. Check the Resend log for ${fields.email ?? 'this address'} before you press either button.`
        : 'Waiting for your decision.'
    : fields.status === 'sent'
      ? `Sent${fields.decidedBy ? ` by ${fields.decidedBy}` : ''}${fields.decidedAt ? ` on ${new Date(fields.decidedAt).toLocaleString()}` : ''}.`
      : fields.status === 'sending'
        ? `Being sent now. If this has not changed to Sent after a minute and a reload, the send stopped part-way: check the Resend log for ${fields.email ?? 'this address'} and write to them yourself if it is not there. Nothing will be sent twice.`
        : fields.status === 'declined'
          ? `Declined${fields.decidedBy ? ` by ${fields.decidedBy}` : ''}${fields.decidedAt ? ` on ${new Date(fields.decidedAt).toLocaleString()}` : ''}. ${fields.sendError?.includes('may have been delivered') ? `Nothing more was sent, but an earlier attempt may have reached them (${fields.sendError}).` : 'Nothing was sent.'}`
          : 'Downloaded at once, before requests (11 Dec 2026). Nothing to decide.'

  async function decide(action: 'approve' | 'decline') {
    const question =
      action === 'approve'
        ? unsure
          ? `The last attempt may already have reached ${fields.email ?? 'them'}. Check the Resend log first. Send the template again now?`
          : `Email the template to ${fields.email ?? 'this person'} now?`
        : unsure
          ? 'Decline this request? If the last attempt reached them, they already have the template.'
          : 'Decline this request? Nothing will be sent to them.'
    if (!window.confirm(question)) return
    setBusy(true)
    setMessage(null)
    try {
      const res = await fetch(
        `/api/template-downloads/${encodeURIComponent(String(id))}/${action}`,
        {
          method: 'POST',
          credentials: 'include',
        },
      )
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
      if (!res.ok || !body.ok) {
        setMessage(body.error ?? `The server answered ${res.status}.`)
      }
      // After a refusal too: an unconfirmed send is `unsure` now, and the page must say so before
      // another press (30 Dec 2026).
      router.refresh()
    } catch {
      setMessage('The request did not reach the server. Check the connection and try again.')
    } finally {
      setBusy(false)
      // The pressed button is switched off while it works, then leaves the page.
      status.current?.focus()
    }
  }

  return (
    <div className="field-type" style={{ marginBottom: 16 }}>
      {/* One element in every state, so a screen reader hears "Waiting" become "Sent" (31 Dec 2026). */}
      <p
        role="status"
        ref={status}
        tabIndex={-1}
        style={{ margin: canDecide ? '0 0 8px' : 0, fontWeight: 600 }}
      >
        {said}
      </p>
      {canDecide ? (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button buttonStyle="primary" disabled={busy} onClick={() => decide('approve')}>
            Approve and send
          </Button>
          <Button buttonStyle="secondary" disabled={busy} onClick={() => decide('decline')}>
            Decline
          </Button>
        </div>
      ) : null}
      {canDecide && (message || fields.sendError) ? (
        <p className="field-description" role="alert" style={{ marginTop: 8 }}>
          {message ?? `Last attempt: ${fields.sendError}`}
        </p>
      ) : null}
    </div>
  )
}
