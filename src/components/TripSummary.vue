<template>
  <section v-if="trip || odometer !== null" class="summary" aria-label="Distance and speed">
    <template v-if="trip">
      <div class="summary__row">
        <h2 class="summary__title">Last trip</h2>
        <span v-if="trip.timed" class="summary__note">{{ times }}</span>
      </div>
      <dl class="summary__figures">
        <div v-for="{ label, value, unit } in figures" :key="label" class="summary__figure">
          <dt>{{ label }}</dt>
          <dd>{{ value }}<small v-if="unit"> {{ unit }}</small></dd>
        </div>
      </dl>
    </template>
    <div v-if="odometer !== null" class="summary__row summary__row--total">
      <span class="summary__note">Distance tracked</span>
      <span>{{ total }} km</span>
    </div>
  </section>
</template>

<script>
import { formatDay, formatDuration, formatTime } from '@/utils/track'

export default {
  name: 'TripSummary',
  props: {
    trip: { type: Object, default: null },
    // Metres counted by the tracker since it was installed, which may differ from the dashboard.
    odometer: { type: Number, default: null },
    now: { type: Date, required: true }
  },
  computed: {
    times () {
      const { from, to } = this.trip
      const day = formatDay(from, this.now)
      return `${day === 'today' ? '' : `${day}, `}${formatTime(from)} to ${formatTime(to)}`
    },
    figures () {
      const { metres, estimated, duration, average, top } = this.trip
      const km = metres / 1000
      return [
        { label: estimated ? 'Distance, about' : 'Distance', value: km < 10 ? km.toFixed(1) : Math.round(km), unit: 'km' },
        duration !== null && { label: 'Time', value: formatDuration(duration) },
        average !== null && { label: 'Average', value: Math.round(average), unit: 'km/h' },
        top !== null && { label: 'Top speed', value: Math.round(top), unit: 'km/h' }
      ].filter(Boolean)
    },
    total () {
      return Math.round(this.odometer / 1000).toLocaleString('en-GB')
    }
  }
}
</script>

<style lang="scss" scoped>
.summary {
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: 14px;
  line-height: 20px;
  font-variant-numeric: tabular-nums;

  &__row {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }

  &__title {
    font-size: 14px;
    line-height: 20px;
    font-weight: 600;
  }

  &__note,
  dt {
    color: var(--muted);
  }

  &__figures {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }

  &__figure {
    display: flex;
    flex-direction: column-reverse;
    justify-content: flex-end;
  }

  dt {
    font-size: 12px;
    line-height: 16px;
  }

  dd {
    margin: 0;
    font-size: 18px;
    line-height: 24px;
    font-weight: 600;
    white-space: nowrap;
  }

  small {
    font-size: 12px;
    line-height: 1;
    font-weight: 500;
  }
}

@media (max-width: 768px) and (orientation: portrait), (max-width: 540px) {
  .summary {
    gap: 6px;

    &__figures {
      display: flex;
      justify-content: space-between;
      gap: 8px;
    }

    dd {
      font-size: 16px;
      line-height: 20px;
    }
  }
}
</style>
