import { createApp } from 'vue';
import '@fontsource-variable/noto-sans-sc';
import 'element-plus/dist/index.css';
import 'element-plus/theme-chalk/dark/css-vars.css';
import Portal from './app/workstation/Portal.vue';
import { startRuntimeBridge } from './app/workstation/runtimeBridge';
import './app/workstation/tokens.css';
import './app/workstation/workstation.css';
import './app/workstation/engineering.css';
import './app/workstation/monitor.css';
import './app/workstation/integration.css';

const stopRuntime = startRuntimeBridge();
const app = createApp(Portal);
app.mount('#root');
if (import.meta.hot) import.meta.hot.dispose(() => { app.unmount(); stopRuntime(); });
