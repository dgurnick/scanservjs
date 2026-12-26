<script setup>
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import Constants from '../classes/constants';
import { preferences } from '../classes/preferences';
import ScanMail from './ScanMail.vue';

defineEmits(['mask', 'notify']);
const { locale } = useI18n({ useScope: 'global' });
const status = ref('');
const resetting = ref(false);
async function refreshDevice() {
  if (!window.confirm('Refresh scanner detection and clear the shared preview?')) return;
  resetting.value = true;
  try {
    const result = await fetch('api/v1/context', { method: 'DELETE' });
    if (!result.ok) throw Error();
    const context = await fetch('api/v1/context');
    if (!context.ok) throw Error();
    status.value = (await context.json()).devices.map(d => d.name).join(', ') || 'No scanner detected.';
  } catch {
    status.value = 'Could not refresh the scanner.';
  } finally {
    resetting.value = false;
  }
}
function clearPresets() {
  if (!window.confirm('Remove all personal presets in this browser?')) return;
  localStorage.removeItem('studio-presets');
  localStorage.removeItem('request');
  status.value = 'Personal presets cleared.';
}
</script>

<template>
  <div>
    <div class="page-title">
      <h1>{{ $t('navigation.settings') }}</h1>
      <router-link to="/about">{{ $t('navigation.about') }} →</router-link>
    </div>
    <div class="preferences">
      <div>
        <div class="sheet">
          <h2>This browser</h2>
          <label>App title
            <input v-model="preferences.appTitle" type="text" maxlength="64" placeholder="scanservjs" autocomplete="off">
          </label>
          <small>Clear the title to restore scanservjs.</small>
          <label>{{ $t('settings.theme') }}
            <select v-model="preferences.theme">
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">System</option>
            </select>
          </label>
          <label>{{ $t('settings.locale') }}
            <select v-model="preferences.locale" @change="locale = preferences.locale">
              <option v-for="code in Constants.Locales" :key="code" :value="code">{{ $t('locales.' + code) }}</option>
            </select>
          </label>
          <label>Open Files after scanning<input v-model="preferences.showFilesAfterScan" type="checkbox"></label>
          <label>Show file thumbnails<input v-model="preferences.thumbnails.show" type="checkbox"></label>
          <label v-if="preferences.thumbnails.show">Thumbnail size
            <input v-model.number="preferences.thumbnails.size" type="range" min="32" max="128" step="16">
          </label>
        </div>
        <div class="sheet">
          <h2>Maintenance</h2>
          <button :disabled="resetting" @click="refreshDevice">Refresh scanner detection</button>
          <button class="danger" @click="clearPresets">Clear personal presets</button>
          <p role="status">{{ status }}</p>
        </div>
      </div>
      <div class="sheet"><ScanMail /></div>
    </div>
  </div>
</template>

<style scoped>
.preferences {display:grid;grid-template-columns:1fr 1fr;gap:22px;align-items:start}
.sheet + .sheet {margin-top:22px}
label {display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:56px;border-top:1px solid var(--line);padding:8px 0}
input[type=text] {width:55%;padding:10px 12px;border:1px solid var(--line);border-radius:10px;color:var(--ink);background:var(--bg)}
input[type=checkbox] {appearance:auto;width:19px;height:19px}
label select,label input[type=range] {max-width:55%}
button {display:block}
a {color:var(--accent);text-decoration:none;font-weight:600}
@media(max-width:800px) {.preferences {grid-template-columns:minmax(0,1fr);gap:14px}}
</style>
