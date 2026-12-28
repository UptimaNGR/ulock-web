<template>
  <div class="vehicle-map" @keydown.capture="onKey">
    <GmapMap
      ref="map"
      class="vehicle-map__canvas"
      :center="start"
      :zoom="16"
      :options="mapOptions"
      :map-type-id="mapType"
      @dragstart="following = false"
    >
      <GmapPolyline
        v-for="(line, index) in lines"
        :key="`${showHistory}-${index}`"
        :path="line"
        :options="showHistory ? historyOptions : routeOptions"
      ></GmapPolyline>
      <GmapMarker
        v-for="(stop, index) in stops"
        :key="`${index}-${stop.from.getTime()}`"
        :position="stop.position"
        :icon="stopIcon"
        :clickable="true"
        :title="stopTitle(stop)"
        @click="showStop(stop)"
      />
      <GmapMarker
        ref="vehicle"
        :position="start"
        :icon="vehicleIcon"
        :z-index="1000"
        :clickable="true"
        title="Get directions"
        @click="$emit('directions')"
      />
      <GmapInfoWindow
        v-if="openStop"
        :position="openStop.position"
        :opened="true"
        @closeclick="openStop = null"
      >
        <div class="stop">
          <p class="stop__title">{{ stopTitle(openStop) }}</p>
          <p>{{ stopTimes(openStop) }}</p>
        </div>
      </GmapInfoWindow>
    </GmapMap>

    <div class="vehicle-map__tools">
      <button v-if="hasHistory" type="button" class="vehicle-map__button" @click="toggleHistory">
        {{ showHistory ? 'Last trip' : 'All trips' }}
      </button>
      <button type="button" class="vehicle-map__button" @click="toggleMapType">
        {{ mapType === 'roadmap' ? 'Satellite' : 'Map' }}
      </button>
    </div>
    <button
      v-if="!following"
      type="button"
      class="vehicle-map__button vehicle-map__recenter"
      @click="recenter"
    >
      Recenter
    </button>
  </div>
</template>

<script>
import { gmapApi } from 'vue2-google-maps'
import { findHeading, findStops, formatDay, formatDuration, formatTime, lastTrip, metresBetween } from '@/utils/track'

const MAP_TYPE_KEY = 'uLock-map-type'
const GLIDE_MS = 800
const GLIDE_LIMIT_METRES = 1000

export default {
  name: 'VehicleMap',
  props: {
    // Each track is a list of points, with the vehicle's own track last.
    tracks: { type: Array, required: true },
    moving: { type: Boolean, default: false },
    now: { type: Date, required: true }
  },
  data () {
    const track = this.tracks[this.tracks.length - 1]
    const { lat, lng } = track[track.length - 1]
    return {
      // Only the starting place. After that the map and marker are moved directly, so they can glide.
      start: { lat, lng },
      following: true,
      showHistory: false,
      openStop: null,
      mapType: localStorage.getItem(MAP_TYPE_KEY) === 'hybrid' ? 'hybrid' : 'roadmap',
      mapOptions: {
        streetViewControl: false,
        fullscreenControl: false,
        mapTypeControl: false,
        cameraControl: false,
        clickableIcons: false,
        zoomControl: true,
        gestureHandling: 'greedy' // One finger moves the map, as the page itself does not scroll.
      },
      routeOptions: {
        geodesic: true,
        strokeColor: '#1D6AE0',
        strokeWeight: 5
      },
      historyOptions: {
        geodesic: true,
        strokeColor: '#1D6AE0',
        strokeOpacity: 0.75,
        strokeWeight: 4
      },
      stopIcon: {
        path: 0, // google.maps.SymbolPath.CIRCLE
        scale: 7,
        fillColor: '#FFFFFF',
        fillOpacity: 1,
        strokeColor: '#1D6AE0',
        strokeWeight: 4
      }
    }
  },
  computed: {
    google: gmapApi,
    track () {
      return this.tracks[this.tracks.length - 1]
    },
    trip () {
      return lastTrip(this.track)
    },
    lines () {
      return (this.showHistory ? this.tracks : [this.trip])
        .filter((points) => points.length > 1)
        .map((points) => points.map(({ lat, lng }) => ({ lat, lng })))
    },
    position () {
      const { lat, lng } = this.track[this.track.length - 1]
      return { lat, lng }
    },
    stops () {
      if (this.showHistory) return [].concat(...this.tracks.map(findStops))
      return findStops(this.track).filter(({ to }) => to >= this.trip[0].at)
    },
    hasHistory () {
      return this.showHistory || this.tracks.length > 1 || this.trip.length < this.track.length
    },
    heading () {
      return this.moving ? findHeading(this.track) : null
    },
    vehicleIcon () {
      if (!this.google) return undefined
      const mark = this.heading === null
        ? '<circle cx="20" cy="20" r="5" fill="#fff"/>'
        : `<path d="M20 10l7 17-7-3.5-7 3.5z" fill="#fff" transform="rotate(${Math.round(this.heading)} 20 20)"/>`
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="17" fill="#1D6AE0" stroke="#fff" stroke-width="3"/>${mark}</svg>`
      return {
        url: `data:image/svg+xml,${encodeURIComponent(svg)}`,
        anchor: new this.google.maps.Point(20, 20)
      }
    }
  },
  watch: {
    position (to) {
      this.moveVehicle(to)
      if (this.following) this.$refs.map.panTo(to)
    }
  },
  beforeDestroy () {
    cancelAnimationFrame(this.frame)
  },
  methods: {
    moveVehicle (to) {
      cancelAnimationFrame(this.frame)
      const marker = this.$refs.vehicle.$markerObject
      if (!marker) {
        this.start = to
        return
      }
      const from = marker.getPosition().toJSON()
      const jump = document.hidden ||
        metresBetween(from, to) > GLIDE_LIMIT_METRES ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (jump) {
        marker.setPosition(to)
        return
      }
      const began = performance.now()
      const step = (time) => {
        const t = Math.min(1, Math.max(0, (time - began) / GLIDE_MS))
        const eased = t * (2 - t)
        marker.setPosition({
          lat: from.lat + (to.lat - from.lat) * eased,
          lng: from.lng + (to.lng - from.lng) * eased
        })
        if (t < 1) this.frame = requestAnimationFrame(step)
      }
      this.frame = requestAnimationFrame(step)
    },
    // Captured because Google Maps stops these keys from bubbling.
    onKey (event) {
      const pans = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End']
      if (pans.includes(event.key)) this.following = false
    },
    recenter () {
      const map = this.$refs.map.$mapObject
      this.following = true
      if (!map) return
      if (map.getZoom() < 15) {
        map.setZoom(16)
        map.setCenter(this.position)
      } else {
        map.panTo(this.position)
      }
    },
    toggleHistory () {
      this.showHistory = !this.showHistory
      this.openStop = null
      if (!this.showHistory) {
        this.recenter()
        return
      }
      if (!this.google) return
      const bounds = new this.google.maps.LatLngBounds()
      this.lines.forEach((line) => line.forEach((o) => bounds.extend(o)))
      bounds.extend(this.position)
      this.following = false
      this.$refs.map.fitBounds(bounds, { top: 80, right: 64, bottom: 80, left: 40 })
    },
    toggleMapType () {
      this.mapType = this.mapType === 'roadmap' ? 'hybrid' : 'roadmap'
      localStorage.setItem(MAP_TYPE_KEY, this.mapType)
    },
    showStop (stop) {
      this.following = false
      this.openStop = stop
    },
    stopTitle ({ from, to }) {
      return `Stopped for about ${formatDuration(to - from)}`
    },
    stopTimes ({ from, to }) {
      const start = formatDay(from, this.now)
      const end = formatDay(to, this.now)
      return `${start.charAt(0).toUpperCase()}${start.slice(1)}, ${formatTime(from)} to ${start === end ? '' : `${end}, `}${formatTime(to)}`
    }
  }
}
</script>

<style lang="scss" scoped>
.vehicle-map {
  position: relative;
  width: 100%;
  height: 100%;

  &__canvas {
    width: 100%;
    height: 100%;
  }

  &__tools {
    position: absolute;
    top: 12px;
    right: 12px;
    display: flex;
    gap: 8px;
  }

  &__button.vehicle-map__button {
    min-height: 44px;
    padding: 0 16px;
    border-radius: 8px;
    font-size: 14px;
    font-weight: 600;
    color: var(--text);
    background: var(--surface);
    box-shadow: 0 1px 6px rgba(0, 0, 0, 0.24);

    &:hover {
      background: var(--ground);
    }
  }

  &__recenter.vehicle-map__button {
    position: absolute;
    bottom: 32px;
    left: 50%;
    color: var(--accent);
    transform: translateX(-50%);
  }
}

.stop {
  min-width: 220px;
  padding: 0 12px 12px 0;
  font-size: 14px;

  &__title {
    font-weight: 600;
  }
}
</style>
