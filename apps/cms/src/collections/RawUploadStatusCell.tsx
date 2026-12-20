'use client'

import type { DefaultCellComponentProps } from 'payload'
import { useEffect, useState } from 'react'
import { LABELS } from './rawUploadStatusLabels'
import { isActiveRawUploadStatus, subscribeRawUploadStatus } from './rawUploadStatusPoller'

/**
 * The status column, polling while there is something to watch.
 *
 * docs/FIRST-GARMENT-UPLOAD.md step 3 instructed the owner to "watch the Status
 * column, refreshing every minute or so" — i.e. the screen was known to be stale
 * and the manual was written around it. For a job that takes 1-2 minutes that
 * reads as a system that has hung.
 *
 * Active cells subscribe to one shared, visibility-aware poller per tab
 * (rawUploadStatusPoller.ts) ONLY while queued or processing and unsubscribe on
 * unmount or terminal status, so an idle list makes no requests at all.
 */
export const RawUploadStatusCell: React.FC<DefaultCellComponentProps> = ({ cellData, rowData }) => {
  const [status, setStatus] = useState<string>(typeof cellData === 'string' ? cellData : '')
  const id = (rowData as { id?: string | number } | undefined)?.id

  useEffect(() => {
    if (id == null) return
    if (!isActiveRawUploadStatus(status)) return
    return subscribeRawUploadStatus(id, (nextStatus) => {
      setStatus(nextStatus)
    })
  }, [id, status])

  const spinning = isActiveRawUploadStatus(status)
  return (
    <span aria-live="polite">
      {LABELS[status] ?? status}
      {spinning ? ' ⏳' : ''}
    </span>
  )
}
