import { useEffect, useRef, useState } from 'react'
import { Box, IconButton, Tooltip } from '@mui/material'
import { FullscreenExitOutlined, FullscreenOutlined } from '@mui/icons-material'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Device, Geofence, GeofenceShape } from '../../services/api'
import { isFreshGpsTimestamp, normalizeVerifiedGpsFix } from '../../services/gpsNormalization'
import GpsLogPanel from './GpsLogPanel'

export interface GeofenceDraft {
  type: GeofenceShape
  latitude: number | null
  longitude: number | null
  radius: number
  polygon: [number, number][]
}

export interface GeofenceMapLocation {
  latitude: number
  longitude: number
  timestamp: number | null
  accuracy: number | null
  verified: boolean
  isCurrent: boolean
  deviceId?: string
  gpsStatus?: string | null
  batteryPct?: number | null
}

export interface GeofenceRouteOption {
  id: string
  name: string
  points: [number, number][]
  distanceKm: number | null
  durationMinutes: number | null
}

export interface TravelledFix {
  position: [number, number]
  onRoute: boolean | null
  timestamp: number
}

const EMPTY_TRAVELLED_FIXES: TravelledFix[] = []
const MAX_ON_ROUTE_BREADCRUMBS = 400

const EMPTY_ROUTE_ENDPOINTS: { origin: [number, number] | null; destination: [number, number] | null } = {
  origin: null,
  destination: null,
}

interface GeofenceMapProps {
  device?: Device | null
  devices?: Device[]
  geofences: Geofence[]
  deviceLocation?: GeofenceMapLocation | null
  draft?: GeofenceDraft | null
  drawingMode?: boolean
  selectedGeofenceId?: number | string | null
  violationActive?: boolean
  /** Device is currently off the approved route (client corridor check or backend alert). */
  routeDeviationActive?: boolean
  focusRequest?: number
  /** Geofences picked by the user: drawn highlighted with a name label; the map fits them whenever the set changes. */
  highlightedGeofenceIds?: string[]
  onDraftChange?: (draft: GeofenceDraft) => void
  approvedRoute?: [number, number][]
  travelledRoute?: [number, number][]
  deviationRoute?: [number, number][][]
  /** Individual GPS fixes of the travelled path, drawn as breadcrumb dots (blue on route, red off route). */
  travelledFixes?: TravelledFix[]
  backendDeviationLocation?: [number, number] | null
  routeOptions?: GeofenceRouteOption[]
  selectedRouteId?: string
  approvedRouteId?: string | null
  onRouteSelect?: (routeId: string) => void
  fitRoutesRequest?: number
  pointPickMode?: 'origin' | 'destination' | null
  routeEndpoints?: { origin?: [number, number] | null; destination?: [number, number] | null }
  focusRoutePoint?: [number, number] | null
  onMapPointPick?: (point: [number, number], mode: 'origin' | 'destination') => void
}

const EMPTY_HIGHLIGHTS: string[] = []
/** User-picked geofences stay red (bold outline + name label tells them apart). */
const HIGHLIGHT_COLORS = ['#dc2626']

function fenceCenter(fence: Geofence): [number, number] | null {
  const lat = fence.center_latitude ?? fence.latitude
  const lon = fence.center_longitude ?? fence.longitude
  return lat != null && lon != null && Number.isFinite(lat) && Number.isFinite(lon)
    ? [lat, lon]
    : null
}

function fenceIsActive(fence: Geofence): boolean {
  return fence.active ?? fence.is_active ?? true
}

/** Semantic map palette shared by every layer on this map. */
const MAP_COLORS = {
  approved: '#0f9f6e',
  travelled: '#2563eb',
  deviation: '#d92d20',
  option: '#64748b',
  selected: '#7c3aed',
  inclusion: '#0f9f6e',
  exclusion: '#d92d20',
  disabled: '#94a3b8',
  violation: '#b42318',
  device: '#0b7fc7',
  stale: '#8492a6',
  destination: '#0f1d2e',
  draft: '#0b7fc7',
  radiusHandle: '#c27803',
} as const

/**
 * Draws a route line with a white casing underneath so it reads clearly over map tiles.
 * Returns the coloured (interactive) line so callers can bind tooltips / handlers to it.
 */
function addCasedPolyline(
  layer: L.LayerGroup,
  points: L.LatLngExpression[],
  options: { color: string; weight: number; opacity?: number; dashArray?: string },
): L.Polyline {
  L.polyline(points, {
    color: '#ffffff',
    weight: options.weight + 4,
    opacity: options.dashArray ? 0.75 : 0.9,
    lineCap: 'round',
    lineJoin: 'round',
    interactive: false,
  }).addTo(layer)
  return L.polyline(points, {
    color: options.color,
    weight: options.weight,
    opacity: options.opacity ?? 0.95,
    dashArray: options.dashArray,
    lineCap: 'round',
    lineJoin: 'round',
  }).addTo(layer)
}

function endpointMarker(position: L.LatLngExpression, fillColor: string, radius = 7): L.CircleMarker {
  return L.circleMarker(position, { radius, color: '#fff', weight: 3, fillColor, fillOpacity: 1 })
}

function handleIcon(color: string): L.DivIcon {
  return L.divIcon({
    className: 'geofence-map-handle',
    html: `<span style="display:block;width:14px;height:14px;border:2px solid #fff;border-radius:50%;background:${color};box-shadow:0 1px 4px rgba(15,29,46,0.35)"></span>`,
    iconSize: [14, 14],
  })
}

export default function GeofenceMap({
  device = null,
  devices = [],
  geofences,
  deviceLocation = null,
  draft = null,
  drawingMode = false,
  selectedGeofenceId = null,
  violationActive = false,
  routeDeviationActive = false,
  focusRequest = 0,
  highlightedGeofenceIds = EMPTY_HIGHLIGHTS,
  onDraftChange,
  approvedRoute = [],
  travelledRoute = [],
  deviationRoute = [],
  travelledFixes = EMPTY_TRAVELLED_FIXES,
  backendDeviationLocation = null,
  routeOptions = [],
  selectedRouteId = '',
  approvedRouteId = null,
  onRouteSelect,
  fitRoutesRequest = 0,
  pointPickMode = null,
  routeEndpoints = EMPTY_ROUTE_ENDPOINTS,
  focusRoutePoint = null,
  onMapPointPick,
}: GeofenceMapProps) {
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  /** Index into travelledFixes picked from the GPS log or by clicking a breadcrumb dot. */
  const [selectedFixIndex, setSelectedFixIndex] = useState<number | null>(null)
  const map = useRef<L.Map | null>(null)
  const overlays = useRef<L.LayerGroup | null>(null)
  const highlightLayer = useRef<L.LayerGroup | null>(null)
  const draftRef = useRef(draft)
  const drawingModeRef = useRef(drawingMode)
  const onDraftChangeRef = useRef(onDraftChange)
  const pointPickModeRef = useRef(pointPickMode)
  const onMapPointPickRef = useRef(onMapPointPick)
  const onRouteSelectRef = useRef(onRouteSelect)
  const hasInitialFit = useRef(false)
  const previousSelectedGeofenceId = useRef<string | null>(null)
  const previousFocusRequest = useRef(focusRequest)
  const previousHighlightKey = useRef(highlightedGeofenceIds.join(','))
  const previousRouteFitRequest = useRef(fitRoutesRequest)

  useEffect(() => {
    draftRef.current = draft
    drawingModeRef.current = drawingMode
    onDraftChangeRef.current = onDraftChange
    pointPickModeRef.current = pointPickMode
    onMapPointPickRef.current = onMapPointPick
    onRouteSelectRef.current = onRouteSelect
  }, [draft, drawingMode, onDraftChange, pointPickMode, onMapPointPick, onRouteSelect])

  // Track browser fullscreen (button, Esc key or F11 exit) so the map resizes and the icon flips.
  useEffect(() => {
    const handleChange = () => {
      setIsFullscreen(document.fullscreenElement !== null && document.fullscreenElement === root.current)
      requestAnimationFrame(() => map.current?.invalidateSize({ pan: false }))
    }
    document.addEventListener('fullscreenchange', handleChange)
    return () => document.removeEventListener('fullscreenchange', handleChange)
  }, [])

  useEffect(() => {
    if (!canvas.current) return
    const instance = L.map(canvas.current).setView([20.5937, 78.9629], 5)
    const gpsPane = instance.createPane('gpsLocation')
    gpsPane.style.zIndex = '650'
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(instance)
    overlays.current = L.layerGroup().addTo(instance)
    highlightLayer.current = L.layerGroup().addTo(instance)
    instance.on('click', event => {
      const pickMode = pointPickModeRef.current
      if (pickMode) {
        const latitude = event.latlng.lat
        const longitude = event.latlng.lng
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
            latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return
        const point: [number, number] = [latitude, longitude]
        onMapPointPickRef.current?.(point, pickMode)
        return
      }
      const currentDraft = draftRef.current
      if (!drawingModeRef.current || !currentDraft) return
      const next = currentDraft.type === 'CIRCLE'
        ? { ...currentDraft, latitude: event.latlng.lat, longitude: event.latlng.lng }
        : { ...currentDraft, polygon: [...currentDraft.polygon, [event.latlng.lat, event.latlng.lng] as [number, number]] }
      onDraftChangeRef.current?.(next)
    })
    map.current = instance
    const observer = new ResizeObserver(() => instance.invalidateSize({ pan: false }))
    observer.observe(canvas.current)
    const frame = requestAnimationFrame(() => instance.invalidateSize())

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      instance.remove()
      map.current = null
      overlays.current = null
      highlightLayer.current = null
    }
  }, [])

  useEffect(() => {
    const instance = map.current
    if (!instance || !focusRoutePoint) return
    instance.setView(focusRoutePoint, Math.max(instance.getZoom(), 15), { animate: true })
  }, [focusRoutePoint])

  useEffect(() => {
    const instance = map.current
    const layer = overlays.current
    if (!instance || !layer) return
    layer.clearLayers()
    const bounds: L.LatLngExpression[] = []

    if (!device) devices.forEach(item => {
      const fix = normalizeVerifiedGpsFix(item)
      if (!fix) return
      const position: [number, number] = [fix.latitude, fix.longitude]
      bounds.push(position)
      const current = isFreshGpsTimestamp(fix.timestamp)
      L.circleMarker(position, {
        radius: 6,
        color: '#fff',
        weight: 2,
        fillColor: current ? MAP_COLORS.device : MAP_COLORS.stale,
        fillOpacity: 1,
      })
        .bindTooltip(`${item.device_name ?? item.serial_number ?? String(item.id)} · ${current ? 'GPS fix' : 'Last verified GPS'}`)
        .addTo(layer)
    })

    geofences.forEach(fence => {
      const center = fenceCenter(fence)
      const coords = fence.polygon_coordinates
      const active = fenceIsActive(fence)
      const selected = String(fence.id) === String(selectedGeofenceId)
      const violated = selected && violationActive
      const highlightIndex = highlightedGeofenceIds.indexOf(String(fence.id))
      const highlighted = highlightIndex >= 0
      const color = violated
        ? MAP_COLORS.violation
        : highlighted
          ? HIGHLIGHT_COLORS[highlightIndex % HIGHLIGHT_COLORS.length]
          : !active ? MAP_COLORS.disabled : fence.fence_type?.toLowerCase() === 'inclusion' ? MAP_COLORS.inclusion : MAP_COLORS.exclusion
      const fenceStyle: L.PathOptions = {
        color,
        fillColor: color,
        fillOpacity: violated ? 0.2 : highlighted ? 0.2 : selected ? 0.14 : active ? 0.1 : 0.05,
        weight: highlighted ? 4 : violated || selected ? 3 : 2,
        opacity: highlighted || active ? 0.95 : 0.7,
        dashArray: active || highlighted ? undefined : '4 6',
      }
      const popup = document.createElement('div')
      const title = document.createElement('strong')
      title.textContent = fence.name
      const details = document.createElement('div')
      details.textContent = `${fence.type ?? 'CIRCLE'} · ${fence.fence_type} · ${active ? 'Active' : 'Disabled'}`
      popup.append(title, details)

      if ((fence.type ?? 'CIRCLE').toUpperCase() === 'POLYGON' && coords?.length) {
        const polygonBounds = coords.map(([lat, lon]) => [lat, lon] as [number, number])
        bounds.push(...polygonBounds)
        const polygon = L.polygon(polygonBounds, fenceStyle).bindPopup(popup).addTo(layer)
        if (highlighted) {
          polygon.bindTooltip(fence.name, { permanent: true, direction: 'top', className: 'gf-fence-label', offset: [0, -4] })
        }
      } else if (center) {
        bounds.push(center)
        const circle = L.circle(center, {
          ...fenceStyle,
          radius: fence.radius_meters ?? fence.radius_m ?? 500,
        }).bindPopup(popup).addTo(layer)
        if (highlighted) {
          // Name label + centre dot so each picked geofence is easy to tell apart.
          circle.bindTooltip(fence.name, { permanent: true, direction: 'top', className: 'gf-fence-label', offset: [0, -4] })
          L.circleMarker(center, { radius: 4, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1, interactive: false }).addTo(layer)
        }
        const circleBounds = circle.getBounds()
        bounds.push(circleBounds.getSouthWest(), circleBounds.getNorthEast())
      }
    })

    const validRouteOptions = routeOptions.filter(route => route.points.length > 1)
    validRouteOptions.forEach(route => {
      bounds.push(...route.points)
      const approved = route.id === approvedRouteId
      const selected = route.id === selectedRouteId
      const color = approved ? MAP_COLORS.approved : selected ? MAP_COLORS.selected : MAP_COLORS.option
      const polyline = addCasedPolyline(layer, route.points, {
        color,
        weight: selected || approved ? 6 : 4,
        opacity: selected || approved ? 0.96 : 0.7,
        dashArray: selected || approved ? undefined : '2 9',
      })
      const distance = route.distanceKm == null ? '' : ` · ${route.distanceKm} km`
      const eta = route.durationMinutes == null ? '' : ` · ${route.durationMinutes} min`
      polyline.bindTooltip(`${route.name}${distance}${eta}${approved ? ' · approved' : selected ? ' · selected' : ''}`)
      if (!approvedRouteId) polyline.on('click', event => {
        L.DomEvent.stopPropagation(event)
        onRouteSelectRef.current?.(route.id)
      })
    })
    if (approvedRoute.length > 1 && validRouteOptions.length === 0) {
      bounds.push(...approvedRoute)
      addCasedPolyline(layer, approvedRoute, { color: MAP_COLORS.approved, weight: 6, opacity: 0.96 }).bindTooltip('Approved route')
    }
    if (validRouteOptions.length > 0) {
      const origin = validRouteOptions.find(route => route.id === selectedRouteId)?.points[0] ?? validRouteOptions[0].points[0]
      const destination = validRouteOptions.find(route => route.id === selectedRouteId)?.points.at(-1) ?? validRouteOptions[0].points.at(-1)
      if (origin) endpointMarker(origin, MAP_COLORS.approved).bindTooltip('Journey origin').addTo(layer)
      if (destination) endpointMarker(destination, MAP_COLORS.destination).bindTooltip('Journey destination').addTo(layer)
    }
    if (validRouteOptions.length === 0 && routeEndpoints.origin) {
      bounds.push(routeEndpoints.origin)
      endpointMarker(routeEndpoints.origin, MAP_COLORS.approved, 8).bindTooltip('Selected origin').addTo(layer)
    }
    if (validRouteOptions.length === 0 && routeEndpoints.destination) {
      bounds.push(routeEndpoints.destination)
      endpointMarker(routeEndpoints.destination, MAP_COLORS.destination, 8).bindTooltip('Selected destination').addTo(layer)
    }
    if (travelledRoute.length > 1) {
      bounds.push(...travelledRoute)
      addCasedPolyline(layer, travelledRoute, { color: MAP_COLORS.travelled, weight: 4, opacity: 0.92 }).bindTooltip('Device route')
    }
    deviationRoute.forEach(segment => {
      if (segment.length > 1) {
        bounds.push(...segment)
        addCasedPolyline(layer, segment, { color: MAP_COLORS.deviation, weight: 6, opacity: 0.96 }).bindTooltip('Route deviation')
      }
    })
    // GPS breadcrumbs: every fix as a dot — blue on the approved route, red when off it.
    // All off-route fixes are drawn; long on-route trails are thinned to keep the map responsive.
    if (travelledFixes.length > 0) {
      const onRouteCount = travelledFixes.filter(fix => fix.onRoute !== false).length
      const step = Math.max(1, Math.ceil(onRouteCount / MAX_ON_ROUTE_BREADCRUMBS))
      let onRouteIndex = 0
      travelledFixes.forEach((fix, index) => {
        const off = fix.onRoute === false
        const isLast = index === travelledFixes.length - 1
        if (!off && !isLast) {
          onRouteIndex += 1
          if (onRouteIndex % step !== 0) return
        }
        L.circleMarker(fix.position, {
          radius: off ? 5 : 4,
          color: '#ffffff',
          weight: 1.5,
          fillColor: off ? MAP_COLORS.deviation : MAP_COLORS.travelled,
          fillOpacity: 1,
        })
          .bindTooltip(`${new Date(fix.timestamp).toLocaleTimeString()} · ${fix.position[0].toFixed(6)}, ${fix.position[1].toFixed(6)} · ${off ? 'Off approved route' : fix.onRoute ? 'On approved route' : 'GPS fix'}`)
          .on('click', () => setSelectedFixIndex(index))
          .addTo(layer)
      })
    }

    const selectedFix = deviceLocation

    if (selectedFix) {
      const position: [number, number] = [selectedFix.latitude, selectedFix.longitude]
      bounds.push(position)
      const deviceName = device?.device_name ?? device?.serial_number ?? device?.device_id ?? 'Selected device'
      const locationLabel = selectedFix.verified
        ? selectedFix.isCurrent ? 'Current verified GPS' : 'Last verified GPS'
        : 'Last-known GPS (stale)'
      const locationTime = selectedFix.timestamp === null
        ? ''
        : ` · ${new Date(selectedFix.timestamp).toLocaleString()}`
      const accuracy = selectedFix.accuracy === null ? '' : ` · ±${Math.round(selectedFix.accuracy)} m`
      const popup = document.createElement('div')
      const title = document.createElement('strong')
      title.textContent = deviceName
      const details = [
        `Device ID: ${selectedFix.deviceId ?? device?.device_id ?? 'Unavailable'}`,
        `GPS time: ${selectedFix.timestamp === null ? 'Unavailable' : new Date(selectedFix.timestamp).toLocaleString()}`,
        `GPS status: ${selectedFix.gpsStatus ?? (selectedFix.isCurrent ? 'Valid' : 'No current fix')}`,
        `Battery: ${selectedFix.batteryPct == null ? 'Unavailable' : `${Math.round(selectedFix.batteryPct)}%`}`,
        `Location: ${locationLabel}`,
      ]
      popup.append(title)
      details.forEach(text => {
        const row = document.createElement('div')
        row.textContent = text
        popup.append(row)
      })
      const live = selectedFix.isCurrent && selectedFix.verified
      // Priority: off-route (red) > geofence violation (red) > live GPS (blue) > stale (gray).
      const alarmState = routeDeviationActive || violationActive
      const markerColor = routeDeviationActive
        ? MAP_COLORS.deviation
        : violationActive ? MAP_COLORS.violation : live ? MAP_COLORS.device : MAP_COLORS.stale
      L.circleMarker(position, {
        pane: 'gpsLocation',
        radius: alarmState ? 24 : 20,
        stroke: alarmState,
        color: markerColor,
        weight: 1.5,
        opacity: 0.5,
        fillColor: markerColor,
        fillOpacity: alarmState ? 0.24 : live ? 0.18 : 0.12,
        interactive: false,
        className: alarmState ? 'gf-device-halo gf-device-halo--alarm' : live ? 'gf-device-halo' : '',
      }).addTo(layer)
      L.circleMarker(position, {
        pane: 'gpsLocation',
        radius: 8,
        color: '#fff',
        weight: 3,
        fillColor: markerColor,
        fillOpacity: 1,
      })
        .bindTooltip(`${deviceName} · ${routeDeviationActive ? 'OFF APPROVED ROUTE · ' : ''}${locationLabel}${locationTime}${accuracy}`)
        .bindPopup(popup)
        .addTo(layer)
    }

    if (backendDeviationLocation) {
      L.circleMarker(backendDeviationLocation, {
        pane: 'gpsLocation',
        radius: 16,
        stroke: false,
        fillColor: MAP_COLORS.deviation,
        fillOpacity: 0.18,
        interactive: false,
      }).addTo(layer)
      L.circleMarker(backendDeviationLocation, {
        pane: 'gpsLocation',
        radius: 8,
        color: '#fff',
        weight: 3,
        fillColor: MAP_COLORS.deviation,
        fillOpacity: 1,
      }).bindTooltip('Backend-confirmed route deviation').addTo(layer)
    }

    if (draft) {
      if (draft.type === 'CIRCLE' && draft.latitude != null && draft.longitude != null) {
        const center: [number, number] = [draft.latitude, draft.longitude]
        const circle = L.circle(center, {
          radius: draft.radius,
          color: MAP_COLORS.draft,
          fillColor: MAP_COLORS.draft,
          fillOpacity: 0.1,
          dashArray: '6 6',
          weight: 2,
        }).addTo(layer)
        bounds.push(center)
        const centerMarker = L.marker(center, {
          draggable: true,
          icon: handleIcon(MAP_COLORS.draft),
        }).addTo(layer)
        centerMarker.on('dragend', event => {
          const position = (event.target as L.Marker).getLatLng()
          onDraftChangeRef.current?.({ ...draft, latitude: position.lat, longitude: position.lng })
        })
        const radiusHandleLat = draft.latitude + draft.radius / 111320
        const radiusMarker = L.marker([radiusHandleLat, draft.longitude], {
          draggable: true,
          icon: handleIcon(MAP_COLORS.radiusHandle),
        }).addTo(layer)
        radiusMarker.on('dragend', event => {
          const position = (event.target as L.Marker).getLatLng()
          const nextRadius = Math.max(10, Math.round(instance.distance(center, position)))
          onDraftChangeRef.current?.({ ...draft, radius: nextRadius })
        })
        circle.bindTooltip('Drag blue handle to move center; amber handle to change radius')
      } else if (draft.type === 'POLYGON' && draft.polygon.length) {
        const polygon = L.polygon(draft.polygon, {
          color: MAP_COLORS.draft,
          fillColor: MAP_COLORS.draft,
          fillOpacity: 0.1,
          dashArray: '6 6',
          weight: 2,
        }).addTo(layer)
        bounds.push(...draft.polygon)
        draft.polygon.forEach(([lat, lon], index) => {
          L.marker([lat, lon], {
            draggable: true,
            icon: handleIcon(MAP_COLORS.draft),
          }).addTo(layer).on('dragend', event => {
            const position = (event.target as L.Marker).getLatLng()
            const nextPolygon = draft.polygon.map((point, pointIndex) =>
              pointIndex === index ? [position.lat, position.lng] as [number, number] : point
            )
            onDraftChangeRef.current?.({ ...draft, polygon: nextPolygon })
          })
        })
        if (draft.polygon.length >= 3) polygon.bindTooltip('Drag a blue vertex to adjust the boundary')
      }
    }

    const selectionKey = selectedGeofenceId == null ? null : String(selectedGeofenceId)
    const selectionChanged = selectionKey !== previousSelectedGeofenceId.current
    previousSelectedGeofenceId.current = selectionKey
    const focusRequested = focusRequest !== previousFocusRequest.current
    previousFocusRequest.current = focusRequest
    const highlightKey = highlightedGeofenceIds.join(',')
    const highlightChanged = highlightKey !== previousHighlightKey.current
    previousHighlightKey.current = highlightKey
    const fitRoutesRequested = fitRoutesRequest !== previousRouteFitRequest.current
    previousRouteFitRequest.current = fitRoutesRequest
    const selectedFence = selectedGeofenceId == null
      ? null
      : geofences.find(item => String(item.id) === String(selectedGeofenceId))
    const selectedCenter = selectedFence ? fenceCenter(selectedFence) : null

    if (focusRequested && selectedFix) {
      instance.setView(
        [selectedFix.latitude, selectedFix.longitude],
        Math.max(instance.getZoom(), 15),
        { animate: true },
      )
    } else if (fitRoutesRequested && (validRouteOptions.length > 0 || approvedRoute.length > 0)) {
      const routeBounds = validRouteOptions.length > 0
        ? validRouteOptions.flatMap(route => route.points)
        : approvedRoute
      instance.fitBounds(L.latLngBounds(routeBounds), { padding: [52, 52], maxZoom: 14, animate: true })
      hasInitialFit.current = true
    } else if (!hasInitialFit.current) {
      if (selectedCenter) {
        instance.setView(selectedCenter, 15)
        hasInitialFit.current = true
      } else if (bounds.length > 0) {
        instance.fitBounds(L.latLngBounds(bounds), { padding: [32, 32], maxZoom: 15 })
        hasInitialFit.current = true
      } else if (selectedFix) {
        instance.setView([selectedFix.latitude, selectedFix.longitude], 17)
        hasInitialFit.current = true
      }
    } else if (highlightChanged && highlightedGeofenceIds.length > 0) {
      // User-picked geofences: frame exactly those (e.g. Office location + Home).
      let fenceBounds: L.LatLngBounds | null = null
      geofences.filter(fence => highlightedGeofenceIds.includes(String(fence.id))).forEach(fence => {
        const center = fenceCenter(fence)
        const polygon = fence.polygon_coordinates ?? []
        const extent = String(fence.type ?? 'CIRCLE').toUpperCase() === 'POLYGON' && polygon.length >= 3
          ? L.latLngBounds(polygon)
          : center
            ? L.latLng(center).toBounds(Math.max(Number(fence.radius_meters ?? fence.radius_m ?? 50), 10) * 2)
            : null
        if (extent) fenceBounds = fenceBounds ? fenceBounds.extend(extent) : extent
      })
      if (fenceBounds) instance.fitBounds(fenceBounds, { padding: [48, 48], maxZoom: 17 })
    } else if (highlightChanged && bounds.length > 0) {
      // Selection cleared: zoom back out to show every geofence again.
      instance.fitBounds(L.latLngBounds(bounds), { padding: [32, 32], maxZoom: 15 })
    } else if (selectionChanged && selectedCenter) {
      instance.setView(selectedCenter, 15)
    }
  }, [approvedRoute, approvedRouteId, backendDeviationLocation, device, deviceLocation, devices, draft, focusRequest, fitRoutesRequest, highlightedGeofenceIds, geofences, selectedGeofenceId, violationActive, routeDeviationActive, travelledRoute, deviationRoute, travelledFixes, routeOptions, selectedRouteId, routeEndpoints])

  const activeFixIndex = selectedFixIndex !== null && selectedFixIndex < travelledFixes.length ? selectedFixIndex : null
  const activeFix = activeFixIndex === null ? null : travelledFixes[activeFixIndex]
  const activeFixLat = activeFix?.position[0] ?? null
  const activeFixLng = activeFix?.position[1] ?? null
  const activeFixOff = activeFix?.onRoute === false

  // Ring around the fix picked in the GPS log / on the map.
  useEffect(() => {
    const layer = highlightLayer.current
    if (!layer) return
    layer.clearLayers()
    if (activeFixLat === null || activeFixLng === null) return
    const color = activeFixOff ? MAP_COLORS.deviation : MAP_COLORS.travelled
    L.circleMarker([activeFixLat, activeFixLng], {
      pane: 'gpsLocation',
      radius: 13,
      color,
      weight: 3,
      fillColor: color,
      fillOpacity: 0.18,
      interactive: false,
      className: 'gf-log-highlight',
    }).addTo(layer)
  }, [activeFixLat, activeFixLng, activeFixOff])

  const selectFixFromLog = (index: number) => {
    setSelectedFixIndex(index)
    const fix = travelledFixes[index]
    const instance = map.current
    if (!fix || !instance) return
    instance.setView(fix.position, Math.max(instance.getZoom(), 17), { animate: true })
  }

  const showGpsLog = travelledFixes.length > 0 || deviceLocation !== null

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {})
    } else {
      void root.current?.requestFullscreen().catch(() => {})
    }
  }

  return (
    <Box
      ref={root}
      sx={{
        position: 'relative',
        width: '100%',
        zIndex: 0,
        backgroundColor: '#eef2f6',
        '&:fullscreen': { width: '100vw', height: '100vh' },
      }}
    >
      <Box
        ref={canvas}
        aria-label="Map showing devices and configured geofences"
        sx={{
          width: '100%',
          height: isFullscreen ? '100vh' : { xs: 340, md: 500 },
          borderRadius: 0,
          overflow: 'hidden',
          zIndex: 0,
          cursor: drawingMode || pointPickMode ? 'crosshair' : 'grab',
        }}
      />
      <Tooltip title={isFullscreen ? 'Exit full screen' : 'Full screen'} placement="left">
        <IconButton
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? 'Exit full screen map' : 'Expand map to full screen'}
          sx={{
            position: 'absolute',
            top: 10,
            right: 10,
            zIndex: 1000,
            width: 36,
            height: 36,
            borderRadius: '10px',
            backgroundColor: 'var(--tg-surface)',
            border: '1px solid var(--tg-border)',
            boxShadow: 'var(--tg-shadow-md)',
            color: 'var(--tg-text-secondary)',
            '&:hover': { backgroundColor: 'var(--tg-surface-muted)', color: 'var(--tg-text)' },
          }}
        >
          {isFullscreen ? <FullscreenExitOutlined fontSize="small" /> : <FullscreenOutlined fontSize="small" />}
        </IconButton>
      </Tooltip>
      {showGpsLog && (
        <GpsLogPanel fixes={travelledFixes} selectedIndex={activeFixIndex} onSelect={selectFixFromLog} />
      )}
    </Box>
  )
}
