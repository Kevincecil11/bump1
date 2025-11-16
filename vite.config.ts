
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// FIX: Added import for `process` to provide the correct types for `process.cwd()`.
// This resolves the TypeScript error "Property 'cwd' does not exist on type 'Process'".
import process from 'process';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      plugins: [react()],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          // FIX: `__dirname` is not available in ESM modules. `process.cwd()` is the recommended alternative.
          '@': path.resolve(process.cwd(), '.'),
        }
      }
    };
});
