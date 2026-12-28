<template>
  <div class="home">
    <header class="bar">
      <img class="bar__logo" src="@/assets/uptima.svg" alt="Uptima">
      <div class="account" v-click-outside="closeMenu" @keydown.esc="closeMenu(); $refs.account.focus()">
        <button
          ref="account"
          type="button"
          class="bar__account"
          :aria-expanded="String(menuOpen)"
          aria-controls="account-menu"
          @click="menuOpen = !menuOpen"
        >
          {{ getUsername }}
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
            <path d="M2.5 4.5 6 8l3.5-3.5" />
          </svg>
        </button>
        <div v-show="menuOpen" id="account-menu" class="menu">
          <p class="menu__label">Support</p>
          <a class="menu__item" href="tel:08168205169">08168205169</a>
          <a class="menu__item" href="tel:08140710074">08140710074</a>
          <button type="button" class="menu__item menu__item--last" @click="logout">Log out</button>
        </div>
      </div>
    </header>

    <section class="panel panel--status" aria-label="Vehicle status">
      <h1 class="panel__status" :class="{ 'panel__status--stale': vehicle && vehicle.stale }">
        {{ vehicle ? vehicle.label : connectionStatus.label }}
      </h1>
      <p v-if="vehicle" class="panel__detail panel__connection">
        <span role="status">
          <span class="panel__dot" :class="`panel__dot--${connectionStatus.tone}`"></span>
          {{ connectionStatus.label }}
        </span>
        <span>Updated {{ updated }}</span>
      </p>
      <p v-else-if="failed" class="panel__detail">Check your internet connection, then try again.</p>
      <p v-if="lowBattery" class="panel__detail panel__detail--warning">Tracker battery is low, {{ position.battery }}%</p>
    </section>

    <section v-if="failed || position || isMqtt" class="panel panel--actions" aria-label="Vehicle controls">
      <v-btn v-if="failed" block depressed large color="primary" @click="fetchMqttDetails">
        Try again
      </v-btn>
      <v-btn v-if="position" block depressed large color="primary" @click="goToAddress(position)">
        Get directions
      </v-btn>
      <div v-if="isMqtt" class="panel__engine">
        <div>
          <label for="engine">Engine</label>
          <p v-if="!client.connected" class="panel__detail">Available when connected</p>
        </div>
        <v-switch
          id="engine"
          v-model="engine"
          class="panel__switch"
          color="primary"
          :disabled="!client.connected"
          inset
          hide-details
        ></v-switch>
      </div>
      <TripSummary v-if="position" class="panel__summary" :trip="trip" :odometer="odometer" :now="now" />
    </section>

    <main class="map">
      <VehicleMap
        v-if="position"
        :tracks="tracks"
        :moving="Boolean(vehicle.moving)"
        :now="now"
        @directions="goToAddress(position)"
      />
      <div v-else-if="historyLoaded" class="map__empty">
        <h2>No location yet</h2>
        <p>Your vehicle will appear here once its tracker sends a location.</p>
      </div>
      <div v-else-if="historyFailed" class="map__empty" role="alert">
        <h2>Couldn’t load the location</h2>
        <p>Check your internet connection, then try again.</p>
        <v-btn class="mt-4" depressed color="primary" @click="getLogs">Try again</v-btn>
      </div>
      <v-progress-circular
        v-else-if="!failed"
        indeterminate
        color="primary"
        aria-label="Loading map"
      ></v-progress-circular>
    </main>

    <v-snackbar v-model="snackbar" color="error" top :timeout="5000">
      {{ error }}
      <template v-slot:action="{ attrs }">
        <v-btn text v-bind="attrs" @click="snackbar = false">Close</v-btn>
      </template>
    </v-snackbar>
  </div>
</template>

<script>
import mqtt from 'mqtt'
import { mapActions, mapGetters } from 'vuex'
import crypto from 'crypto'
import { ClickOutside } from 'vuetify/lib/directives'
import TripSummary from '@/components/TripSummary.vue'
import VehicleMap from '@/components/VehicleMap.vue'
import { formatDay, formatTime, parsePoint, parseRow, summariseTrip, toTracks, vehicleStatus } from '@/utils/track'

const HISTORY_LIMIT = 1000
const REFRESH_LIMIT = 60
const LOW_BATTERY = 20
const REFRESH_EVERY = 30 * 1000

export default {
  components: { TripSummary, VehicleMap },
  directives: { ClickOutside },
  computed: {
    ...mapGetters(['getUsername']),
    isMqtt () {
      return this.connectionType === 'mqtt'
    },
    position () {
      return this.mapData[this.mapData.length - 1]
    },
    tracks () {
      return toTracks(this.mapData)
    },
    trip () {
      return summariseTrip(this.tracks[this.tracks.length - 1])
    },
    odometer () {
      const latest = [...this.mapData].reverse().find((point) => point.odometer)
      return latest ? latest.odometer : null
    },
    lowBattery () {
      return Boolean(this.position) && Number.isFinite(this.position.battery) && this.position.battery < LOW_BATTERY
    },
    vehicle () {
      return this.mapData.length ? vehicleStatus(this.tracks[this.tracks.length - 1], this.now, this.connectionStatus.tone !== 'bad') : null
    },
    connectionStatus () {
      if (this.loading) return { tone: 'idle', label: 'Connecting' }
      if (this.failed) return { tone: 'bad', label: 'Couldn’t connect' }
      if (!this.isMqtt) {
        return this.refreshFailed
          ? { tone: 'bad', label: 'Couldn’t refresh' }
          : { tone: 'good', label: 'Connected' }
      }
      if (this.client.connected) return { tone: 'good', label: 'Live' }
      return this.wentOffline
        ? { tone: 'bad', label: 'Offline' }
        : { tone: 'idle', label: 'Connecting' }
    },
    updated () {
      const { at } = this.mapData[this.mapData.length - 1]
      return `${formatDay(at, this.now)} at ${formatTime(at)}`
    }
  },
  created () {
    if (!this.client.connected) {
      this.fetchMqttDetails()
    }
    this.timer = setInterval(this.tick, REFRESH_EVERY)
    document.addEventListener('visibilitychange', this.tick)
  },
  beforeDestroy () {
    clearInterval(this.timer)
    document.removeEventListener('visibilitychange', this.tick)
  },
  data () {
    return {
      loading: true,
      error: null,
      snackbar: false,
      failed: false,
      wentOffline: false,
      historyLoaded: false,
      historyFailed: false,
      refreshFailed: false,
      refreshing: false,
      now: new Date(),
      menuOpen: false,
      mapData: [],
      engine: false,
      logs: [
      ],
      connection: {
        host: 'demp.uptima.co',
        port: 8883,
        endpoint: '',
        clean: true, // Reserved session
        connectTimeout: 4000, // Time out
        reconnectPeriod: 4000, // Reconnection interval
        // Certification Information
        clientId: null,
        username: null,
        password: null
      },
      subscription: {
        topic: null,
        qos: 0
      },
      publish: {
        topic: null,
        qos: 0
      },
      receiveNews: '',
      qosList: [
        { label: 0, value: 0 },
        { label: 1, value: 1 },
        { label: 2, value: 2 }
      ],
      client: {
        connected: false
      },
      subscribeSuccess: false,
      connectionType: ''
    }
  },
  methods: {
    ...mapActions(['clearAll']),
    fetchPoints (limit) {
      return this.$axios
        .get(`data?topic=${this.subscription.topic}&limit=${limit}`)
        .then((result) => result.data.data
          .map(parseRow)
          .filter(Boolean)
          .reverse())
    },
    // Oldest first. Late points can be saved after newer ones.
    inOrder (points) {
      return [...points].sort((a, b) => a.at - b.at)
    },
    getLogs () {
      this.historyFailed = false
      return this.fetchPoints(HISTORY_LIMIT)
        .then((points) => {
          this.mapData = this.inOrder(points)
          this.refreshFailed = false
          this.historyLoaded = true
          this.now = new Date()
        })
        .catch((err) => {
          console.log(err)
          this.historyFailed = true
          this.refreshFailed = true
        })
    },
    tick () {
      if (document.hidden) return
      this.now = new Date()
      if (!this.isMqtt && this.historyLoaded) this.refresh()
    },
    // Only locations are refreshed. Reloading the engine state would trigger the engine watcher.
    refresh () {
      if (this.refreshing) return
      this.refreshing = true
      const lastId = Math.max(0, ...this.mapData.map((o) => o.id))
      this.fetchPoints(REFRESH_LIMIT)
        .then((points) => {
          this.refreshFailed = false
          const fresh = points.filter((o) => o.id > lastId)
          // Every point is new, so there may be more behind them.
          if (fresh.length && fresh.length === points.length) return this.getLogs()
          if (fresh.length) this.mapData = this.inOrder([...this.mapData, ...fresh])
          this.now = new Date()
        })
        .catch((err) => {
          console.log(err)
          this.refreshFailed = true
        })
        .finally(() => {
          this.refreshing = false
        })
    },
    getEngine () {
      const engineURI = `data?topic=${this.publish.topic}`
      this.$axios
        .get(engineURI)
        .then((result) => {
          const logs = result.data.data
          this.engine = logs[0] ? (logs[0].data === 'OFF') : 'ON'
        })
        .catch((err) => {
          console.log(err)
          this.error = 'Couldn’t load the engine’s last state. Refresh to try again.'
          this.snackbar = true
        })
    },
    fetchMqttDetails () {
      const mqttURI = 'mqtt-user-info'
      this.loading = true
      this.failed = false
      this.$axios
        .get(mqttURI)
        .then((result) => {
          const data = result.data.data.mqttInfo
          const { enc, iv, authTag } = data.password
          this.connection.clientId = data.id
          this.connection.username = data.username
          this.connection.password = this.decrypt(enc, iv, authTag)
          this.subscription.topic = data.topics.split(',').filter((o) => o.includes('location'))[0]
          this.publish.topic = data.topics.split(',').filter((o) => o.includes('engine'))[0]
          this.connectionType = data.subscriber_type
          this.createConnection()
          this.loading = false
          this.getLogs()
          this.getEngine()
        })
        .catch((err) => {
          console.log(err)
          this.failed = true
          this.loading = false
        })
    },
    createConnection () {
      if (this.connectionType !== 'mqtt') {
        return null
      }
      const connectUrl = `mqtt://${this.connection.host}:${this.connection.port}`
      try {
        this.client = mqtt.connect(connectUrl, { clientId: this.connection.clientId, protocol: 'wss', username: this.connection.username, password: this.connection.password })
      } catch (error) {
        console.log('mqtt.connect error', error)
      }
      this.client.on('offline', () => {
        console.log('Disconnected!')
        this.wentOffline = true
      })
      this.client.on('error', error => {
        console.log('Connection failed', error)
        this.error = 'Live updates aren’t available right now.'
        this.snackbar = true
      })
      this.client.on('message', (topic, message) => {
        if (topic === this.subscription.topic) {
          const cord = this.binToString(message)
          const point = parsePoint(cord, new Date())
          if (point) {
            this.mapData.push(point)
            this.now = new Date()
          }
        }
      })
      const { topic, qos } = this.subscription
      this.client.subscribe(topic, { qos }, (error, res) => {
        if (error) {
          console.log('Subscribe to topics error', error)
          return
        }
        this.subscribeSuccess = true
        console.log('Subscribe to topics res', res)
      })
    },
    binToString (binArray) {
      let result = ''
      // eslint-disable-next-line no-plusplus
      for (let i = 0; i < binArray.length; i++) {
        result += String.fromCharCode(binArray[i])
      }
      return result
    },
    goToAddress (data) {
      const { lat, lng } = data
      window.open(`
      https://www.google.com/maps/dir//'${lat},${lng}'/@,13z/data=!4m6!4m5!1m0!1m3!2m2!1d${lng}!2d${lat}?entry=ttu`, '_blank')
    },
    closeMenu () {
      this.menuOpen = false
    },
    logout () {
      this.clearAll()
    },
    decrypt (enc, iv, authTag) {
      const ALGO = 'aes-256-gcm'
      const iv2 = Buffer.from(iv, 'hex')
      const authTag2 = Buffer.from(authTag, 'hex')
      const decipher = crypto.createDecipheriv(ALGO, process.env.VUE_APP_API_ENCRYPTION_KEY, iv2)
      decipher.setAuthTag(authTag2)
      let str = decipher.update(enc, 'hex', 'utf8')
      str += decipher.final('utf8')
      return str
    }
  },
  watch: {
    engine (val) {
      const { topic, qos } = this.publish
      const payload = (val) ? 'OFF' : 'ON'
      if (this.connectionType !== 'mqtt') {
        return null
      }
      this.client.publish(topic, payload, qos, error => {
        if (error) {
          console.log('Publish error', error)
        }
      })
    }
  }
}
</script>

<style lang="scss" scoped>
.home {
  // Fixed to the visible area, so a phone browser's toolbar cannot cover part of it.
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  display: grid;
  grid-template: 56px auto minmax(0, 1fr) / 320px minmax(0, 1fr);
  grid-template-areas:
    "bar bar"
    "status map"
    "actions map";
}

.bar {
  grid-area: bar;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);

  &__logo {
    height: 32px;
  }

  &__account {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    font-size: 14px;
    font-weight: 500;
    text-transform: capitalize;
  }
}

.account {
  position: relative;
}

.menu {
  position: absolute;
  z-index: 10;
  top: 100%;
  right: 0;
  width: 220px;
  padding: 12px 0 8px;
  border-radius: 8px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.16);
  font-size: 14px;
  background: var(--surface);

  &__label {
    padding: 0 16px 4px;
    color: var(--muted);
  }

  &__item.menu__item {
    display: flex;
    align-items: center;
    width: 100%;
    min-height: 44px;
    padding: 0 16px;
    color: var(--text);
    text-decoration: none;

    &:hover {
      background: var(--ground);
    }
  }

  &__item--last {
    margin-top: 8px;
    border-top: 1px solid var(--border);
  }
}

.panel {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 24px;
  background: var(--surface);
  border-right: 1px solid var(--border);

  &--status {
    grid-area: status;
    display: block;
    padding-bottom: 0;
  }

  &--actions {
    grid-area: actions;
    padding-top: 20px;
    overflow-y: auto;
  }

  .v-btn {
    flex: none;
  }

  &__status {
    font-size: 20px;
    line-height: 28px;
    font-weight: 600;

    &--stale {
      color: var(--warning);
    }
  }

  &__connection {
    display: flex;
    flex-wrap: wrap;
    gap: 0 12px;
  }

  &__dot {
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 4px;
    border-radius: 50%;
    background: var(--control);

    &--good {
      background: var(--positive);
    }

    &--bad {
      background: var(--negative);
    }
  }

  &__detail {
    margin-top: 4px;
    font-size: 14px;
    line-height: 20px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;

    &--warning {
      color: var(--warning);
    }
  }

  &__summary {
    padding-top: 20px;
    border-top: 1px solid var(--border);
  }

  &__engine {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
    font-size: 16px;
    font-weight: 500;
  }

  &__switch {
    flex: none;
    margin: 0;
    padding: 0;

    ::v-deep .v-input--selection-controls__input {
      margin-right: 0;
    }

    // 44px tall touch area around the 24px switch
    ::v-deep input {
      top: -10px;
      height: 44px;
      max-height: none;
    }

    ::v-deep input:focus-visible ~ .v-input--switch__track {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    &.v-input--is-disabled ::v-deep .v-input--switch__track {
      color: var(--control);
      opacity: 1;
    }

    &:not(.v-input--is-label-active):not(.v-input--is-disabled) ::v-deep .v-input--switch__track {
      color: #7a8391;
      opacity: 1;
    }
  }
}

.map {
  grid-area: map;
  background: var(--ground);
  display: flex;
  align-items: center;
  justify-content: center;

  &__empty {
    max-width: 320px;
    padding: 24px;
    text-align: center;
    color: var(--muted);

    h2 {
      margin-bottom: 4px;
      font-size: 18px;
      font-weight: 600;
      color: var(--text);
    }
  }
}

// Stacked when upright. A phone on its side keeps the panel beside the map.
@media (max-width: 768px) and (orientation: portrait), (max-width: 540px) {
  .home {
    grid-template: 56px auto minmax(0, 1fr) auto / minmax(0, 1fr);
    grid-template-areas:
      "bar"
      "status"
      "map"
      "actions";
  }

  .bar {
    padding: 0 20px;
  }

  .panel {
    gap: 8px;
    padding: 12px 20px;
    border-right: 0;

    &--status {
      border-bottom: 1px solid var(--border);
    }

    &--actions {
      border-top: 1px solid var(--border);
    }

    // Above the buttons, next to the map it describes.
    &__summary {
      order: -1;
      padding: 0;
      border: 0;
    }
  }
}
</style>
