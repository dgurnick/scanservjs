<script setup>
import { onMounted, ref } from 'vue';
import { mdiEmailOutline } from '@mdi/js';

const props = defineProps({ file: { type: String, default: '' } });
const open = ref(false);
const busy = ref(false);
const state = ref(null);
const message = ref('');
const selected = ref('');
const password = ref('');
const name = ref('');
const email = ref('');

async function request(data) {
  const res = await fetch('api/scanmail', data ? {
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
    state.value = await request();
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
      await request({ action, id, password: password.value, name: name.value.trim(), email: email.value.trim() });
      name.value = email.value = '';
      await load();
    }
  } catch (error) {
    message.value = error.message;
  } finally {
    password.value = '';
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
          <v-select v-if="state?.recipients?.length" v-model="selected" label="Recipient" :items="state.recipients"
            item-title="name" item-value="id" :disabled="busy" />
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
      <p v-if="state && !state.configured">Set up the Gmail sender privately on the Pi before adding recipients.</p>
      <p v-if="state && !state.local">Forward port 5174 from the Pi and open http://127.0.0.1:5174/#/settings to manage recipients.</p>
      <template v-if="state?.configured">
        <p>Anyone with scanner access can send scans to these recipients.</p>
        <v-text-field v-if="state.local" v-model="password" type="password" autocomplete="current-password" label="Scanner admin password" />
        <div v-for="person in state.recipients" :key="person.id" class="d-flex align-center justify-space-between">
          <span class="text-break">{{ person.name }} {{ person.email }}</span>
          <v-btn v-if="state.local" :disabled="busy || !password" @click="submit('remove', person.id)">Remove</v-btn>
        </div>
        <form v-if="state.local" @submit.prevent="submit('add')">
          <v-text-field v-model="name" label="Display name" maxlength="64" required />
          <v-text-field v-model="email" type="email" label="Recipient email" required />
          <v-btn type="submit" :disabled="busy || !password || !email || !name">Add recipient</v-btn>
        </form>
      </template>
      <p role="status">{{ message }}</p>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.mail-action {display:inline-flex;vertical-align:middle}
</style>
