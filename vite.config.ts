import { defineConfig } from 'vite';

// Относительные пути: игра работает и с локального сервера, и из подпапки на GitHub Pages
export default defineConfig({ base: './' });
