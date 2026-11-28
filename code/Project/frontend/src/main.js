import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import './style.css';
import { installTooltips } from './services/tooltips.js';
createApp(App).use(createPinia()).mount('#app');
installTooltips();
