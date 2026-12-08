import { defineConfig } from 'astro/config';

// Static showcase: no islands, no framework runtime (the 3D ladder was retired).
export default defineConfig({ output: 'static' });
