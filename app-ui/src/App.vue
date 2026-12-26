<template>
  <v-app>
    <transition name="fade">
      <div v-if="maskRef" id="mask">
        <div style="position: absolute; top: 49%; left: 49%">
          <v-progress-circular indeterminate color="primary" />
        </div>
      </div>
    </transition>

    <div class="studio" :class="{ dark }">
      <div class="shell">
        <Navigation :dark="dark" />
        <router-view v-slot="{ Component }" @mask="mask" @notify="notify">
          <component :is="Component" />
        </router-view>
      </div>
    </div>
  </v-app>
</template>

<script>

import Constants from './classes/constants';
import ManifestBuilder from './classes/manifest-builder';
import Storage from './classes/storage';
import { computed, ref, watchEffect, onUnmounted } from 'vue';
import { appTitle, preferences } from './classes/preferences';
import './styles/workspace.css';
import Navigation from './components/Navigation.vue';
import { useTheme } from 'vuetify';

const storage = Storage.instance();

export default {
  name: 'App',
  components: {
    Navigation,
  },
  inject: ['toastr'],

  setup() {
    const vuetifyTheme = useTheme();
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const systemDark = ref(media.matches);
    const update = () => { systemDark.value = media.matches; };
    media.addEventListener('change', update);
    onUnmounted(() => media.removeEventListener('change', update));
    const dark = computed(() => preferences.theme === 'system' ? systemDark.value : preferences.theme === 'dark');
    watchEffect(() => vuetifyTheme.change(dark.value ? 'dark' : 'light'));
    const element = document.createElement('link');
    element.setAttribute('rel', 'manifest');
    watchEffect(() => {
      document.title = appTitle.value;
      const manifest = ManifestBuilder.create().withDark(dark.value).withStorage(storage).build(appTitle.value);
      element.href = `data:application/manifest+json,${encodeURIComponent(JSON.stringify(manifest))}`;
    });
    document.head.appendChild(element);
    onUnmounted(() => element.remove());
    return { dark };
  },

  data() {
    return {
      maskRef: 0
    };
  },

  beforeMount() {
    const locale = new URLSearchParams(window.location.search).get('locale')
      || storage.settings.locale
      || navigator.languages[0]
      || 'en';
    preferences.locale = locale;
  },

  mounted() {
    this.$vuetify.rtl = Constants.RtlLocales.includes(storage.settings.locale);    
    this.$i18n.locale = storage.settings.locale;

  },

  methods: {
    mask(add) {
      this.maskRef += add;
    },

    notify(notification) {
      const types = {
        's': 'success',
        'i': 'info',
        'e': 'error'
      };

      const timeout = notification.type === 'e' ? 10000 : 2000;
      const message = {
        type: types[notification.type],
        position: 'toast-bottom-right',
        msg: notification.message,
        timeout: timeout,
        progressbar: false
      };
      this.$toastr.Add(message);
    }
  }
};
</script>

<style>

input[type=number]::-webkit-inner-spin-button, 
input[type=number]::-webkit-outer-spin-button { 
  -webkit-appearance: none; 
  margin: 0; 
}

input[type=number] {
  appearance: textfield;
}

.fade-enter-active, .fade-leave-active {
  transition: opacity .5s;
}
.fade-enter, .fade-leave-to {
  opacity: 0;
}

#mask {
  position: fixed;
  width: 100%;
  height: 100%;
  background: rgba(0,0,0,.4);
  top: 0;
  left: 0;
  z-index: 10000;
}
</style>
