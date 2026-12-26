import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    name: 'FrameNote',
    description:
      'Visual-first Chrome Side Panel study sheet generator for Hinglish & English coding/math lectures',
    permissions: [
      'activeTab',
      'tabs',
      'scripting',
      'storage',
      'offscreen',
      'sidePanel',
    ],
    host_permissions: [
      '<all_urls>',
    ],
    action: {
      default_title: 'Open FrameNote',
    },
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
  },
});
