<script setup lang="ts">
// Phu Kradueng camp 2026 (temporary): the lists behind the camp app's
// sign-in. Campers on the list, and staff on the contacts list, see the
// contacts on the app's Help tab; guests see none. See server/utils/campPeople.ts.
definePageMeta({ layout: 'admin', middleware: 'admin' })

const { t } = useI18n()
const localePath = useLocalePath()

interface CampAdmin {
  people: number
  peopleList: Array<{ name: string, altName: string | null, phone: string, groupName: string | null }>
  contacts: Array<{ name: string, role: string | null, phone: string, groupName: string | null }>
}
interface SaveResult { imported: number, skippedCount: number, skipped: string[] }

const { data, refresh } = await useFetch<CampAdmin>('/api/admin/camp')

const peopleText = ref('')
const contactsText = ref('')
const busy = ref<'people' | 'contacts' | null>(null)
const notes = reactive<Record<'people' | 'contacts', { tone: 'ok' | 'err', text: string, skipped: string[] } | null>>({ people: null, contacts: null })

// The current contacts, ready to edit and save back.
watch(() => data.value?.contacts, (list) => {
  if (!list || contactsText.value) return
  contactsText.value = list.map(c => [c.name, c.role ?? '', c.phone, c.groupName ?? ''].join(', ').replace(/(, )+$/, '')).join('\n')
}, { immediate: true })

async function save(kind: 'people' | 'contacts') {
  busy.value = kind
  notes[kind] = null
  try {
    const res = await $fetch<SaveResult>(`/api/admin/camp/${kind}`, {
      method: 'POST',
      body: { text: kind === 'people' ? peopleText.value : contactsText.value }
    })
    const skippedText = res.skippedCount ? ` · ${t('adminCamp.skipped', { n: res.skippedCount })}` : ''
    notes[kind] = { tone: 'ok', text: t('adminCamp.saved', { n: res.imported }) + skippedText, skipped: res.skipped }
    if (kind === 'people') peopleText.value = ''
    await refresh()
  }
  catch (err) {
    const message = (err as { data?: { message?: string } })?.data?.message
    notes[kind] = { tone: 'err', text: message || t('adminCamp.error'), skipped: [] }
  }
  finally {
    busy.value = null
  }
}

// Other spellings ("ไอซ์ = Ice"), so campers can type either.
const spellText = ref('')
const spellBusy = ref(false)
const spellNote = ref<{ tone: 'ok' | 'err', text: string, rest: string[] } | null>(null)
async function saveSpellings() {
  spellBusy.value = true
  spellNote.value = null
  try {
    const res = await $fetch<{ updated: number, unmatched: string[], skipped: string[] }>('/api/admin/camp/spellings', {
      method: 'POST',
      body: { text: spellText.value }
    })
    const rest = [...res.unmatched, ...res.skipped]
    spellNote.value = { tone: 'ok', text: t('adminCamp.spellSaved', { n: res.updated }) + (rest.length ? ` · ${t('adminCamp.spellMissed', { n: rest.length })}` : ''), rest }
    spellText.value = ''
    await refresh()
  }
  catch (err) {
    const message = (err as { data?: { message?: string } })?.data?.message
    spellNote.value = { tone: 'err', text: message || t('adminCamp.error'), rest: [] }
  }
  finally {
    spellBusy.value = false
  }
}

function showPhone(p: string) {
  return p.length === 10 ? `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}` : p
}
</script>

<template>
  <div class="admin-wrap">
    <div class="page-head">
      <div>
        <NuxtLink :to="localePath('/admin')" class="back">{{ t('adminCamp.back') }}</NuxtLink>
        <h1>{{ t('adminCamp.title') }}</h1>
        <p class="sub">{{ t('adminCamp.lead') }}</p>
      </div>
    </div>

    <section class="panel">
      <div class="panel__head">
        <h2>{{ t('adminCamp.peopleTitle') }}</h2>
        <p>{{ t('adminCamp.peopleHint') }}</p>
        <p class="count">{{ t('adminCamp.peopleCount', { n: data?.people ?? 0 }) }}</p>
      </div>
      <textarea v-model="peopleText" class="input" rows="6" spellcheck="false" />
      <div class="actions">
        <button type="button" class="btn btn--primary" :disabled="!!busy || !peopleText.trim()" @click="save('people')">
          {{ busy === 'people' ? t('adminCamp.saving') : t('adminCamp.save') }}
        </button>
        <p v-if="notes.people" class="note" :class="`note--${notes.people.tone}`">{{ notes.people.text }}</p>
      </div>
      <ul v-if="notes.people?.skipped.length" class="skipped">
        <li v-for="(line, i) in notes.people.skipped" :key="i">{{ line }}</li>
      </ul>
      <table v-if="data?.peopleList.length" class="list">
        <thead>
          <tr>
            <th>{{ t('adminCamp.colGroup') }}</th>
            <th>{{ t('adminCamp.colNick') }}</th>
            <th>{{ t('adminCamp.colAlt') }}</th>
            <th class="num">{{ t('adminCamp.colPhone') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(p, i) in data.peopleList" :key="i">
            <td>{{ p.groupName }}</td>
            <td>{{ p.name }}</td>
            <td :class="{ none: !p.altName }">{{ p.altName || t('adminCamp.altNone') }}</td>
            <td class="num">{{ showPhone(p.phone) }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <section class="panel">
      <div class="panel__head">
        <h2>{{ t('adminCamp.spellTitle') }}</h2>
        <p>{{ t('adminCamp.spellHint') }}</p>
      </div>
      <textarea v-model="spellText" class="input" rows="5" spellcheck="false" placeholder="ไอซ์ = Ice" />
      <div class="actions">
        <button type="button" class="btn btn--primary" :disabled="spellBusy || !spellText.trim()" @click="saveSpellings">
          {{ spellBusy ? t('adminCamp.saving') : t('adminCamp.save') }}
        </button>
        <p v-if="spellNote" class="note" :class="`note--${spellNote.tone}`">{{ spellNote.text }}</p>
      </div>
      <ul v-if="spellNote?.rest.length" class="skipped">
        <li v-for="(line, i) in spellNote.rest" :key="i">{{ line }}</li>
      </ul>
    </section>

    <section class="panel">
      <div class="panel__head">
        <h2>{{ t('adminCamp.contactsTitle') }}</h2>
        <p>{{ t('adminCamp.contactsHint') }}</p>
      </div>
      <textarea v-model="contactsText" class="input" rows="8" spellcheck="false" />
      <div class="actions">
        <button type="button" class="btn btn--primary" :disabled="!!busy" @click="save('contacts')">
          {{ busy === 'contacts' ? t('adminCamp.saving') : t('adminCamp.save') }}
        </button>
        <p v-if="notes.contacts" class="note" :class="`note--${notes.contacts.tone}`">{{ notes.contacts.text }}</p>
      </div>
      <ul v-if="notes.contacts?.skipped.length" class="skipped">
        <li v-for="(line, i) in notes.contacts.skipped" :key="i">{{ line }}</li>
      </ul>
      <table v-if="data?.contacts.length" class="list">
        <tbody>
          <tr v-for="(c, i) in data.contacts" :key="i">
            <td>{{ c.name }}</td>
            <td>{{ c.role }}</td>
            <td>{{ c.groupName }}</td>
            <td class="num">{{ showPhone(c.phone) }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else class="sub">{{ t('adminCamp.contactsNone') }}</p>
    </section>
  </div>
</template>

<style scoped>
.admin-wrap { max-width: 1120px; margin: 0 auto; padding: 3rem 2rem 5rem; }
.page-head { margin-bottom: 2.5rem; }
.page-head h1 { font-family: var(--font-serif); font-size: 2.5rem; font-weight: 200; margin-top: 0.5rem; }
.back { display: inline-block; font-size: 0.58rem; letter-spacing: 0.18em; text-transform: uppercase; color: var(--muted); text-decoration: none; }
.back:hover { color: var(--accent); }
.sub { font-size: 0.78rem; line-height: 1.7; color: var(--muted); margin-top: 0.35rem; max-width: 60ch; }
.panel { border: 1px solid var(--subtle); padding: 1.5rem; margin-bottom: 1.5rem; }
.panel__head { margin-bottom: 1.1rem; }
.panel__head h2 { font-family: var(--font-serif); font-size: 1.4rem; font-weight: 300; }
.panel__head p { color: var(--muted); font-size: 0.72rem; line-height: 1.6; margin-top: 0.25rem; max-width: 70ch; }
.panel__head .count { color: var(--dark); font-size: 0.8rem; }
.input { box-sizing: border-box; width: 100%; padding: 0.7rem 0.8rem; border: 1px solid var(--subtle); background: var(--body-bg); color: var(--dark); font-family: ui-monospace, monospace; font-size: 0.72rem; line-height: 1.6; resize: vertical; }
.input:focus { outline: none; border-color: var(--accent); }
.actions { display: flex; align-items: center; gap: 1.2rem; flex-wrap: wrap; margin-top: 0.9rem; }
.btn { border: 1px solid var(--subtle); background: none; color: var(--dark); cursor: pointer; font-size: 0.6rem; letter-spacing: 0.16em; text-transform: uppercase; padding: 0.7rem 1.4rem; }
.btn:disabled { opacity: 0.5; cursor: default; }
.btn--primary { background: var(--dark); border-color: var(--dark); color: var(--paper); }
.btn--primary:hover:not(:disabled) { background: var(--accent); border-color: var(--accent); }
.note { font-size: 0.72rem; }
.note--ok { color: #17684f; }
.note--err { color: var(--accent); }
.skipped { margin: 0.8rem 0 0; padding-left: 1.1rem; font-family: ui-monospace, monospace; font-size: 0.64rem; color: var(--muted); }
.list { width: 100%; border-collapse: collapse; margin-top: 1.4rem; font-size: 0.8rem; }
.list th { padding: 0 0.6rem 0.5rem 0; text-align: left; font-weight: 400; font-size: 0.58rem; letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted); }
.list th.num { text-align: right; }
.list .none { color: var(--muted); }
.list td { padding: 0.55rem 0.6rem 0.55rem 0; border-top: 1px solid var(--subtle); }
.list .num { font-variant-numeric: tabular-nums; text-align: right; }
@media (max-width: 720px) { .admin-wrap { padding: 2rem 1rem 4rem; } }
</style>
