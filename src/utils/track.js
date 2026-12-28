// A point is timed when the tracker recorded its own time. Otherwise `at` is when the server saved it.
const MINUTE = 60 * 1000
const STOP_RADIUS_METRES = 60
const STOP_MINIMUM = 5 * MINUTE
const RECENT = 5 * MINUTE
const STALE = 2 * 60 * MINUTE
const MOVING_KMH = 5
const HEADING_METRES = 20
const GAP_METRES = 1500
const MIXED_WITHIN = 20
const SILENCE = 10 * MINUTE
const TRIP_MINIMUM_METRES = 200

// Rows look like "lat;lng" or "lat;lng;speed". Returns null when there is no real location.
export function parsePoint (text, at, id = null, extra = {}) {
  const [lat, lng, speed] = text.split(';').map(parseFloat)
  if (!lat || !lng) return null
  return Object.freeze({ id, lat, lng, speed: Number.isFinite(speed) ? speed : null, at: new Date(at), ...extra })
}

// A row from GET /data. Only GPS trackers save event_at and metadata.
export function parseRow (row) {
  const saved = (typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata) || {}
  return parsePoint(row.data, row.event_at || row.created_at, Number(row.id), {
    timed: Boolean(row.event_at),
    odometer: saved.total_odometer > 0 ? Number(saved.total_odometer) : null,
    ignition: typeof saved.ignition === 'boolean' ? saved.ignition : null,
    battery: Number.isFinite(saved.fm_battery_level) ? saved.fm_battery_level : null
  })
}

export function metresBetween (a, b) {
  const rad = Math.PI / 180
  const x = (b.lng - a.lng) * rad * Math.cos((a.lat + b.lat) / 2 * rad)
  const y = (b.lat - a.lat) * rad
  return Math.sqrt(x * x + y * y) * 6371000
}

// Real times give the true order, so points only need separating where the tracker went quiet and moved.
export function toTracks (points) {
  if (!points.every((point) => point.timed)) return splitTracks(points)
  const tracks = []
  points.forEach((point, index) => {
    const last = points[index - 1]
    const joined = last && (point.at - last.at < SILENCE || metresBetween(last, point) <= GAP_METRES)
    if (joined) tracks[tracks.length - 1].push(point)
    else tracks.push([point])
  })
  return tracks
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

// Figures for the last trip, or null if the vehicle has not really gone anywhere.
// Time and average need real times, because late points are all saved at once.
export function summariseTrip (track) {
  const trip = lastTrip(track)
  const groups = groupByPlace(trip)
  const here = groups[groups.length - 1]
  const last = here.end.at - here.start.at >= STOP_MINIMUM ? here.start : here.end
  const points = trip.slice(0, trip.indexOf(last) + 1)
  if (points.length < 2) return null

  const path = points.slice(1).reduce((sum, point, i) => sum + metresBetween(points[i], point), 0)
  if (path < TRIP_MINIMUM_METRES) return null
  const [first, second] = points
  const counted = first.odometer && last.odometer ? last.odometer - first.odometer : 0
  // An odometer that disagrees badly with the route was reset or misread.
  const estimated = counted < path / 2 || counted > path * 2
  const metres = estimated ? path : counted

  // Parked trackers report rarely, so the last parked point can be long before the vehicle left.
  const leftLater = first.speed < MOVING_KMH && second.at - first.at >= STOP_MINIMUM
  const from = leftLater ? second.at : first.at
  const timed = points.every((point) => point.timed)
  const duration = timed ? last.at - from : null
  const speeds = points.map((point) => point.speed).filter((speed) => speed !== null)
  return {
    from,
    to: last.at,
    timed,
    metres,
    estimated,
    duration,
    average: duration >= MINUTE ? metres / 1000 / (duration / MINUTE / 60) : null,
    top: speeds.length ? Math.max(...speeds) : null
  }
}

// When the engine was last started in the current place.
function idlingSince (points, arrived) {
  let since = points[points.length - 1].at
  for (let i = points.length - 1; i >= 0 && points[i].ignition && points[i].at >= arrived; i--) since = points[i].at
  return since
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
    if (latest.ignition && age < RECENT) {
      const idling = now - idlingSince(points, here.at)
      return { label: idling < MINUTE ? 'Engine on, not moving' : `Idling for ${formatDuration(idling)}` }
    }
    const stopped = now - here.at
    // A tracker that cannot read the ignition is saved as off, so trust "off" only if it has ever been on.
    if (latest.ignition === false && stopped >= MINUTE && points.some((point) => point.ignition)) {
      return { label: `Parked for ${formatDuration(stopped)}` }
    }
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
