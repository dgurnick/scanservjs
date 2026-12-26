import { computed, reactive, watch } from 'vue';
import Storage from './storage';

const storage = Storage.instance();
const saved = storage.settings;
const previous = localStorage.getItem('studio-theme');
if (previous) saved.theme = previous;
else if (!localStorage.settings) saved.theme = 'light';
export const preferences = reactive(saved);
export const appTitle = computed(() => preferences.appTitle?.trim() || 'scanservjs');
watch(preferences, value => {
  storage.settings = value;
  localStorage.removeItem('studio-theme');
}, { immediate: true, flush: 'sync' });
