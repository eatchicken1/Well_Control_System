import { createApp } from 'vue';
import 'element-plus/dist/index.css';
import 'element-plus/theme-chalk/dark/css-vars.css';
import '../src/tokens.css';
import './preview.css';
import Review from './Review.vue';

createApp(Review).mount('#app');
