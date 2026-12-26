<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { preferences } from '../classes/preferences';
import 'vue-advanced-cropper/dist/style.css';
import { onBeforeRouteLeave, useRouter } from 'vue-router';
import ScanMail from './ScanMail.vue';
import { Cropper } from 'vue-advanced-cropper';
import { mdiScanner, mdiFileDocumentOutline, mdiPaletteOutline, mdiReceipt, mdiImageOutline,
  mdiCardAccountDetailsOutline, mdiLightningBoltOutline, mdiTune, mdiCheckCircle, mdiCrop, mdiPlus } from '@mdi/js';

const emit = defineEmits(['mask', 'notify']);
const device = ref(null);
const devices = ref([]);
const papers = ref([]);
const paperOptions = computed(() => papers.value.filter(p =>
  p.dimensions.x <= features.value['-x']?.limits[1] && p.dimensions.y <= features.value['-y']?.limits[1]));
const paper = ref(null);
const adjustments = ref({});
const filters = ref([]);
const multi = ref(false);
const pageNumber = ref(0);
const regionFields = ['left', 'top', 'width', 'height'];
const area = ref({});
const features = computed(() => device.value?.features || {});
const controls = [
  ['--source', 'source', 'Source'], ['--adf-mode', 'adfMode', 'Feeder'],
  ['--disable-dynamic-lineart', 'dynamicLineart', 'Line art']
];
function resetArea() {
  paper.value = null;
  area.value = { left: 0, top: 0, width: features.value['-x']?.limits[1], height: features.value['-y']?.limits[1] };
}
function applyPaper() {
  if (!paper.value) return resetArea();
  area.value = { left: 0, top: 0, width: paper.value.x, height: paper.value.y };
}
function changeDevice(next) {
  device.value = next;
  preferences.deviceId = next.id;
  choose(presets[0]);
}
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
const delivery = ref('');
const saved = ref('');
const router = useRouter();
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
const supported = computed(() => (device.value?.settings.pipeline.options || []).map(p =>
  Object.keys(formats).find(key => formats[key] === p) || p));
const extraFilters = computed(() => (device.value?.settings.filters?.options || []).filter(f => f !== deskewFilter));
const canBatch = computed(() => !idCard.value && device.value?.settings.batchMode?.options.includes('manual'));
const resolutions = computed(() => features.value['--resolution']?.options || [features.value['--resolution']?.default || 300]);
const modes = computed(() => features.value['--mode']?.options || ['Color']);
function outputLabel(value) {
  return value.replaceAll('@:pipeline.', '').replaceAll('-', ' ');
}
const fileUrl = name => 'api/v1/files/' + encodeURIComponent(name);
function choose([name, , resolution, colour, type, deskew = false]) {
  straighten.value = canStraighten.value && (name === 'Receipt' || deskew);
  selected.value = name;
  dpi.value = resolutions.value.includes(resolution) ? resolution : resolutions.value[0];
  mode.value = modes.value.includes(colour) ? colour : modes.value[0];
  format.value = supported.value.includes(type) ? type : supported.value[0];
  multi.value = false;
  pageNumber.value = 0;
  filters.value = [];
  adjustments.value = {};
  for (const [key, field] of controls) {
    if (features.value[key]?.options) adjustments.value[field] = features.value[key].default;
  }
  resetArea();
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
    devices.value = context.devices;
    if (!devices.value.length) throw Error();
    papers.value = (context.paperSizes || []).filter(p => p.dimensions);
    changeDevice(devices.value.find(d => d.id === preferences.deviceId) || devices.value[0]);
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
  if (!features.value['-x'] || !features.value['-y']) return {};
  if (!preview.value || !cropView.value) {
    const { left, top, width, height } = area.value;
    if (![left, top, width, height].every(Number.isFinite) || left < 0 || top < 0 ||
        width <= 0 || height <= 0 || left + width > features.value['-x'].limits[1] ||
        top + height > features.value['-y'].limits[1]) throw Error('Invalid area');
    return area.value;
  }
  const { coordinates, image } = cropView.value.getResult();
  const x = features.value['-x'].limits[1] / image.width;
  const y = features.value['-y'].limits[1] / image.height;
  return { left: coordinates.left * x, top: coordinates.top * y,
    width: coordinates.width * x, height: coordinates.height * y };
}
function cancelBatch() {
  if (!window.confirm('Discard this unfinished scan?')) return;
  front.value = '';
  pageNumber.value = 0;
  preview.value = corrected.value = '';
}
async function capture(proof, step = 'next') {
  if (busy.value) return;
  seconds.value = 0;
  const timer = setInterval(() => seconds.value++, 1000);
  busy.value = proof ? 'Previewing' : 'Scanning';
  error.value = saved.value = '';
  try {
    const params = { deviceId: device.value.id, resolution: dpi.value, mode: mode.value, ...adjustments.value };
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
    const job = { params: { ...params, ...cardRegion.value.area }, pipeline: formats[format.value] || format.value,
      previewCrop: cardRegion.value.previewCrop,
      filters: straighten.value ? (cardRegion.value.previewCrop ? [] : [deskewFilter]) : filters.value,
      batch: idCard.value || multi.value ? 'manual' : 'none',
      index: step === 'finish' ? -1 : pageNumber.value + (step === 'rescan' ? 0 : 1) };
    let result = await api('scan', job);
    if (result.image && (multi.value || job.index === 1)) {
      pageNumber.value = job.index;
      front.value = 'data:image/jpeg;base64,' + result.image;
      return;
    }
    if (idCard.value) result = await api('scan', { ...job, index: -1 });
    pageNumber.value = 0;
    saved.value = result.file.name;
    const mail = result.file.autoMail;
    delivery.value = '';
    if (mail && mail.status !== 'off') {
      const accepted = mail.status === 'accepted';
      delivery.value = accepted ? 'Gmail accepted the scan for ' + mail.accepted + (mail.accepted === 1 ? ' recipient.' : ' recipients.') :
        mail.status === 'unsupported' ? 'Saved only. Check the file type and 16 MiB email limit.' :
          'Scan saved. Email unconfirmed. Check Gmail Sent before retrying.';
      if (preferences.showFilesAfterScan) emit('notify', { type: accepted ? 's' : 'e', message: delivery.value });
    }
    front.value = preview.value = corrected.value = '';
    await refreshFiles();
  } catch (reason) {
    error.value = reason.message === 'Invalid area' ? 'Check the scan area in millimetres.' :
      'Could not complete the scan. Check the printer and Files before retrying.';
  } finally {
    clearInterval(timer);
    busy.value = '';
    if (saved.value && preferences.showFilesAfterScan) router.push('/files');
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
  <div class="scan-screen">
      <p v-if="error" role="alert">{{ error }} <button v-if="!device" @click="connect">Retry</button></p>
      <main v-if="device">
        <fieldset :disabled="locked">
          <label v-if="devices.length > 1">Scanner
            <select :value="device.id" @change="changeDevice(devices.find(d => d.id === $event.target.value))">
              <option v-for="d in devices" :key="d.id" :value="d.id">{{ d.name }}</option>
            </select>
          </label>
          <h2>Scan preset</h2>
          <div class="presets">
            <button v-for="p in [...presets, ...personal]" :key="p[0]" :aria-pressed="selected === p[0]" @click="choose(p)">
              <v-icon :icon="p[1] || mdiTune" />{{ p[0] }}
              <v-icon v-if="selected === p[0]" class="check" :icon="mdiCheckCircle" />
            </button>
          </div>
          <button class="summary" :aria-expanded="advanced" :aria-label="`Scan settings, ${dpi} dpi, ${mode}, ${format}`" @click="advanced = !advanced">
            <span>{{ dpi }} dpi · {{ mode === 'Color' ? 'Colour' : mode }} · {{ format === 'Searchable PDF' ? 'OCR PDF' : outputLabel(format) }}</span>
            <v-icon :icon="mdiTune" />
          </button>
          <div v-if="advanced" class="settings">
            <label>Resolution<select v-model="dpi"><option v-for="n in resolutions" :key="n" :value="n">{{ n }}</option></select></label>
            <label>Mode<select v-model="mode"><option v-for="m in modes" :key="m">{{ m }}</option></select></label>
            <label>Output<select v-model="format" :disabled="idCard"><option v-for="f in supported" :key="f">{{ outputLabel(f) }}</option></select></label>
            <details>
              <summary>Device and scan area</summary>
              <template v-for="[key, field, title] in controls" :key="key">
                <label v-if="features[key]?.options">{{ title }}
                  <select v-model="adjustments[field]">
                    <option v-for="option in features[key].options" :key="option" :value="option">{{ option }}</option>
                  </select>
                </label>
              </template>
              <template v-for="field in ['brightness', 'contrast']" :key="field">
                <label v-if="features['--' + field]?.limits">{{ field }}
                  <input v-model.number="adjustments[field]" type="range" :min="features['--' + field].limits[0]" :max="features['--' + field].limits[1]">
                </label>
              </template>
              <template v-if="!preview && features['-x'] && features['-y']">
                <label>Paper size<select v-model="paper" @change="applyPaper">
                  <option :value="null">Full bed</option>
                  <option v-for="p in paperOptions" :key="p.name" :value="p.dimensions">{{ p.name.replace('@:paper-size.', '') }}</option>
                </select></label>
                <label v-for="key in regionFields" :key="key">{{ key }} (mm)
                  <input v-model.number="area[key]" min="0" step="0.1" type="number">
                </label>
              </template>
              <small v-else-if="preview">Use the handles on the preview to set the area.</small>
              <template v-if="!straighten">
                <label v-for="filter in extraFilters" :key="filter" class="straighten">
                  <input v-model="filters" type="checkbox" :value="filter">{{ $t(filter) }}
                </label>
              </template>
              <small v-else-if="extraFilters.length">Turn off Auto-straighten to select other filters.</small>
            </details>
            <button v-if="!idCard" @click="savePreset"><v-icon :icon="mdiPlus" /> Save preset</button>
            <button v-if="personal.some(p => p[0] === selected)" @click="persist(personal.filter(p => p[0] !== selected)); choose(presets[0])">Remove preset</button>
          </div>
          <label v-if="canBatch" class="straighten">
            <input v-model="multi" type="checkbox"> Multiple pages
          </label>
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
          <div class="heading"><h2>{{ front ? 'Page ' + pageNumber : 'Preview' }}</h2><small>{{ device.name.replace(/^airscan:e\d+:/, '') }}</small></div>
          <div class="bed">
            <img v-if="front" :src="front" alt="Captured page">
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
              <span>{{ saved ? (delivery || 'Download your file below.') : 'Scan directly or preview to select an area.' }}</span>
            </div>
          </div>
          <div class="notice" role="status">
            <template v-if="busy"><progress /> {{ busy }} · {{ seconds }}s</template>
            <template v-else-if="saved">
              <a :href="fileUrl(saved)" download>Download {{ saved }}</a>
              <ScanMail :file="saved" />
            </template>
            <template v-else-if="front">
              <span>{{ idCard ? 'Turn the card over.' : 'Place the next page or finish.' }}</span>
              <button @click="capture(false, 'rescan')">Rescan page</button>
              <button @click="cancelBatch">Cancel</button>
            </template>
            <template v-else-if="preview">
              <button v-if="showCorrected && suggested" :disabled="!correctedReady" @click="setBox(suggested)">
                <v-icon :icon="mdiCrop" /> Receipt edges
              </button>
              <button v-if="showCorrected" :disabled="!correctedReady" @click="setBox(null)">Full page</button>
              <button @click="preview = ''">Clear preview</button>
            </template>
          </div>
          <div class="actions">
            <button v-if="front && multi" :disabled="!!busy" @click="capture(false, 'finish')">Finish</button>
            <button v-else-if="!front" :disabled="!!busy" @click="capture(true)">Preview</button>
            <button class="primary" :disabled="!!busy || !supported.includes(format) || (showCorrected && !front && !correctedReady)" @click="capture(false)">
              <v-icon :icon="mdiScanner" /> {{ idCard ? (front ? 'Scan back' : 'Scan front') : front ? 'Next page' : 'Scan' }}
            </button>
          </div>
        </section>
      </main>
      <footer>
        <div class="heading"><h2>Recent scans</h2><router-link to="/files">View all →</router-link></div>
        <div class="files">
          <a v-for="file in recent" :key="file.name" :href="fileUrl(file.name)" download>
            <img :src="fileUrl(file.name) + '/thumbnail'" alt=""><span>{{ file.name }}</span>
          </a>
        </div>
        <small v-if="!recent.length">Saved scans will appear here.</small>
      </footer>
  </div>
</template>

<style scoped src="./studio.css"></style>
