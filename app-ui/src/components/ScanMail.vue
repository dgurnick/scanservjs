<script setup>
import { onMounted, ref } from 'vue';
import { mdiEmailOutline } from '@mdi/js';

const props = defineProps({ file: { type: String, default: '' } });
const open = ref(false);
const busy = ref(false);
const state = ref(null);
const message = ref('');
const selected = ref('');
const name = ref('');
const email = ref('');

async function request(data) {
  const res = await fetch('api/v1/scanmail', data ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  } : { cache: 'no-store' });
  if (!res.headers.get('content-type')?.includes('application/json')) throw Error('Mail service unavailable.');
  const result = await res.json();
  if (!res.ok) throw Error(result.error || 'Mail request failed.');
  return result;
}
async function load() {
  message.value = '';
  selected.value = '';
  state.value = null;
  try {
    const result = await request();
    if (!Array.isArray(result.recipients)) throw Error('Mail service unavailable.');
    result.recipients.forEach(person => {
      person.label = person.email ? `${person.name} <${person.email}>` : person.name;
    });
    state.value = result;
  } catch {
    message.value = 'Mail service unavailable.';
  }
}
async function submit(action, id) {
  if (busy.value) return;
  if (action === 'remove' && !window.confirm('Remove this saved recipient?')) return;
  busy.value = true;
  message.value = '';
  try {
    if (action === 'send') {
      await request({ action, id, file: props.file });
      message.value = 'Gmail accepted the scan for delivery.';
      selected.value = '';
    } else {
      await request({ action, id, name: name.value.trim(), email: email.value.trim() });
      name.value = email.value = '';
      await load();
    }
  } catch (error) {
    message.value = error.message;
  } finally {
    busy.value = false;
  }
}
onMounted(() => {
  if (!props.file) load();
});
</script>

<template>
  <div v-if="file" class="mail-action">
    <v-btn :aria-label="'Email ' + file" :icon="mdiEmailOutline" size="small" variant="text" @click="open = true; load()" />
    <v-dialog v-model="open" :persistent="busy" max-width="460">
      <v-card title="Email scan">
        <v-card-text>
          <p class="mb-4 text-break">{{ file }}</p>
          <v-select v-if="state?.configured && state.recipients.length" v-model="selected" label="Recipient" :items="state.recipients"
            item-title="label" item-value="id" :disabled="busy" />
          <p v-else-if="state">Configure the sender and recipients in <router-link to="/settings" @click="open = false">Settings</router-link>.</p>
          <p role="status">{{ message }}</p>
        </v-card-text>
        <v-card-actions>
          <v-btn :disabled="busy" @click="open = false">Close</v-btn>
          <v-btn color="primary" :disabled="!selected || busy" :loading="busy" @click="submit('send', selected)">Send scan</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
  <v-card v-else class="mb-4" title="Email recipients" variant="outlined">
    <v-card-text>
      <p v-if="state && !state.configured">Gmail delivery is not configured. Run python3 services/scanservjs/mail/mailer.py setup on the Pi.</p>
      <template v-if="state">
        <p>Anyone with scanner access can edit this list and email scans.</p>
        <div v-for="person in state.recipients" :key="person.id" class="d-flex align-center justify-space-between">
          <span class="text-break">{{ person.name }} {{ person.email }}</span>
          <v-btn :disabled="busy" @click="submit('remove', person.id)">Remove</v-btn>
        </div>
        <form @submit.prevent="submit('add')">
          <v-text-field v-model="name" label="Display name" maxlength="64" required />
          <v-text-field v-model="email" type="email" label="Recipient email" required />
          <v-btn type="submit" :disabled="busy || !email || !name">Add recipient</v-btn>
        </form>
      </template>
      <p role="status">{{ message }}</p>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.mail-action {display:inline-flex;vertical-align:middle}
</style>
