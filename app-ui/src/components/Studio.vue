<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import ScanMail from './ScanMail.vue';
import { Cropper } from 'vue-advanced-cropper';
import { mdiScanner, mdiFileDocumentOutline, mdiPaletteOutline, mdiReceipt, mdiImageOutline,
  mdiCardAccountDetailsOutline, mdiLightningBoltOutline, mdiTune, mdiWeatherNight,
  mdiWhiteBalanceSunny, mdiFolderOutline, mdiCheckCircle, mdiCrop, mdiPlus } from '@mdi/js';

defineEmits(['mask', 'notify']);
const device = ref(null);
const recent = ref([]);
const error = ref('');
const busy = ref('');
const seconds = ref(0);
const preview = ref('');
const cropView = ref(null);
const corrected = ref('');
const correctedView = ref(null);
const geometry = ref(null);
const correctedReady = ref(false);
const suggested = computed(() => selected.value === 'Receipt' && geometry.value?.bounds);
const showCorrected = computed(() => straighten.value && !!corrected.value);
const front = ref('');
const cardRegion = ref({});
const saved = ref('');
const dark = ref(localStorage.getItem('studio-theme') === 'dark');
const personal = ref(JSON.parse(localStorage.getItem('studio-presets') || '[]'));
const formats = {
  'Searchable PDF': '@:pipeline.ocr | PDF (JPG | @:pipeline.high-quality)',
  PDF: 'PDF (JPG | @:pipeline.high-quality)',
  JPEG: 'JPG | @:pipeline.high-quality',
  PNG: 'PNG'
};
const presets = [
  ['Document', mdiFileDocumentOutline, 300, 'Gray', 'Searchable PDF'],
  ['Colour document', mdiPaletteOutline, 300, 'Color', 'Searchable PDF'],
  ['Receipt', mdiReceipt, 300, 'Gray', 'PDF'],
  ['Photograph', mdiImageOutline, 600, 'Color', 'JPEG'],
  ['ID card', mdiCardAccountDetailsOutline, 300, 'Color', 'PDF'],
  ['Quick scan', mdiLightningBoltOutline, 150, 'Color', 'JPEG'],
  ['Custom', mdiTune, 300, 'Color', 'PDF']
];
const selected = ref('');
const dpi = ref(300);
const mode = ref('Gray');
const format = ref('PDF');
const advanced = ref(false);
const straighten = ref(false);
const deskewFilter = 'Auto-straighten';
const canStraighten = computed(() => device.value?.settings.filters?.options.includes(deskewFilter));
const idCard = computed(() => selected.value === 'ID card');
const locked = computed(() => Boolean(busy.value || front.value));
const supported = computed(() => Object.keys(formats).filter(k =>
  device.value?.settings.pipeline.options.includes(formats[k])));
const fileUrl = name => 'api/v1/files/' + encodeURIComponent(name);
function choose([name, , resolution, colour, type, deskew = false]) {
  straighten.value = canStraighten.value && (name === 'Receipt' || deskew);
  selected.value = name;
  dpi.value = resolution;
  mode.value = colour;
  format.value = type;
  advanced.value = name === 'Custom';
  saved.value = '';
  error.value = '';
  preview.value = corrected.value = '';
  geometry.value = null;
}
function persist(list) {
  localStorage.setItem('studio-presets', JSON.stringify(list));
  personal.value = list;
}
function savePreset() {
  const name = window.prompt('Preset name', personal.value.some(p => p[0] === selected.value) ? selected.value : '')?.trim();
  if (!name) return;
  if (presets.some(p => p[0] === name)) {
    error.value = 'Choose a name different from a built-in preset.';
    return;
  }
  if (personal.value.some(p => p[0] === name) && !window.confirm('Replace this preset?')) return;
  persist([...personal.value.filter(p => p[0] !== name), [name, null, dpi.value, mode.value, format.value, straighten.value]]);
  choose(personal.value[personal.value.length - 1]);
}
function toggleTheme() {
  dark.value = !dark.value;
  localStorage.setItem('studio-theme', dark.value ? 'dark' : 'light');
}
async function api(path, body) {
  const response = await fetch('api/v1/' + path, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  } : { cache: 'no-store' });
  if (!response.ok) throw Error('Request failed');
  return response.json();
}
async function refreshFiles() {
  try {
    recent.value = (await api('files')).slice(0, 4);
  } catch {
    error.value = 'Could not load recent files.';
  }
}
async function connect() {
  error.value = '';
  try {
    const context = await api('context');
    device.value = context.devices[0];
    if (!device.value) throw Error();
    choose(presets[0]);
  } catch {
    error.value = 'Scanner configuration unavailable. Check the printer and try again.';
  }
}
async function previewImage(path) {
  const { content } = await api(path);
  if (!content) throw Error('Empty preview');
  return 'data:image/jpeg;base64,' + content;
}
function fullSize({ imageSize }) {
  return imageSize;
}
function cropBox(imageSize, bounds) {
  if (!bounds) return { ...imageSize, left: 0, top: 0 };
  return { left: bounds.left * imageSize.width, top: bounds.top * imageSize.height,
    width: bounds.width * imageSize.width, height: bounds.height * imageSize.height };
}
function initialBox({ imageSize }) {
  return cropBox(imageSize, suggested.value);
}
function setBox(bounds) {
  const view = correctedView.value;
  view.setCoordinates(cropBox(view.getResult().image, bounds), { transitions: false });
}
function selectedCrop() {
  const { coordinates, image } = correctedView.value.getResult();
  return { angle: geometry.value.angle, left: coordinates.left / image.width,
    top: coordinates.top / image.height, width: coordinates.width / image.width,
    height: coordinates.height / image.height };
}
function region() {
  if (!preview.value || !cropView.value) return {};
  const { coordinates, image } = cropView.value.getResult();
  const features = device.value.features;
  const x = features['-x'].limits[1] / image.width;
  const y = features['-y'].limits[1] / image.height;
  return { left: coordinates.left * x, top: coordinates.top * y,
    width: coordinates.width * x, height: coordinates.height * y };
}
async function capture(proof) {
  if (busy.value) return;
  seconds.value = 0;
  const timer = setInterval(() => seconds.value++, 1000);
  busy.value = proof ? 'Previewing' : 'Scanning';
  error.value = saved.value = '';
  try {
    const params = { deviceId: device.value.id, resolution: dpi.value, mode: mode.value };
    if (proof) {
      preview.value = '';
      await api('preview', { params });
      corrected.value = '';
      geometry.value = null;
      correctedReady.value = false;
      preview.value = await previewImage('preview');
      // Cache both views together. The server preview is shared between clients.
      if (canStraighten.value) {
        try {
          const result = await api('preview?geometry=1');
          if (Number.isFinite(result.angle) && result.content) {
            geometry.value = { angle: result.angle, bounds: result.bounds };
            corrected.value = 'data:image/jpeg;base64,' + result.content;
          }
        } catch {
          error.value = 'Straightened preview unavailable. Showing the original.';
        }
      }
      return;
    }
    if (!front.value) {
      cardRegion.value = showCorrected.value ? { previewCrop: selectedCrop() } : { area: region() };
    }
    const job = { params: { ...params, ...cardRegion.value.area }, pipeline: formats[format.value],
      previewCrop: cardRegion.value.previewCrop,
      filters: straighten.value && !cardRegion.value.previewCrop ? [deskewFilter] : [],
      batch: idCard.value ? 'manual' : 'none', index: front.value ? 2 : 1 };
    let result = await api('scan', job);
    if (idCard.value && !front.value) {
      front.value = 'data:image/jpeg;base64,' + result.image;
      return;
    }
    if (idCard.value) result = await api('scan', { ...job, index: -1 });
    saved.value = result.file.name;
    front.value = preview.value = corrected.value = '';
    await refreshFiles();
  } catch {
    error.value = 'Could not complete the scan. Check the printer and Files before retrying.';
    front.value = '';
  } finally {
    clearInterval(timer);
    busy.value = '';
  }
}
function guard(event) {
  if (locked.value) event.preventDefault();
}
onBeforeRouteLeave(() => !locked.value);
onMounted(() => {
  connect();
  refreshFiles();
  window.addEventListener('beforeunload', guard);
});
onUnmounted(() => window.removeEventListener('beforeunload', guard));
</script>

<template>
  <div class="studio" :class="{ dark }">
    <div class="shell">
      <header>
        <span class="brand"><v-icon :icon="mdiScanner" /></span>
        <h1>{{ $t('global.application-name') }}</h1>
        <nav>
          <router-link to="/files"><v-icon :icon="mdiFolderOutline" /> Files</router-link>
          <router-link to="/scan">Classic</router-link>
          <button aria-label="Toggle theme" @click="toggleTheme"><v-icon :icon="dark ? mdiWhiteBalanceSunny : mdiWeatherNight" /></button>
        </nav>
      </header>
      <p v-if="error" role="alert">{{ error }} <button v-if="!device" @click="connect">Retry</button></p>
      <main v-if="device">
        <fieldset :disabled="locked">
          <h2>Scan preset</h2>
          <div class="presets">
            <button v-for="p in [...presets, ...personal]" :key="p[0]" :aria-pressed="selected === p[0]" @click="choose(p)">
              <v-icon :icon="p[1] || mdiTune" />{{ p[0] }}
              <v-icon v-if="selected === p[0]" class="check" :icon="mdiCheckCircle" />
            </button>
          </div>
          <button class="summary" :aria-expanded="advanced" :aria-label="`Scan settings, ${dpi} dpi, ${mode}, ${format}`" @click="advanced = !advanced">
            <span>{{ dpi }} dpi · {{ mode === 'Gray' ? 'Gray' : 'Colour' }} · {{ format === 'Searchable PDF' ? 'OCR PDF' : format }}</span>
            <v-icon :icon="mdiTune" />
          </button>
          <div v-if="advanced" class="settings">
            <label>Resolution<select v-model="dpi"><option v-for="n in device.features['--resolution'].options" :key="n" :value="n">{{ n }}</option></select></label>
            <label>Mode<select v-model="mode"><option v-for="m in device.features['--mode'].options" :key="m">{{ m }}</option></select></label>
            <label>Output<select v-model="format" :disabled="idCard"><option v-for="f in supported" :key="f">{{ f }}</option></select></label>
            <button v-if="!idCard" @click="savePreset"><v-icon :icon="mdiPlus" /> Save preset</button>
            <button v-if="personal.some(p => p[0] === selected)" @click="persist(personal.filter(p => p[0] !== selected)); choose(presets[0])">Remove preset</button>
          </div>
          <label v-if="canStraighten" class="straighten">
            <input v-model="straighten" type="checkbox">
            Auto-straighten
          </label>
          <small v-if="straighten">Drag the edges to adjust the crop. Keep the original in place until the scan finishes.</small>
          <small v-if="format === 'Searchable PDF'">Text recognition · English</small>
          <small v-if="selected === 'Receipt' && !straighten">Preview to crop the receipt before scanning.</small>
          <small v-if="idCard">Scan each side separately for a two-page PDF.</small>
        </fieldset>
        <section>
          <div class="heading"><h2>{{ front ? 'Front captured' : 'Preview' }}</h2><small>{{ device.name.replace(/^airscan:e\d+:/, '') }}</small></div>
          <div class="bed">
            <img v-if="front" :src="front" alt="Front of card">
            <template v-else-if="preview">
              <!-- Preserve each selection in its own coordinate system. -->
              <Cropper ref="cropView" class="crop" :class="{ concealed: showCorrected }" :src="preview" :default-size="fullSize" :canvas="false" :disabled="!!busy" />
              <Cropper v-if="corrected" ref="correctedView" class="crop corrected" :class="{ concealed: !showCorrected }"
                :src="corrected" :default-size="initialBox" :default-position="initialBox" :canvas="false"
                :disabled="!!busy" @ready="correctedReady = true" />
            </template>
            <div v-else class="empty">
              <svg viewBox="0 0 160 166" width="144" aria-hidden="true">
                <path d="M22 44V20h24m68 0h24v24M22 122v24h24m68 0h24v-24" fill="none" stroke="currentColor" stroke-width="3" />
                <path d="M42 35h53l23 23v73H42z" fill="var(--panel)" stroke="currentColor" stroke-width="2" />
                <path d="M95 35v23h23M56 59h23M56 76h48M56 92h48M56 108h32" fill="none" stroke="currentColor" stroke-width="3" opacity=".55" />
                <path d="M12 85h136" stroke="var(--accent)" stroke-width="4" />
              </svg>
              <strong>{{ saved ? 'Scan saved' : 'Place your original on the glass' }}</strong>
              <span>{{ saved ? 'Download your file below.' : 'Scan directly or preview to select an area.' }}</span>
            </div>
          </div>
          <div class="notice" role="status">
            <template v-if="busy"><progress /> {{ busy }} · {{ seconds }}s</template>
            <template v-else-if="saved">
              <a :href="fileUrl(saved)" download>Download {{ saved }}</a>
              <ScanMail :file="saved" />
            </template>
            <span v-else-if="front">Turn the card over, then scan the back.</span>
            <template v-else-if="preview">
              <button v-if="showCorrected && suggested" :disabled="!correctedReady" @click="setBox(suggested)">
                <v-icon :icon="mdiCrop" /> Receipt edges
              </button>
              <button v-if="showCorrected" :disabled="!correctedReady" @click="setBox(null)">Full page</button>
              <button @click="preview = ''">Clear preview</button>
            </template>
          </div>
          <div class="actions">
            <button v-if="front" :disabled="!!busy" @click="front = ''">Cancel</button>
            <button v-else :disabled="!!busy" @click="capture(true)">Preview</button>
            <button class="primary" :disabled="!!busy || !supported.includes(format) || (showCorrected && !front && !correctedReady)" @click="capture(false)">
              <v-icon :icon="mdiScanner" /> {{ idCard ? (front ? 'Scan back' : 'Scan front') : 'Scan' }}
            </button>
          </div>
        </section>
      </main>
      <footer>
        <div class="heading"><h2>Recent scans</h2><router-link to="/settings">Settings</router-link><router-link to="/files">View all →</router-link></div>
        <div class="files">
          <a v-for="file in recent" :key="file.name" :href="fileUrl(file.name)" download>
            <img :src="fileUrl(file.name) + '/thumbnail'" alt=""><span>{{ file.name }}</span>
          </a>
        </div>
        <small v-if="!recent.length">Saved scans will appear here.</small>
      </footer>
    </div>
  </div>
</template>

<style scoped src="./studio.css"></style>
