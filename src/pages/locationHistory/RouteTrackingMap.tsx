import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Box, IconButton, Tooltip, Typography } from '@mui/material'
import {
  Maximize2,
  Minimize2,
  Navigation,
  MapPin,
  Flag,
  Crosshair,
  Search,
  Sparkles,
} from 'lucide-react'
import { isValidGpsCoord, type TripPoint, type TripRecord } from '../../lib/firebase'
import {
  buildGpsTrailSegments,
  DEFAULT_GPS_TRAIL_FILTERS,
  type GpsTrailPoint,
} from '../../services/gpsTrail'
import { getRoute, getMultiPointRoute, geocode, type Coords, type RouteData } from './RouteMap'
import './locationHistory.css'

import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'

// Fix Leaflet's default marker icons under Vite
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
})

export type MapTileProvider = 'standard' | 'humanitarian' | 'voyager'
export type PathStyleOption = 'purple-dotted' | 'blue-solid' | 'both'

type DrawableTrailPoint =
  Omit<TripPoint, 'timestamp'> &
  Omit<GpsTrailPoint, 'timestamp'> & { timestamp: number }

function getDrawableTrailSegments(points: TripPoint[]): TripPoint[][] {
  const trailPoints = points
    .map((point) => {
      const timestamp = Date.parse(point.timestamp)
      return Number.isFinite(timestamp)
        ? {
            ...point,
            timestamp,
            accuracy: point.accuracy_m ?? null,
            key: `${timestamp}|${point.latitude}|${point.longitude}`,
          }
        : null
    })
    .filter((point): point is DrawableTrailPoint => point !== null)
    .sort((first, second) => first.timestamp - second.timestamp)
  const segments = buildGpsTrailSegments(trailPoints, DEFAULT_GPS_TRAIL_FILTERS)
  return segments.map((segment) => segment.map((point) => ({
    latitude: point.latitude,
    longitude: point.longitude,
    timestamp: new Date(point.timestamp).toISOString(),
    speed_kmh: point.speed_kmh,
    heading: point.heading,
    accuracy_m: point.accuracy_m,
    battery_pct: point.battery_pct,
  })))
}

const TILE_PROVIDERS: Record<MapTileProvider, { name: string; url: string; attribution: string }> = {
  standard: {
    name: 'Standard OSM',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  },
  humanitarian: {
    name: 'Humanitarian',
    url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, HOT',
  },
  voyager: {
    name: 'Voyager',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; CARTO',
  },
}

interface RouteTrackingMapProps {
  trip: TripRecord | null
  points?: TripPoint[]
  routes?: Array<{
    id: string
    label: string
    color: string
    status: TripRecord['status']
    points: TripPoint[]
  }>
  routeColor?: string
  playbackPoint?: TripPoint | null
  currentLocation?: {
    latitude: number
    longitude: number
    speed_kmh?: number | null
    heading?: number | null
    timestamp?: string
    gpsStatus?: string | null
    isCurrent?: boolean
  } | null
  monitoringRoutes?: Array<{
    id: string
    label: string
    coordinates: [number, number][]
    selected?: boolean
  }>
  actualTravelledPath?: TripPoint[]
  fitBoundsKey?: string
  height?: string | number
  autoFitOnUpdate?: boolean
}

/** Semantic map palette (matches the geofence console). */
const MAP_COLORS = {
  travelled: '#2563eb',
  approved: '#0f9f6e',
  option: '#64748b',
  live: '#0b7fc7',
  stale: '#8492a6',
  roadEstimate: '#7c3aed',
} as const

function createStartIcon(): L.DivIcon {
  return L.divIcon({
    className: 'trip-start-marker',
    html: '<div class="rtm-pin rtm-pin--start">Start</div>',
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}

function createEndIcon(distanceKm?: number): L.DivIcon {
  const distLabel = distanceKm != null ? ` · ${distanceKm.toFixed(1)} km` : ''
  return L.divIcon({
    className: 'trip-end-marker',
    html: `<div class="rtm-pin rtm-pin--end">End${distLabel}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}

function createCurrentLocationIcon(heading?: number | null, color: string = MAP_COLORS.live): L.DivIcon {
  const rot = heading != null && Number.isFinite(heading) ? heading : 0
  const stale = color === MAP_COLORS.stale
  return L.divIcon({
    className: 'trip-current-marker',
    html: `
      <div class="rtm-live${stale ? ' rtm-live--stale' : ''}" style="color: ${color};">
        <div class="rtm-live-halo"></div>
        <div class="rtm-live-ping"></div>
        <div class="rtm-live-dot">
          <div class="rtm-live-arrow" style="transform: rotate(${rot}deg);"></div>
        </div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  })
}

/** White casing under a route line so it reads clearly over any tile style. */
function addRouteCasing(group: L.LayerGroup, coordinates: L.LatLngExpression[], weight: number): void {
  L.polyline(coordinates, {
    color: '#ffffff',
    weight: weight + 4,
    opacity: 0.9,
    lineCap: 'round',
    lineJoin: 'round',
    interactive: false,
  }).addTo(group)
}

export default function RouteTrackingMap({
  trip,
  points,
  routes,
  routeColor = '#2563eb',
  playbackPoint = null,
  currentLocation,
  monitoringRoutes,
  actualTravelledPath = [],
  fitBoundsKey,
  height = 540,
  autoFitOnUpdate = true,
}: RouteTrackingMapProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapInstanceRef = useRef<L.Map | null>(null)
  const tileLayerRef = useRef<L.TileLayer | null>(null)
  const polylineHaloRef = useRef<L.Polyline | null>(null)
  const polylineMainRef = useRef<L.Polyline | null>(null)
  const polylineOsrmRef = useRef<L.Polyline | null>(null)
  const markerGroupRef = useRef<L.LayerGroup | null>(null)
  const playbackMarkerGroupRef = useRef<L.LayerGroup | null>(null)
  const tripRouteGroupRef = useRef<L.LayerGroup | null>(null)
  const lastFittedTripIdRef = useRef<string | null>(null)
  const lastFitBoundsKeyRef = useRef<string | undefined>(undefined)

  const [mapStyle, setMapStyle] = useState<MapTileProvider>('standard')
  const [pathStyle, setPathStyle] = useState<PathStyleOption>('blue-solid')
  const [isFullscreen, setIsFullscreen] = useState(false)

  // OSRM Driving Route State
  const [osrmRoute, setOsrmRoute] = useState<RouteData | null>(null)
  const [osrmLoading, setOsrmLoading] = useState<boolean>(false)

  // Interactive Route Search / Planning State
  const [showSearch, setShowSearch] = useState<boolean>(false)
  const [searchFrom, setSearchFrom] = useState<string>('Hitech City, Hyderabad')
  const [searchTo, setSearchTo] = useState<string>('Charminar, Hyderabad')
  const [searchPoints, setSearchPoints] = useState<{ a: Coords; b: Coords } | null>(null)
  const [searchRoute, setSearchRoute] = useState<RouteData | null>(null)
  const [searchLoading, setSearchLoading] = useState<boolean>(false)
  const [searchError, setSearchError] = useState<string>('')

  // Consolidate route points from prop or trip
  const routePoints = routes ? [] : points ?? trip?.route_points ?? []
  const gpsRouteSegments = getDrawableTrailSegments(
    routePoints.filter((point) => isValidGpsCoord(point.latitude, point.longitude))
  )
  const validRoute = gpsRouteSegments.flat()
  const routeSignature = validRoute.map((point) =>
    `${point.latitude},${point.longitude},${point.timestamp}`
  ).join('|')
  const hasMultiTripPoints = Boolean(
    routes?.some((route) => route.points.some((point) => isValidGpsCoord(point.latitude, point.longitude)))
  )

  // Determine start, end, and current locations
  const startCoord = validRoute.length > 0 ? validRoute[0] : null
  const isTripCompleted = trip?.status === 'completed'
  const recordedEndCoord = trip?.end_location &&
    isValidGpsCoord(trip.end_location.latitude, trip.end_location.longitude)
    ? {
        ...trip.end_location,
        timestamp: trip.end_location.timestamp ?? '',
      }
    : null
  const endCoord = isTripCompleted
    ? recordedEndCoord ?? validRoute[validRoute.length - 1] ?? null
    : null

  const liveCoord =
    currentLocation && isValidGpsCoord(currentLocation.latitude, currentLocation.longitude)
      ? currentLocation
      : trip?.current_location && isValidGpsCoord(trip.current_location.latitude, trip.current_location.longitude)
      ? trip.current_location
      : !isTripCompleted && validRoute.length > 0
      ? validRoute[validRoute.length - 1]
      : null

  // 1. Initialize Map with both OSRM Dotted Purple and Blue polyline layers
  useEffect(() => {
    if (!mapContainerRef.current) return

    const initialCenter: [number, number] =
      validRoute.length > 0
        ? [validRoute[0].latitude, validRoute[0].longitude]
        : [20.5937, 78.9629]

    const initialZoom = validRoute.length > 0 ? 15 : 5

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: false,
    })

    L.control.zoom({ position: 'bottomright' }).addTo(map)

    const initialTiles = L.tileLayer(TILE_PROVIDERS[mapStyle].url, {
      maxZoom: 19,
      attribution: TILE_PROVIDERS[mapStyle].attribution,
    }).addTo(map)

    const markers = L.layerGroup().addTo(map)
    const playbackMarkers = L.layerGroup().addTo(map)
    const tripRoutes = L.layerGroup().addTo(map)

    // White casing under the GPS line for contrast over tiles
    const halo = L.polyline([], {
      color: '#ffffff',
      weight: 9,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(map)

    // Main vibrant blue polyline
    const mainLine = L.polyline([], {
      color: MAP_COLORS.travelled,
      weight: 5,
      opacity: 0.95,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(map)

    // Dotted purple OSRM road path: tiny dash + round caps + thick weight = row of dots
    const osrmLine = L.polyline([], {
      color: MAP_COLORS.roadEstimate,
      weight: 7,
      opacity: 0.9,
      dashArray: '1 12',
      lineCap: 'round',
    }).addTo(map)

    mapInstanceRef.current = map
    tileLayerRef.current = initialTiles
    markerGroupRef.current = markers
    playbackMarkerGroupRef.current = playbackMarkers
    tripRouteGroupRef.current = tripRoutes
    polylineHaloRef.current = halo
    polylineMainRef.current = mainLine
    polylineOsrmRef.current = osrmLine

    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    observer.observe(mapContainerRef.current)

    return () => {
      observer.disconnect()
      map.remove()
      mapInstanceRef.current = null
      tileLayerRef.current = null
      markerGroupRef.current = null
      playbackMarkerGroupRef.current = null
      tripRouteGroupRef.current = null
      polylineHaloRef.current = null
      polylineMainRef.current = null
      polylineOsrmRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapInstanceRef.current
    const markerGroup = playbackMarkerGroupRef.current
    if (!map || !markerGroup) return

    markerGroup.clearLayers()
    if (
      !playbackPoint ||
      !isValidGpsCoord(playbackPoint.latitude, playbackPoint.longitude)
    ) return

    const marker = L.marker(
      [playbackPoint.latitude, playbackPoint.longitude],
      {
        icon: createCurrentLocationIcon(playbackPoint.heading),
        zIndexOffset: 1400,
      }
    )
    marker.bindPopup(`
      <div style="font-family: inherit; font-size: 13px; line-height: 1.4;">
        <strong>Playback position</strong>
        <div>${playbackPoint.latitude.toFixed(5)}, ${playbackPoint.longitude.toFixed(5)}</div>
        <div>${new Date(playbackPoint.timestamp).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</div>
      </div>
    `)
    marker.addTo(markerGroup)
    map.panTo([playbackPoint.latitude, playbackPoint.longitude], {
      animate: true,
      duration: 0.6,
    })
  }, [
    playbackPoint?.latitude,
    playbackPoint?.longitude,
    playbackPoint?.timestamp,
    playbackPoint?.heading,
  ])

  // 2. Tile layer change handler
  useEffect(() => {
    if (!mapInstanceRef.current) return
    tileLayerRef.current?.remove()
    const provider = TILE_PROVIDERS[mapStyle]
    tileLayerRef.current = L.tileLayer(provider.url, {
      maxZoom: 19,
      attribution: provider.attribution,
    }).addTo(mapInstanceRef.current)
  }, [mapStyle])

  // 2b. Automatically compute OSRM Road-snapped Driving Route for Selected Journey
  useEffect(() => {
    if (routes) {
      setOsrmRoute(null)
      setOsrmLoading(false)
      return
    }
    if (!startCoord || validRoute.length < 2 || gpsRouteSegments.length !== 1) {
      setOsrmRoute(null)
      setOsrmLoading(false)
      return
    }

    const destCoord = isTripCompleted && endCoord ? endCoord : liveCoord
    if (!destCoord) {
      setOsrmRoute(null)
      return
    }

    let isCurrent = true
    setOsrmLoading(true)

    const fetchOsrmPath = async () => {
      try {
        // If there are intermediate route points, sample up to 10 points
        if (validRoute.length > 2) {
          const step = Math.max(1, Math.floor(validRoute.length / 8))
          const sampled: Coords[] = []
          for (let i = 0; i < validRoute.length; i += step) {
            sampled.push({ lat: validRoute[i].latitude, lng: validRoute[i].longitude })
          }
          const lastValid = validRoute[validRoute.length - 1]
          if (
            sampled[sampled.length - 1].lat !== lastValid.latitude ||
            sampled[sampled.length - 1].lng !== lastValid.longitude
          ) {
            sampled.push({ lat: lastValid.latitude, lng: lastValid.longitude })
          }

          if (sampled.length >= 2) {
            const data = await getMultiPointRoute(sampled)
            if (isCurrent) setOsrmRoute(data)
            return
          }
        }

        const data = await getRoute(
          { lat: startCoord.latitude, lng: startCoord.longitude },
          { lat: destCoord.latitude, lng: destCoord.longitude }
        )
        if (isCurrent) {
          setOsrmRoute(data)
        }
      } catch (err) {
        console.warn('OSRM road route calculation fallback to direct GPS points:', err)
        if (isCurrent) setOsrmRoute(null)
      } finally {
        if (isCurrent) setOsrmLoading(false)
      }
    }

    fetchOsrmPath()

    return () => {
      isCurrent = false
    }
  }, [
    startCoord?.latitude,
    startCoord?.longitude,
    endCoord?.latitude,
    endCoord?.longitude,
    liveCoord?.latitude,
    liveCoord?.longitude,
    routeSignature,
    gpsRouteSegments.length,
    isTripCompleted,
    routes,
  ])

  // 3. Render route polylines, start marker, end marker, search markers and live position marker
  useEffect(() => {
    const map = mapInstanceRef.current
    const markers = markerGroupRef.current
    const tripRoutes = tripRouteGroupRef.current
    const halo = polylineHaloRef.current
    const mainLine = polylineMainRef.current
    const osrmLine = polylineOsrmRef.current
    if (!map || !markers || !tripRoutes || !halo || !mainLine || !osrmLine) return

    markers.clearLayers()
    tripRoutes.clearLayers()

    const latLngs: L.LatLngTuple[] = validRoute.map((p) => [p.latitude, p.longitude])
    const allTripBounds: L.LatLngTuple[] = []

    if (routes) {
      routes.forEach((route) => {
        const validPoints = route.points.filter((point) =>
          isValidGpsCoord(point.latitude, point.longitude)
        )
        const segments = getDrawableTrailSegments(validPoints)
        const routePoints = segments.flat()
        segments.forEach((segment) => {
          const routeCoordinates = segment.map(
            (point): L.LatLngTuple => [point.latitude, point.longitude]
          )
          if (routeCoordinates.length > 1) {
            addRouteCasing(tripRoutes, routeCoordinates, 4)
            L.polyline(routeCoordinates, {
              color: route.color,
              weight: 4,
              opacity: 0.95,
              lineCap: 'round',
              lineJoin: 'round',
            }).addTo(tripRoutes)
          }
        })
        routePoints.forEach((point, index) => {
          const dot = L.circleMarker([point.latitude, point.longitude], {
            radius: routePoints.length === 1 ? 7 : 3,
            color: '#ffffff',
            weight: 1.5,
            fillColor: route.color,
            fillOpacity: 1,
          })
          if (index === 0) dot.bindTooltip(`${route.label} · start`)
          else if (index === routePoints.length - 1) dot.bindTooltip(`${route.label} · end`)
          dot.addTo(tripRoutes)
        })
        allTripBounds.push(...routePoints.map(
          (point): L.LatLngTuple => [point.latitude, point.longitude]
        ))
      })
      osrmLine.setLatLngs([])
      halo.setLatLngs([])
      mainLine.setLatLngs([])
    }

    monitoringRoutes?.forEach((route) => {
      const coordinates = route.coordinates.filter(([latitude, longitude]) =>
        isValidGpsCoord(latitude, longitude)
      )
      if (coordinates.length < 2) return
      addRouteCasing(tripRoutes, coordinates, route.selected ? 6 : 4)
      L.polyline(coordinates, {
        color: route.selected ? MAP_COLORS.approved : MAP_COLORS.option,
        weight: route.selected ? 6 : 4,
        opacity: route.selected ? 0.96 : 0.7,
        dashArray: route.selected ? undefined : '2 9',
        lineCap: 'round',
        lineJoin: 'round',
      }).bindTooltip(route.label).addTo(tripRoutes)
      allTripBounds.push(...coordinates)
    })

    const actualSegments = getDrawableTrailSegments(
      actualTravelledPath.filter((point) =>
        isValidGpsCoord(point.latitude, point.longitude)
      )
    )
    actualSegments.forEach((segment) => {
      const coordinates = segment.map(
        (point): L.LatLngTuple => [point.latitude, point.longitude]
      )
      if (coordinates.length < 2) return
      addRouteCasing(tripRoutes, coordinates, 4)
      L.polyline(coordinates, {
        color: MAP_COLORS.travelled,
        weight: 4,
        opacity: 0.95,
        lineCap: 'round',
        lineJoin: 'round',
      }).bindTooltip('Recorded GPS path').addTo(tripRoutes)
      allTripBounds.push(...coordinates)
    })

    // In-progress journey: extend live polyline to the current live coordinate
    const latLngSegments: L.LatLngTuple[][] = gpsRouteSegments.map((segment) =>
      segment.map(({ latitude, longitude }) => [latitude, longitude])
    )
    if (!routes && !isTripCompleted && liveCoord && latLngs.length > 0) {
      const lastPt = latLngs[latLngs.length - 1]
      if (lastPt[0] !== liveCoord.latitude || lastPt[1] !== liveCoord.longitude) {
        latLngs.push([liveCoord.latitude, liveCoord.longitude])
        latLngSegments[latLngSegments.length - 1]?.push([
          liveCoord.latitude,
          liveCoord.longitude,
        ])
      }
    }

    // Determine path to render for OSRM Dotted Purple line
    const activeRoadPath: L.LatLngTuple[] = searchRoute?.path ?? osrmRoute?.path ?? []

    if (!routes && pathStyle === 'purple-dotted') {
      osrmLine.setLatLngs(activeRoadPath)
      halo.setLatLngs([])
      mainLine.setLatLngs([])
    } else if (!routes && pathStyle === 'blue-solid') {
      osrmLine.setLatLngs([])
      halo.setLatLngs(latLngSegments)
      mainLine.setLatLngs(latLngSegments)
    } else if (!routes) {
      // Both
      osrmLine.setLatLngs(activeRoadPath)
      halo.setLatLngs(latLngSegments)
      mainLine.setLatLngs(latLngSegments)
    }
    if (!routes) {
      validRoute.forEach((point) => {
        L.circleMarker([point.latitude, point.longitude], {
          radius: validRoute.length === 1 ? 7 : 3,
          color: '#ffffff',
          weight: 1,
          fillColor: routeColor,
          fillOpacity: 1,
        }).addTo(markers)
      })
    }

    // --- A. START MARKER (GREEN) ---
    if (!routes && startCoord) {
      const startMarker = L.marker([startCoord.latitude, startCoord.longitude], {
        icon: createStartIcon(),
        zIndexOffset: 1000,
      })

      const popupContent = `
        <div style="font-family: inherit; font-size: 13px; line-height: 1.4; padding: 2px;">
          <div style="font-weight: 600; color: #0f9f6e; margin-bottom: 4px; display: flex; align-items: center; gap: 4px;">
            <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#0f9f6e;"></span>
            Journey Start Location
          </div>
          <div><strong>Coordinates:</strong> ${startCoord.latitude.toFixed(5)}, ${startCoord.longitude.toFixed(5)}</div>
          <div><strong>Start Time:</strong> ${startCoord.timestamp ? new Date(startCoord.timestamp).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'N/A'}</div>
          ${trip?.wearer_name ? `<div><strong>Wearer:</strong> ${trip.wearer_name}</div>` : ''}
          ${osrmRoute ? `<div style="color: #6d28d9; font-weight: 500; margin-top: 4px;">OSRM road estimate (not recorded travel): ${osrmRoute.distanceKm.toFixed(1)} km · ${Math.round(osrmRoute.durationMin)} min</div>` : ''}
        </div>
      `
      startMarker.bindPopup(popupContent)
      markers.addLayer(startMarker)
    }

    // --- B. END MARKER (RED) ---
    if (!routes && endCoord && isTripCompleted) {
      const endMarker = L.marker([endCoord.latitude, endCoord.longitude], {
        icon: createEndIcon(trip?.total_distance_km),
        zIndexOffset: 1000,
      })

      const popupContent = `
        <div style="font-family: inherit; font-size: 13px; line-height: 1.4; padding: 2px;">
          <div style="font-weight: 600; color: #d92d20; margin-bottom: 4px; display: flex; align-items: center; gap: 4px;">
            <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#d92d20;"></span>
            Journey Completed (End Location)
          </div>
          <div><strong>Coordinates:</strong> ${endCoord.latitude.toFixed(5)}, ${endCoord.longitude.toFixed(5)}</div>
          <div><strong>End Time:</strong> ${endCoord.timestamp ? new Date(endCoord.timestamp).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'N/A'}</div>
          <div><strong>Total Travelled:</strong> ${trip?.total_distance_km?.toFixed(2) ?? '—'} km</div>
          ${osrmRoute ? `<div style="color: #6d28d9; font-weight: 500; margin-top: 4px;">OSRM road estimate (not recorded travel): ${osrmRoute.distanceKm.toFixed(1)} km · ${Math.round(osrmRoute.durationMin)} min</div>` : ''}
        </div>
      `
      endMarker.bindPopup(popupContent)
      markers.addLayer(endMarker)
    }

    // --- C. CURRENT LOCATION MARKER (BLUE PULSE) ---
    if (liveCoord && (routes || !isTripCompleted || !endCoord)) {
      const liveIsCurrent = 'isCurrent' in liveCoord && liveCoord.isCurrent === true
      const liveGpsStatus = 'gpsStatus' in liveCoord ? liveCoord.gpsStatus : null
      const currentMarker = L.marker([liveCoord.latitude, liveCoord.longitude], {
        icon: createCurrentLocationIcon(
          liveCoord.heading,
          liveIsCurrent ? MAP_COLORS.live : MAP_COLORS.stale
        ),
        zIndexOffset: 1100,
      })

      const liveLabel = liveIsCurrent ? 'Current Live Location' : 'Last-known GPS location (stale)'
      const popupContent = `
        <div style="font-family: inherit; font-size: 13px; line-height: 1.4; padding: 2px;">
          <div style="font-weight: 700; color: ${liveIsCurrent ? MAP_COLORS.live : MAP_COLORS.stale}; margin-bottom: 4px; display: flex; align-items: center; gap: 4px;">
            <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${liveIsCurrent ? MAP_COLORS.live : MAP_COLORS.stale};"></span>
            ${liveLabel}
          </div>
          <div><strong>Coordinates:</strong> ${liveCoord.latitude.toFixed(5)}, ${liveCoord.longitude.toFixed(5)}</div>
          <div><strong>GPS status:</strong> ${liveGpsStatus ?? (liveIsCurrent ? 'Valid' : 'Stale / no fix')}</div>
          ${liveCoord.speed_kmh != null ? `<div><strong>Speed:</strong> ${liveCoord.speed_kmh} km/h</div>` : ''}
          ${liveCoord.heading != null ? `<div><strong>Direction:</strong> ${liveCoord.heading}°</div>` : ''}
          <div><strong>Last Updated:</strong> ${liveCoord.timestamp ? new Date(liveCoord.timestamp).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Live'}</div>
          ${osrmRoute ? `<div style="color: #6d28d9; font-weight: 500; margin-top: 4px;">Route from Start: ${osrmRoute.distanceKm.toFixed(1)} km · ${Math.round(osrmRoute.durationMin)} min</div>` : ''}
        </div>
      `
      currentMarker.bindPopup(popupContent)
      markers.addLayer(currentMarker)
    }

    // --- D. SEARCH ROUTE MARKERS (IF ACTIVE SEARCH) ---
    if (searchPoints) {
      const sMarker = L.marker([searchPoints.a.lat, searchPoints.a.lng]).bindPopup(
        `<div style="padding: 2px;"><strong>Start Point A:</strong> ${searchFrom}</div>`
      )
      const eMarker = L.marker([searchPoints.b.lat, searchPoints.b.lng]).bindPopup(
        `<div style="padding: 2px;"><strong>Destination Point B:</strong> ${searchTo}</div>`
      )
      markers.addLayer(sMarker)
      markers.addLayer(eMarker)
    }

    // --- E. AUTO FIT BOUNDS ---
    const tripId = trip?.id ?? 'default'
    const isNewJourney = lastFittedTripIdRef.current !== tripId
    const shouldFitRequestedBounds = fitBoundsKey !== undefined &&
      fitBoundsKey !== lastFitBoundsKeyRef.current

    if (shouldFitRequestedBounds) {
      lastFitBoundsKeyRef.current = fitBoundsKey
      const bounds = [
        ...allTripBounds,
        ...latLngs,
        ...(liveCoord ? [[liveCoord.latitude, liveCoord.longitude] as L.LatLngTuple] : []),
      ]
      if (bounds.length === 1) map.setView(bounds[0], 15)
      else if (bounds.length > 1) map.fitBounds(L.latLngBounds(bounds), { padding: [50, 50], maxZoom: 16 })
    } else if (searchRoute && searchRoute.path.length > 0) {
      map.fitBounds(searchRoute.path, { padding: [40, 40] })
    } else if (routes && allTripBounds.length > 0 && autoFitOnUpdate) {
      const bounds = L.latLngBounds(allTripBounds)
      if (allTripBounds.length === 1) map.setView(allTripBounds[0], 15)
      else map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 })
    } else if (autoFitOnUpdate && latLngs.length > 0 && isNewJourney) {
      lastFittedTripIdRef.current = tripId
      const boundsTarget = latLngs
      if (boundsTarget.length === 1) {
        map.setView(boundsTarget[0], 15)
      } else {
        const bounds = L.latLngBounds(boundsTarget)
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 })
      }
    } else if (autoFitOnUpdate && liveCoord && !isTripCompleted && !isNewJourney) {
      map.panTo([liveCoord.latitude, liveCoord.longitude], { animate: true })
    }
  }, [
    validRoute.map((p) => `${p.latitude.toFixed(6)},${p.longitude.toFixed(6)},${p.timestamp}`).join('|'),
    trip?.id,
    trip?.status,
    trip?.total_distance_km,
    liveCoord?.latitude,
    liveCoord?.longitude,
    liveCoord?.heading,
    liveCoord?.speed_kmh,
    liveCoord?.timestamp,
    osrmRoute?.distanceKm,
    osrmRoute?.path?.length,
    pathStyle,
    searchRoute,
    searchPoints,
    routes,
    routeColor,
    monitoringRoutes,
    actualTravelledPath,
    fitBoundsKey,
    autoFitOnUpdate,
  ])

  // Center on Start
  const handleCenterStart = () => {
    if (startCoord && mapInstanceRef.current) {
      mapInstanceRef.current.setView([startCoord.latitude, startCoord.longitude], 16)
    }
  }

  // Center on Current / End
  const handleCenterCurrentOrEnd = () => {
    const target = isTripCompleted && endCoord ? endCoord : liveCoord
    if (target && mapInstanceRef.current) {
      mapInstanceRef.current.setView([target.latitude, target.longitude], 16)
    }
  }

  // Fit Entire Route Bounds
  const handleFitEntireRoute = () => {
    if (mapInstanceRef.current) {
      const allRoutesPath = routes?.flatMap((route) =>
        route.points
          .filter((point) => isValidGpsCoord(point.latitude, point.longitude))
          .map((point) => [point.latitude, point.longitude] as L.LatLngTuple)
      ) ?? []
      const targetPath = searchRoute?.path ??
        (osrmRoute?.path && osrmRoute.path.length > 0
          ? osrmRoute.path
          : allRoutesPath.length > 0
            ? allRoutesPath
            : validRoute.map((point) => [point.latitude, point.longitude] as L.LatLngTuple))
      if (targetPath.length === 1) {
        mapInstanceRef.current.setView(targetPath[0], 15)
      } else if (targetPath.length > 1) {
        const bounds = L.latLngBounds(targetPath)
        mapInstanceRef.current.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 })
      }
    }
  }

  // Toggle Fullscreen
  const toggleFullscreen = () => {
    if (!rootRef.current) return
    if (!document.fullscreenElement) {
      rootRef.current.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {})
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {})
    }
  }

  // Handle Search Submission
  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!searchFrom.trim() || !searchTo.trim()) {
      setSearchError('Please provide both Start and Destination addresses')
      return
    }
    setSearchLoading(true)
    setSearchError('')
    try {
      const a = await geocode(searchFrom)
      const b = await geocode(searchTo)
      const r = await getRoute(a, b)
      setSearchPoints({ a, b })
      setSearchRoute(r)
      setPathStyle('purple-dotted')
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Could not calculate road route')
    } finally {
      setSearchLoading(false)
    }
  }

  // Auto-fill Search from device coords
  const handleUseJourneyPoints = () => {
    if (startCoord) {
      setSearchFrom(`${startCoord.latitude.toFixed(5)}, ${startCoord.longitude.toFixed(5)}`)
    }
    const dest = endCoord || liveCoord
    if (dest) {
      setSearchTo(`${dest.latitude.toFixed(5)}, ${dest.longitude.toFixed(5)}`)
    }
  }

  // Clear search and restore device route
  const handleClearSearch = () => {
    setSearchRoute(null)
    setSearchPoints(null)
    setSearchError('')
    handleFitEntireRoute()
  }

  return (
    <Box
      ref={rootRef}
      className="rtm-root"
      sx={{ height: height }}
    >
      {/* Map Canvas */}
      <Box ref={mapContainerRef} className="rtm-canvas" />

      {/* Empty State Overlay */}
      {validRoute.length === 0 && !hasMultiTripPoints && !liveCoord && !searchRoute && (
        <Box className="rtm-float rtm-empty">
          <strong>No GPS route available for this device / trip.</strong>
          You can use &quot;Plan route&quot; to calculate paths.
        </Box>
      )}

      {/* Top Left Navigation Quick Controls */}
      <Box className="rtm-float rtm-toolbar">
        <div className="rtm-segmented">
          {validRoute.length > 0 && (
            <Tooltip title="Zoom to start location">
              <button type="button" className="rtm-seg-btn" onClick={handleCenterStart}>
                <MapPin size={14} color="#0f9f6e" /> Start
              </button>
            </Tooltip>
          )}

          {validRoute.length > 0 && (
            <Tooltip title={isTripCompleted ? 'Zoom to end location' : 'Zoom to live current position'}>
              <button type="button" className="rtm-seg-btn" onClick={handleCenterCurrentOrEnd}>
                {isTripCompleted ? <Flag size={14} color="#d92d20" /> : <Crosshair size={14} color="#0b7fc7" />}
                {isTripCompleted ? 'End' : 'Current'}
              </button>
            </Tooltip>
          )}

          {(validRoute.length > 1 || hasMultiTripPoints || searchRoute) && (
            <Tooltip title="Fit complete journey route in view">
              <button type="button" className="rtm-seg-btn" onClick={handleFitEntireRoute}>
                <Navigation size={14} /> Fit route
              </button>
            </Tooltip>
          )}

          {/* Toggle Plan / Search Route Panel */}
          <Tooltip title="Plan custom road route between addresses with OSRM">
            <button
              type="button"
              className={`rtm-seg-btn${showSearch ? ' is-active' : ''}`}
              aria-pressed={showSearch}
              onClick={() => setShowSearch(!showSearch)}
            >
              <Search size={14} /> Plan route
            </button>
          </Tooltip>
        </div>

        {/* Path Style Selector */}
        {!routes && (
          <div className="rtm-segmented" role="group" aria-label="Path style">
            <button
              type="button"
              className={`rtm-seg-btn${pathStyle === 'purple-dotted' ? ' is-active' : ''}`}
              aria-pressed={pathStyle === 'purple-dotted'}
              onClick={() => setPathStyle('purple-dotted')}
            >
              <span className="rtm-dot" style={{ color: '#7c3aed' }} />
              Road estimate
            </button>
            <button
              type="button"
              className={`rtm-seg-btn${pathStyle === 'blue-solid' ? ' is-active' : ''}`}
              aria-pressed={pathStyle === 'blue-solid'}
              onClick={() => setPathStyle('blue-solid')}
            >
              <span className="rtm-dot" style={{ color: '#2563eb' }} />
              GPS path
            </button>
            <button
              type="button"
              className={`rtm-seg-btn${pathStyle === 'both' ? ' is-active' : ''}`}
              aria-pressed={pathStyle === 'both'}
              onClick={() => setPathStyle('both')}
            >
              Both
            </button>
          </div>
        )}

        {/* Live OSRM Road Distance & Driving Time Pill */}
        {!routes && osrmLoading && !searchRoute && (
          <div className="rtm-pill">
            <Sparkles size={14} className="animate-spin" />
            <span>Calculating road path…</span>
          </div>
        )}

        {!routes && osrmRoute && !searchRoute && !osrmLoading && (
          <div className="rtm-pill">
            <Sparkles size={14} />
            <span>Road: {osrmRoute.distanceKm.toFixed(1)} km</span>
            <span aria-hidden="true">·</span>
            <span>{Math.round(osrmRoute.durationMin)} min</span>
          </div>
        )}
      </Box>

      {/* Floating Route Search & Directions Panel */}
      {showSearch && (
        <Box component="form" onSubmit={handleSearchSubmit} className="rtm-float rtm-search">
          <label className="rtm-field">
            <span className="rtm-field-label"><span className="rtm-dot" style={{ color: '#0f9f6e' }} />From</span>
            <input
              className="rtm-input"
              value={searchFrom}
              onChange={(e) => setSearchFrom(e.target.value)}
              placeholder="From (point A)"
            />
          </label>

          <label className="rtm-field">
            <span className="rtm-field-label"><span className="rtm-dot" style={{ color: '#d92d20' }} />To</span>
            <input
              className="rtm-input"
              value={searchTo}
              onChange={(e) => setSearchTo(e.target.value)}
              placeholder="To (point B)"
            />
          </label>

          <div className="rtm-actions">
            <button type="submit" className="rtm-btn rtm-btn--primary" disabled={searchLoading}>
              {searchLoading ? 'Routing…' : 'Show route'}
            </button>

            {(startCoord || liveCoord) && (
              <button type="button" className="rtm-btn" onClick={handleUseJourneyPoints}>
                Use device coords
              </button>
            )}

            {searchRoute && (
              <button type="button" className="rtm-btn rtm-btn--ghost" onClick={handleClearSearch}>
                Clear
              </button>
            )}
          </div>

          {searchRoute && (
            <div className="rtm-result">
              <span>OSRM road distance: <strong>{searchRoute.distanceKm.toFixed(1)} km</strong></span>
              <span>Driving time: <strong>{Math.round(searchRoute.durationMin)} min</strong></span>
              <span className="rtm-result-note">OSRM estimate, not recorded travel</span>
            </div>
          )}

          {searchError && (
            <Typography variant="caption" className="rtm-error" role="alert">
              {searchError}
            </Typography>
          )}
        </Box>
      )}

      {/* Top Right Controls: Tile Switcher & Fullscreen */}
      <Box className="rtm-float rtm-toolbar-right">
        <div className="rtm-segmented" role="group" aria-label="Map style">
          {(['standard', 'humanitarian', 'voyager'] as MapTileProvider[]).map((styleKey) => (
            <button
              key={styleKey}
              type="button"
              className={`rtm-seg-btn${mapStyle === styleKey ? ' is-active' : ''}`}
              aria-pressed={mapStyle === styleKey}
              onClick={() => setMapStyle(styleKey)}
              style={{ textTransform: 'capitalize' }}
            >
              {styleKey}
            </button>
          ))}
        </div>

        {/* Fullscreen Button */}
        <IconButton
          onClick={toggleFullscreen}
          size="small"
          aria-label="Toggle Fullscreen"
          className="rtm-icon-btn"
        >
          {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </IconButton>
      </Box>

      {/* Bottom Route Legend */}
      {(validRoute.length > 0 || searchRoute) && (
        <Box className="rtm-float rtm-legend tg-map-legend" aria-label="Map legend">
          <span className="tg-map-legend-item"><span className="rtm-swatch-dot" style={{ color: '#0f9f6e' }} />Start location</span>
          <span className="tg-map-legend-item"><span className="tg-map-legend-swatch rtm-swatch-dotted" style={{ color: '#7c3aed' }} />OSRM road estimate (not recorded travel)</span>
          {pathStyle !== 'purple-dotted' && (
            <span className="tg-map-legend-item"><span className="tg-map-legend-swatch rtm-swatch-line" style={{ color: '#2563eb' }} />GPS telemetry path</span>
          )}
          {isTripCompleted ? (
            <span className="tg-map-legend-item"><span className="rtm-swatch-dot" style={{ color: '#d92d20' }} />End location</span>
          ) : (
            <span className="tg-map-legend-item"><span className="rtm-swatch-dot" style={{ color: '#0b7fc7' }} />Current live position</span>
          )}
        </Box>
      )}
    </Box>
  )
}
