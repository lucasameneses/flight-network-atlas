import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages repo deployment requires /<repository>/; local dev uses /.
const repository = process.env.GITHUB_REPOSITORY?.split('/')[1];
const base = process.env.GITHUB_ACTIONS && repository ? `/${repository}/` : '/';

export default defineConfig({ plugins: [react()], base });
