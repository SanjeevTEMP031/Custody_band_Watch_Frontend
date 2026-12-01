import { useEffect, useRef, useState } from 'react'
import { Box, IconButton, Tooltip } from '@mui/material'
import { CheckOutlined, ContentCopyOutlined, ExpandLessOutlined, ExpandMoreOutlined } from '@mui/icons-material'
import type { TravelledFix } from './GeofenceMap'

interface GpsLogPanelProps {
  fixes: TravelledFix[]
  selectedIndex: number | null
  onSelect: (index: number) => void
}

type LogFilter = 'all' | 'off'

function metresBetween([lat1, lon1]: [number, number], [lat2, lon2]: [number, number]): number {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLon = (lon2 - lon1) * rad
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function statusOf(fix: TravelledFix): { label: string; className: string } {
  if (fix.onRoute === false) return { label: 'OFF', className: 'gf-log-tag gf-log-tag--off' }
  if (fix.onRoute === true) return { label: 'ON', className: 'gf-log-tag gf-log-tag--on' }
  return { label: 'GPS', className: 'gf-log-tag' }
}

/** Overlay listing every GPS fix plotted on the map (newest first), linked to the map dots. */
export default function GpsLogPanel({ fixes, selectedIndex, onSelect }: GpsLogPanelProps) {
  const [open, setOpen] = useState(true)
  const [filter, setFilter] = useState<LogFilter>('all')
  const [copied, setCopied] = useState<number | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const offCount = fixes.filter(fix => fix.onRoute === false).length
  const rows = fixes
    .map((fix, index) => ({ fix, index }))
    .filter(row => filter === 'all' || row.fix.onRoute === false)
    .reverse()

  // When a dot is clicked on the map, bring its log row into view.
  useEffect(() => {
    if (selectedIndex === null || !open) return
    const row = listRef.current?.querySelector<HTMLElement>(`[data-fix-index="${selectedIndex}"]`)
    row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selectedIndex, open])

  const copy = (index: number, fix: TravelledFix) => {
    const text = `${fix.position[0].toFixed(6)}, ${fix.position[1].toFixed(6)}`
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(index)
      window.setTimeout(() => setCopied(current => (current === index ? null : current)), 1200)
    }).catch(() => {})
  }

  return (
    <Box
      className={`gf-log${open ? '' : ' gf-log--collapsed'}`}
      // Keep map drag / scroll-zoom from firing while interacting with the panel.
      onWheel={event => event.stopPropagation()}
      onMouseDown={event => event.stopPropagation()}
      onDoubleClick={event => event.stopPropagation()}
      onClick={event => event.stopPropagation()}
    >
      <div className="gf-log-head">
        <span className="gf-log-live" aria-hidden />
        <strong>GPS log</strong>
        <span className="gf-log-count">{fixes.length} fixes{offCount > 0 ? ` · ${offCount} off route` : ''}</span>
        <Tooltip title={open ? 'Collapse log' : 'Expand log'}>
          <IconButton size="small" onClick={() => setOpen(value => !value)} aria-label={open ? 'Collapse GPS log' : 'Expand GPS log'}>
            {open ? <ExpandMoreOutlined fontSize="small" /> : <ExpandLessOutlined fontSize="small" />}
          </IconButton>
        </Tooltip>
      </div>
      {open && (
        <>
          <div className="gf-log-filters" role="tablist" aria-label="Filter GPS log">
            <button type="button" className={filter === 'all' ? 'is-active' : ''} onClick={() => setFilter('all')}>All</button>
            <button type="button" className={filter === 'off' ? 'is-active' : ''} onClick={() => setFilter('off')}>Off route ({offCount})</button>
          </div>
          <div className="gf-log-cols" aria-hidden>
            <span>Time</span><span>Latitude</span><span>Longitude</span><span>Δ m</span><span />
          </div>
          <div className="gf-log-list" ref={listRef}>
            {rows.length === 0 && (
              <div className="gf-log-empty">{fixes.length === 0 ? 'Waiting for GPS fixes…' : 'No off-route fixes.'}</div>
            )}
            {rows.map(({ fix, index }) => {
              const status = statusOf(fix)
              const step = index > 0 ? Math.round(metresBetween(fixes[index - 1].position, fix.position)) : null
              return (
                <div
                  key={`${fix.timestamp}-${index}`}
                  data-fix-index={index}
                  className={`gf-log-row${fix.onRoute === false ? ' is-off' : ''}${selectedIndex === index ? ' is-selected' : ''}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelect(index)}
                  onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(index) } }}
                  title="Show this point on the map"
                >
                  <span className="gf-log-time">
                    <span className={status.className}>{status.label}</span>
                    {new Date(fix.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                  <span className="gf-log-num">{fix.position[0].toFixed(6)}</span>
                  <span className="gf-log-num">{fix.position[1].toFixed(6)}</span>
                  <span className="gf-log-num gf-log-step">{step === null ? '—' : step}</span>
                  <span className="gf-log-actions">
                    <Tooltip title={copied === index ? 'Copied' : 'Copy lat, lng'}>
                      <IconButton
                        size="small"
                        aria-label="Copy coordinates"
                        onClick={event => { event.stopPropagation(); copy(index, fix) }}
                      >
                        {copied === index ? <CheckOutlined sx={{ fontSize: 14 }} /> : <ContentCopyOutlined sx={{ fontSize: 14 }} />}
                      </IconButton>
                    </Tooltip>
                  </span>
                </div>
              )
            })}
          </div>
        </>
      )}
    </Box>
  )
}
