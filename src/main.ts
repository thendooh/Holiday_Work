import '@fontsource-variable/archivo/wdth.css';
import './ui/style.css';
import { startApp } from './ui/app';

startApp();
if (import.meta.env.PROD) {
  // Lets the app open without a connection. Where that is not allowed, it simply needs one.
  navigator.serviceWorker?.register('./sw.js').catch(() => undefined);
}
