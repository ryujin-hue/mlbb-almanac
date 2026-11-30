import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

// Font self-host (subset Latin sahaja supaya bundle kekal kecil).
// Plus Jakarta Sans untuk UI/heading, JetBrains Mono untuk angka.
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-800.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-700.css';

import App from './App';
import './styles.css';

const container = document.getElementById('root');
if (!container) throw new Error('#root tidak ditemukan');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Daftarkan service worker untuk dukungan offline + installable PWA.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      /* PWA opsional - situs tetap jalan tanpanya */
    });
  });
}
