<script setup>
import { mdiScanner, mdiWhiteBalanceSunny, mdiWeatherNight, mdiFolderOutline, mdiCogOutline } from '@mdi/js';
import { appTitle, preferences } from '../classes/preferences';

defineProps({ dark: Boolean });
const links = [
  ['/', 'scan', mdiScanner], ['/files', 'files', mdiFolderOutline], ['/settings', 'settings', mdiCogOutline]
];
</script>

<template>
  <header>
    <router-link class="logo" to="/"><v-icon :icon="mdiScanner" /><span :title="appTitle">{{ appTitle }}</span></router-link>
    <nav aria-label="Main">
      <router-link v-for="[path, label, icon] in links" :key="path" :to="path">
        <v-icon :icon="icon" />{{ $t('navigation.' + label) }}
      </router-link>
    </nav>
    <button aria-label="Toggle theme" @click="preferences.theme = dark ? 'light' : 'dark'">
      <v-icon :icon="dark ? mdiWhiteBalanceSunny : mdiWeatherNight" />
    </button>
  </header>
</template>

<style scoped>
header,nav,a,button {display:flex;align-items:center}
header {min-height:94px;gap:26px}
.logo span {overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.logo {min-width:0;max-width:calc(100% - 54px);font-weight:750;font-size:23px;letter-spacing:-.8px;gap:10px;margin-right:auto}
.logo .v-icon {color:white;background:#00776a;border-radius:12px;width:42px;height:42px;font-size:24px}
a,button {text-decoration:none;color:var(--ink);font-weight:600;background:transparent}
nav {gap:4px;padding:4px;background:var(--panel);border:1px solid var(--line);border-radius:16px}
nav a {color:var(--muted);gap:8px;justify-content:center;padding:9px 16px;border-radius:12px}
nav a:hover,button:hover {background:var(--bg);color:var(--accent)}
nav .router-link-exact-active {background:var(--wash);color:var(--accent)}
button {flex-shrink:0;justify-content:center;width:42px;height:42px;border:1px solid var(--line);border-radius:50%;background:var(--panel)}
@media(max-width:720px) {
  header {flex-wrap:wrap;padding:16px 0;gap:12px}
  nav {order:3;width:100%;font-size:14px}
  nav a {flex:1;padding:9px 2px;gap:5px}
  nav .v-icon {font-size:17px}
}
@media(max-width:360px) {nav .v-icon {display:none}}
</style>
