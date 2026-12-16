import { resolve } from 'path';
import { UserConfig, defineConfig, mergeConfig } from 'vite';

import { libraryBundleConfig } from '@internals/vite';

const syntaxChunkNames = {
  '/internal/syntax/javascript-parser.ts': 'syntax-javascript.js',
  '/internal/syntax/html-parser.ts': 'syntax-html.js',
  '/node_modules/@lezer/javascript/dist/index.js': 'syntax-javascript.js',
  '/node_modules/@lezer/html/dist/index.js': 'syntax-html.js',
  '/internal/syntax/markdown-parser.ts': 'syntax-markdown.js',
  '/node_modules/@lezer/lr/dist/index.js': 'syntax-runtime.js',
  '/node_modules/@lezer/css/dist/index.js': 'syntax-css.js',
  '/node_modules/@lezer/go/dist/index.js': 'syntax-go.js',
  '/node_modules/@lezer/json/dist/index.js': 'syntax-json.js',
  '/node_modules/@lezer/python/dist/index.js': 'syntax-python.js',
  '/node_modules/@lezer/xml/dist/index.js': 'syntax-xml.js',
  '/node_modules/@lezer/yaml/dist/index.js': 'syntax-yaml.js'
};

function nameLanguageChunk(chunk: { facadeModuleId: string | null; moduleIds: string[] }) {
  const names = Object.entries(syntaxChunkNames);
  const facadeName = names.find(([suffix]) => chunk.facadeModuleId?.endsWith(suffix))?.[1];
  if (facadeName) return facadeName;
  return names.find(([suffix]) => chunk.moduleIds.some(id => id.endsWith(suffix)))?.[1] ?? '[name].js';
}

export default defineConfig(() => {
  const config: UserConfig = {
    build: {
      emptyOutDir: true,
      rolldownOptions: {
        output: { codeSplitting: true, chunkFileNames: nameLanguageChunk }
      }
    },
    resolve: {
      alias: { '@nvidia-elements/code': resolve(import.meta.dirname, './src') }
    }
  };

  return mergeConfig(libraryBundleConfig, config);
});
