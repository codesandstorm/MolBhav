import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource-variable/fraunces/wght.css';
import '@fontsource-variable/fraunces/wght-italic.css';
import '@molbhav/tokens/tokens.css';
import './styles.css';
import './components/why.css';
import { App } from './App.tsx';
import { warmAnalyser } from './analyser.ts';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// load the on-device analyser while the network is there, so a demo can go offline after this
const warm = () => warmAnalyser();
if (document.readyState === 'complete') warm();
else addEventListener('load', warm, { once: true });
