import { execFileSync } from 'node:child_process';
import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig(({ mode }) => {
  let revision = process.env.VITE_BUILD_REVISION || loadEnv(mode, process.cwd()).VITE_BUILD_REVISION;
  if (!revision) {
    try { revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
    catch { /* Git may not be available in a source archive. */ }
  }
  return {
    base: './',
    plugins: [vue()],
    define: { 'import.meta.env.VITE_BUILD_REVISION': JSON.stringify(revision || '') },
    build: { outDir: 'dist', emptyOutDir: true },
  };
});
