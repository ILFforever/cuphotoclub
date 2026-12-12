<script setup lang="ts">
// Who to turn to and how to stay safe. No staff phone numbers here: campers
// get their group leader's number in the group's LINE chat.
defineProps<{ red: boolean, staff?: boolean }>()
const emit = defineEmits<{ 'toggle-red': [] }>()
const { t, tm, rt } = useI18n()
const localePath = useLocalePath()

const safety = computed(() => (tm('camp.app.safety') as unknown[]).map(m => rt(m as Parameters<typeof rt>[0])))
</script>

<template>
  <div>
    <section class="band">
      <div class="emerg">
        <h2 class="h">{{ t('camp.app.emergencyTitle') }}</h2>
        <p>{{ t('camp.app.emergencyLead') }}</p>
        <a class="btn emerg__call" href="tel:1669">{{ t('camp.app.call1669') }}</a>
      </div>
    </section>

    <section class="band">
      <h2 class="h">{{ t('camp.app.leaderTitle') }}</h2>
      <p>{{ t('camp.app.leaderLead') }}</p>
    </section>

    <section class="band">
      <h2 class="h">{{ t('camp.app.rangersTitle') }}</h2>
      <p>{{ t('camp.app.rangersLead') }}</p>
    </section>

    <section class="band">
      <h2 class="h">{{ t('camp.app.safetyTitle') }}</h2>
      <ul class="list">
        <li v-for="(s, i) in safety" :key="i">{{ s }}</li>
      </ul>
    </section>

    <section class="band">
      <div class="pair red">
        <div>
          <h2 class="h">{{ t('camp.app.redMode') }}</h2>
          <p class="sub">{{ t('camp.app.redModeHint') }}</p>
        </div>
        <button type="button" class="btn" :class="{ 'btn--line': !red }" :aria-pressed="red" @click="emit('toggle-red')">
          {{ red ? t('camp.app.redModeOn') : t('camp.app.redMode') }}
        </button>
      </div>
    </section>

    <section v-if="staff" class="band">
      <p class="links">
        <NuxtLink :to="localePath('/events/phukradueng-2026/staff/help')">{{ t('camp.app.staffHelp') }}</NuxtLink>
        <NuxtLink :to="localePath('/events/phukradueng-2026/staff/sync')">{{ t('camp.app.staffSync') }}</NuxtLink>
      </p>
    </section>
  </div>
</template>

<style scoped>
.emerg { background: var(--emerg-bg); color: var(--emerg-ink); padding: 1rem 1.1rem; border-radius: 12px; }
.emerg .h { color: inherit; }
.emerg__call { margin-top: 0.8rem; background: var(--emerg-ink); color: var(--emerg-bg) !important; }
.red { align-items: center; }
.red .btn { flex: none; }
.links { display: flex; gap: 1.2rem; }
</style>
