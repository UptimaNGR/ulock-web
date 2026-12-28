// Times are when the server saved each point, so stops and durations are approximate.
const MINUTE = 60 * 1000
const STOP_RADIUS_METRES = 60
const STOP_MINIMUM = 5 * MINUTE
const RECENT = 5 * MINUTE
const STALE = 2 * 60 * MINUTE
const MOVING_KMH = 5
const HEADING_METRES = 20
const GAP_METRES = 1500
const MIXED_WITHIN = 20

// Rows look like "lat;lng" or "lat;lng;speed". Returns null when there is no real location.
export function parsePoint (text, at, id = null) {
  const [lat, lng, speed] = text.split(';').map(parseFloat)
  if (!lat || !lng) return null
  return Object.freeze({ id, lat, lng, speed: Number.isFinite(speed) ? speed : null, at: new Date(at) })
}

export function metresBetween (a, b) {
  const rad = Math.PI / 180
  const x = (b.lng - a.lng) * rad * Math.cos((a.lat + b.lat) / 2 * rad)
  const y = (b.lat - a.lat) * rad
  return Math.sqrt(x * x + y * y) * 6371000
}

// A tracker that reconnects sends old points mixed in with new ones, so saved order is not travel order.
// Each point joins the nearest recently active track, or starts a new one if none is close.
// The track holding the newest saved point comes last.
export function splitTracks (points) {
  const tracks = []
  points.forEach((point, index) => {
    let nearest = null
    let distance = GAP_METRES
    tracks.forEach((track) => {
      if (index - track.lastIndex > MIXED_WITHIN) return
      const metres = metresBetween(track.points[track.points.length - 1], point)
      if (metres <= distance) {
        nearest = track
        distance = metres
      }
    })
    if (!nearest) {
      nearest = { points: [] }
      tracks.push(nearest)
    }
    nearest.points.push(point)
    nearest.lastIndex = index
  })
  return tracks.sort((a, b) => a.lastIndex - b.lastIndex).map((track) => track.points)
}

// The part of a track since the last past stop.
export function lastTrip (track) {
  const stops = findStops(track)
  if (!stops.length) return track
  const { to } = stops[stops.length - 1]
  return track.filter((point) => point.at >= to)
}

// Groups consecutive points that stay close to where the group began, oldest first.
function groupByPlace (points) {
  const groups = []
  points.forEach((point) => {
    const group = groups[groups.length - 1]
    if (group && metresBetween(group.start, point) <= STOP_RADIUS_METRES) {
      group.end = point
    } else {
      groups.push({ start: point, end: point })
    }
  })
  return groups
}

// Past stops only. Where the vehicle is now is covered by vehicleStatus.
export function findStops (points) {
  return groupByPlace(points)
    .slice(0, -1)
    .filter(({ start, end }) => end.at - start.at >= STOP_MINIMUM)
    .map(({ start, end }) => ({
      position: { lat: start.lat, lng: start.lng },
      from: start.at,
      to: end.at
    }))
}

// Without a connection we only know where the vehicle was, not what it is doing now.
export function vehicleStatus (points, now, connected = true) {
  const latest = points[points.length - 1]
  const age = now - latest.at
  if (age >= STALE) return { label: `No update for ${formatDuration(age)}`, stale: true }

  const lastSeen = { label: age < MINUTE ? 'Seen just now' : `Last seen ${formatDuration(age)} ago` }
  if (!connected) return lastSeen

  const groups = groupByPlace(points)
  const here = groups[groups.length - 1].start
  const stayed = latest.at - here.at >= STOP_MINIMUM
  const hasSpeed = latest.speed !== null
  const moving = hasSpeed ? latest.speed >= MOVING_KMH : groups.length > 1 && !stayed

  if (moving && age < RECENT) {
    return { label: hasSpeed ? `Moving at ${Math.round(latest.speed)} km/h` : 'Moving', moving: true }
  }
  if (!moving && (hasSpeed || stayed)) {
    const stopped = now - here.at
    return { label: stopped < MINUTE ? 'Just stopped' : `Stopped for ${formatDuration(stopped)}` }
  }
  return lastSeen
}

// Degrees clockwise from north, or null if the vehicle has not gone far enough to tell.
export function findHeading (points) {
  const to = points[points.length - 1]
  for (let i = points.length - 2; i >= 0; i--) {
    const from = points[i]
    if (metresBetween(from, to) >= HEADING_METRES) {
      const east = (to.lng - from.lng) * Math.cos(to.lat * Math.PI / 180)
      return (Math.atan2(east, to.lat - from.lat) * 180 / Math.PI + 360) % 360
    }
  }
  return null
}

export function formatDuration (ms) {
  const minutes = Math.max(1, Math.floor(ms / MINUTE))
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`
  const days = Math.floor(hours / 24)
  return days === 1 ? '1 day' : `${days} days`
}

export function formatTime (date) {
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

export function formatDay (date, now) {
  if (date.toDateString() === now.toDateString()) return 'today'
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
