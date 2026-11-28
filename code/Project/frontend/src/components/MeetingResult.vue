<script setup>
import { computed } from 'vue';
import { useMobilityStore } from '../stores/mobility.js';
import { duration, time, statusLabels } from '../services/format.js';
import Icon from './Icon.vue';
const store = useMobilityStore();
const result = computed(() => store.result);
const myParticipant = computed(() =>
  store.current?.participants.find(participant => participant.user_id === store.me?.id),
);
const placeName = computed(() => result.value?.place?.name || result.value?.place_name);
</script>
<template>
  <section v-if="result || store.individualRoute" class="result-card" aria-live="polite">
    <header class="row between">
      <span class="eyebrow">
        {{ store.individualRoute ? 'YOUR ROUTE' : store.preview ? 'BEST MEETING PLACE' : 'CURRENT MEETING' }}
      </span>
      <button
        v-if="store.preview || store.individualRoute"
        class="icon-button"
        aria-label="Close result"
        @click="store.individualRoute = null; store.preview = null; if (!store.current) store.notice = ''"
      >
        <Icon name="close" />
      </button>
    </header>

    <template v-if="!store.individualRoute">
      <h2>{{ placeName }}</h2>
      <div class="meeting-time">
        <Icon name="clock" />
        <strong>{{ time(result.meeting_at) }}</strong>
        <span>{{ store.preview ? `Together in ${duration(result.wait_seconds)}` : 'Planned time for the group' }}</span>
      </div>

      <details
        v-for="participant in result.participants"
        :key="participant.user_id"
        class="participant-route"
        :open="participant.user_id === store.me?.id"
      >
        <summary>
          <div>
            <strong>{{ participant.nickname }} {{ participant.user_id === store.me?.id ? '· you' : '' }}</strong>
            <small>{{ duration(participant.travel_seconds) }} travel · arrival {{ time(participant.arrival_at) }}</small>
          </div>
          <span v-if="participant.tracking" class="status-tag" :class="participant.tracking.status">
            {{ statusLabels[participant.tracking.status] }}
          </span>
          <Icon v-else name="chevron" />
        </summary>

        <div class="route-detail">
          <p>Earliest departure: <strong>{{ time(participant.departure_at) }}</strong>.</p>
          <p v-if="participant.tracking?.estimated_arrival_at">
            Updated estimate: <strong>{{ time(participant.tracking.estimated_arrival_at) }}</strong>
            · remaining {{ duration(participant.tracking.remaining_seconds) }}.
          </p>
          <p v-if="participant.tracking?.note" class="muted">{{ participant.tracking.note }}</p>

          <template v-if="participant.route">
            <div
              v-for="(segment, index) in participant.route.segments"
              :key="index"
              v-show="segment.kind !== 'access'"
              class="route-step"
            >
              <Icon :name="segment.mode === 'car' ? 'car' : segment.mode === 'transition' ? 'clock' : 'walk'" />
              <span>
                {{ segment.instruction || (segment.mode === 'car' ? 'Driving' : 'Walking') }}
                · {{ duration(segment.duration_seconds) }}
                <small v-for="(instruction, instructionIndex) in segment.instructions || []" :key="instructionIndex">
                  {{ instruction }}
                </small>
              </span>
            </div>
            <div v-if="participant.route.indoor" class="indoor">
              <strong>{{ participant.route.building?.name }} → {{ participant.route.indoor.room_name }}</strong>
              <p>{{ participant.route.indoor.instructions }}</p>
              <small>{{ duration(participant.route.indoor.duration_seconds) }} indoors</small>
            </div>
          </template>
          <p v-else class="muted">Waiting for position.</p>
        </div>
      </details>

      <button
        v-if="store.preview"
        class="primary full"
        :disabled="store.busy || !store.connected"
        @click="store.createMeeting"
      >
        <Icon name="check" />Confirm this meeting
      </button>
      <div v-else-if="myParticipant" class="progress-actions">
        <button
          v-if="myParticipant.route?.segments.some(segment => segment.mode === 'car')"
          class="secondary"
          @click="store.progress('walking')"
        >
          I have parked
        </button>
        <button v-if="myParticipant.route?.indoor" class="secondary" @click="store.progress('indoor')">
          I am inside the building
        </button>
        <button class="primary" @click="store.progress('arrived')">I have arrived</button>
        <button class="text-button" @click="store.progress('outdoor')">Reset my progress</button>
      </div>
      <button v-if="store.current && !store.preview" class="text-button full" @click="store.finishMeeting">
        End the meeting for everyone
      </button>
    </template>

    <template v-else>
      <h2>{{ store.individualRoute.indoor?.room_name || store.individualRoute.destination.name }}</h2>
      <p>{{ duration(store.individualRoute.duration_seconds) }} · {{ Math.round(store.individualRoute.distance_meters) }} m outdoors</p>
      <div v-for="(segment, index) in store.individualRoute.segments" :key="index" class="route-step">
        <Icon :name="segment.mode === 'car' ? 'car' : 'walk'" />
        <span>
          {{ segment.instruction || (segment.mode === 'car' ? 'Driving' : 'Walking') }}
          · {{ duration(segment.duration_seconds) }}
          <small v-for="(instruction, instructionIndex) in segment.instructions || []" :key="instructionIndex">
            {{ instruction }}
          </small>
        </span>
      </div>
      <div v-if="store.individualRoute.indoor" class="indoor">
        <strong>{{ store.individualRoute.building?.name }}</strong>
        <p>{{ store.individualRoute.indoor.instructions }}</p>
        <small>{{ duration(store.individualRoute.indoor.duration_seconds) }}</small>
      </div>
    </template>

    <div class="route-legend">
      <i class="legend-line"></i>Driving
      <i class="legend-line dashed"></i>Walking
    </div>
  </section>
</template>
