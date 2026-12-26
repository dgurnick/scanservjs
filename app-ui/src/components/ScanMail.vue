<script setup>
import { onMounted, ref } from 'vue';
import { gmailSetup } from '../classes/gmail';
import { mdiEmailOutline } from '@mdi/js';

const props = defineProps({ file: { type: String, default: '' } });
const open = ref(false);
const busy = ref(false);
const state = ref(null);
const message = ref('');
const selected = ref('');
const name = ref('');
const email = ref('');
const sender = ref('');
const password = ref('');
const editing = ref(false);
const verification = ref('');

async function configure() {
  if (busy.value) return;
  const key = password.value.replaceAll(' ', '');
  if (!/^[a-zA-Z0-9]{16}$/.test(key)) {
    verification.value = 'Enter the 16-character app password from Google.';
    return;
  }
  busy.value = true;
  verification.value = 'Checking the Gmail login…';
  try {
    const current = await request();
    if (!current.publicKey) throw Error('Gmail setup is unavailable. Refresh Settings.');
    await request(gmailSetup(current.publicKey, sender.value.trim(), key));
    await load();
    verification.value = 'Gmail verified and saved.';
  } catch (error) {
    verification.value = error.message;
  } finally {
    password.value = '';
    busy.value = false;
  }
}
function editSender(show) {
  sender.value = state.value.sender || '';
  password.value = verification.value = '';
  editing.value = show;
}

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
    if (!props.file) editSender(!result.configured);
  } catch {
    message.value = 'Mail service unavailable.';
  }
}
async function automatic(person) {
  if (busy.value) return;
  const enabled = !person.automatic;
  if (enabled && !window.confirm('Send every new completed scan to ' + person.label + '?')) return;
  busy.value = true;
  try {
    await request({ action: 'automatic', id: person.id, enabled });
    person.automatic = enabled;
    message.value = enabled ? 'Automatic delivery enabled.' : 'Automatic delivery disabled.';
  } catch (error) {
    message.value = error.message;
  } finally {
    busy.value = false;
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
  <div v-else>
    <h2>Gmail sender</h2>
    <template v-if="state">
      <div v-if="!editing" class="sender">
        <strong>{{ state.sender }}</strong>
        <v-btn :disabled="busy" @click="editSender(true)">Change</v-btn>
      </div>
      <form v-else @submit.prevent="configure">
        <p>Use a <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer">Google app password</a> with 2-Step Verification enabled.</p>
        <v-text-field v-model="sender" label="Gmail address" type="email" autocomplete="username" required :disabled="busy" />
        <v-text-field v-model="password" label="Google app password" type="password" autocomplete="off" maxlength="32" required :disabled="busy" />
        <v-btn color="primary" type="submit" :disabled="busy || !sender || !password">Verify and save</v-btn>
        <v-btn v-if="state.configured" :disabled="busy" @click="editSender(false)">Cancel</v-btn>
      </form>
      <p role="status">{{ verification }}</p>
      <small>Shared by everyone on this scanner. Only enter credentials on a trusted network.</small>
    </template>
    <h2 class="mt-6">Email recipients</h2>
    <div>
      <template v-if="state">
        <p>Choose who receives every new scan. Anyone with scanner access can change this list.</p>
        <div v-for="person in state.recipients" :key="person.id" class="d-flex align-center justify-space-between">
          <div class="recipient">
            <strong>{{ person.name }}</strong>
            <span>{{ person.email }}</span>
            <button type="button" role="switch" :aria-checked="!!person.automatic"
              :aria-label="'Auto-send to ' + person.name" :disabled="busy || !state.configured" @click="automatic(person)">
              <span class="toggle" /> Auto-send
            </button>
          </div>
          <v-btn :disabled="busy" @click="submit('remove', person.id)">Remove</v-btn>
        </div>
        <form @submit.prevent="submit('add')">
          <v-text-field v-model="name" label="Display name" maxlength="64" required />
          <v-text-field v-model="email" type="email" label="Recipient email" required />
          <v-btn type="submit" :disabled="busy || !email || !name">Add recipient</v-btn>
        </form>
      </template>
      <p role="status">{{ message }}</p>
    </div>
  </div>
</template>

<style scoped>
.recipient {display:grid;min-width:0;overflow-wrap:anywhere;padding:12px 0}
.recipient button {display:flex;align-items:center;gap:8px;justify-self:start}
.toggle {display:flex;align-items:center;width:34px;height:20px;padding:3px;border-radius:20px;background:var(--muted)}
.toggle::after {content:"";width:14px;height:14px;border-radius:50%;background:var(--panel)}
[aria-checked=true] .toggle {justify-content:flex-end;background:var(--accent)}
.sender {display:flex;align-items:center;justify-content:space-between;gap:12px;overflow-wrap:anywhere}
form {margin:12px 0}
.mail-action {display:inline-flex;vertical-align:middle}
</style>
