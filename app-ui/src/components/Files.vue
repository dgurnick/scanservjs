<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { mdiRefresh, mdiDeleteOutline, mdiDownloadOutline, mdiPencilOutline, mdiFileDocumentOutline } from '@mdi/js';
import { preferences } from '../classes/preferences';
import ScanMail from './ScanMail.vue';

defineEmits(['mask', 'notify']);
const files = ref([]);
const actions = ref([]);
const selected = ref([]);
const query = ref('');
const order = ref('recent');
const busy = ref(false);
const error = ref('');
const page = ref(1);
const pageSize = 20;
const url = name => 'api/v1/files/' + encodeURIComponent(name);
const filtered = computed(() => {
  const match = query.value.trim().toLowerCase();
  const result = files.value.filter(f => f.name.toLowerCase().includes(match));
  if (order.value === 'name') return result.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (order.value === 'size') return result.sort((a, b) => b.size - a.size);
  return result.sort((a, b) => b.lastModified - a.lastModified);
});
const pages = computed(() => Math.max(1, Math.ceil(filtered.value.length / pageSize)));
const visible = computed(() => filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize));
const all = computed(() => visible.value.every(file => selected.value.includes(file.name)));
watch([query, order], () => {
  page.value = 1;
  selected.value = [];
});
function selectPage() {
  const names = visible.value.map(f => f.name);
  selected.value = all.value ? selected.value.filter(n => !names.includes(n)) : [...new Set([...selected.value, ...names])];
}
async function load() {
  const response = await fetch('api/v1/files', { cache: 'no-store' });
  if (!response.ok) throw Error();
  files.value = await response.json();
  selected.value = [];
  page.value = Math.min(page.value, pages.value);
}
async function refresh() {
  busy.value = true;
  error.value = '';
  try {
    await load();
  } catch {
    error.value = 'Could not load scans. Try refreshing.';
  } finally {
    busy.value = false;
  }
}
async function change(names, method, action = '') {
  if (busy.value) return;
  if (method === 'DELETE' && !window.confirm('Permanently delete ' +
    (names.length === 1 ? names[0] : names.length + ' selected scans') + '?')) return;
  const options = { method };
  if (method === 'PUT') {
    const newName = window.prompt('New filename including extension', names[0])?.trim();
    if (!newName || newName === names[0]) return;
    if (files.value.some(f => f.name === newName)) {
      error.value = 'A file already has that name.';
      return;
    }
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify({ newName });
  }
  busy.value = true;
  error.value = '';
  try {
    for (const name of names) {
      const suffix = action ? '/actions/' + encodeURIComponent(action) : '';
      const response = await fetch(url(name) + suffix, options);
      if (!response.ok) throw Error();
    }
  } catch {
    error.value = 'Could not complete the action. Check the file list before retrying.';
  } finally {
    try {
      await load();
    } catch {
      error.value = 'Refresh to check the latest files.';
    }
    busy.value = false;
  }
}
onMounted(async () => {
  await refresh();
  try {
    const context = await fetch('api/v1/context');
    if (context.ok) actions.value = (await context.json()).actions || [];
  } catch {
    // File access remains available while the scanner is offline.
  }
});
</script>

<template>
  <div>
    <div class="page-title">
      <h1>{{ $t('navigation.files') }} <small class="muted">{{ files.length }}</small></h1>
      <router-link to="/">New scan</router-link>
    </div>
    <div class="sheet">
      <div class="tools">
        <input v-model="query" type="search" placeholder="Search filenames" aria-label="Search filenames">
        <select v-model="order" aria-label="Sort files">
          <option value="recent">Newest first</option>
          <option value="name">Name A–Z</option>
          <option value="size">Largest first</option>
        </select>
        <button aria-label="Refresh files" :disabled="busy" @click="refresh"><v-icon :icon="mdiRefresh" /></button>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <div v-if="visible.length" class="selection">
        <label><input type="checkbox" :checked="all" :disabled="busy" @change="selectPage"> Select page</label>
        <template v-if="selected.length">
          <button v-for="action in actions" :key="action" :disabled="busy" @click="change(selected, 'POST', action)">{{ action }}</button>
          <button class="danger" :disabled="busy" @click="change(selected, 'DELETE')">Delete selected ({{ selected.length }})</button>
        </template>
      </div>
      <p v-else class="empty">{{ busy ? 'Loading…' : query ? 'No matching scans.' : 'Your saved scans will appear here.' }}</p>
      <article v-for="file in visible" :key="file.name">
        <input v-model="selected" type="checkbox" :aria-label="'Select ' + file.name" :value="file.name" :disabled="busy">
        <img v-if="preferences.thumbnails.show" :width="preferences.thumbnails.size" :height="preferences.thumbnails.size" loading="lazy"
          :src="url(file.name) + '/thumbnail'" alt="">
        <v-icon v-else :icon="mdiFileDocumentOutline" />
        <div class="detail">
          <a :href="url(file.name)" download>{{ file.name }}</a>
          <small>{{ new Date(file.lastModified).toLocaleString() }} · {{ file.sizeString }}</small>
        </div>
        <div class="controls">
          <a :href="url(file.name)" download :aria-label="'Download ' + file.name" title="Download"><v-icon :icon="mdiDownloadOutline" /></a>
          <ScanMail :file="file.name" />
          <button :aria-label="'Rename ' + file.name" title="Rename" :disabled="busy" @click="change([file.name], 'PUT')"><v-icon :icon="mdiPencilOutline" /></button>
          <button class="danger" :aria-label="'Delete ' + file.name" title="Delete" :disabled="busy" @click="change([file.name], 'DELETE')"><v-icon :icon="mdiDeleteOutline" /></button>
        </div>
      </article>
      <div v-if="pages > 1" class="selection">
        <button :disabled="page === 1" @click="page--">Previous</button>
        {{ page }} / {{ pages }}
        <button :disabled="page === pages" @click="page++">Next</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tools,.selection,article,.controls,label {display:flex;align-items:center;gap:12px}
.tools,.selection {flex-wrap:wrap}
.tools input {flex:1;min-width:160px}
.selection {min-height:56px;justify-content:space-between;font-size:14px;color:var(--muted)}
article {padding:14px 0;border-top:1px solid var(--line)}
input[type=checkbox] {appearance:auto;width:17px;height:17px;accent-color:var(--accent)}
img {object-fit:contain;background:var(--bg);border-radius:8px;max-width:22vw}
.detail {flex:1;min-width:0;overflow-wrap:anywhere}
.detail small {display:block;margin-top:3px}
a {color:var(--accent);font-weight:600;text-decoration:none}
a:hover {text-decoration:underline}
.controls {gap:4px;color:var(--accent)}
.controls a {padding:8px}
.empty {padding:56px 0;text-align:center;color:var(--muted)}
@media(max-width:650px) {
  article {flex-wrap:wrap}
  .controls {width:100%;justify-content:flex-end}
  .tools input {flex-basis:100%}
}
</style>
