import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve as resolvePath } from 'node:path';
import process from 'node:process';
import { defineConfig } from 'vite';
import minifyHTML from 'rollup-plugin-html-literals';
import { globSync } from 'glob';

const getAbsolutePath = (file: string) => resolvePath(process.cwd(), file);
const require = createRequire(import.meta.url);
const compilerPath = resolvePath(dirname(require.resolve('typescript/package.json')), 'bin/tsc');
const declarationConfig = getAbsolutePath('tsconfig.lib.json');
const packageFile = JSON.parse(fs.readFileSync(getAbsolutePath('./package.json'), 'utf-8'));
const index = process.argv.findIndex(i => i === '--outDir') + 1;
const dist = (p = '') => `${index ? process.argv[index] : './dist'}/${p}`;
const prod = process.env.NODE_ENV === 'production';

export default defineConfig(({ mode }) => {
  return {
    resolve: {
      alias: {
        'lit-library-starter': getAbsolutePath('./src')
      }
    },
    plugins: [
      {
        name: 'typescript-declarations',
        apply: 'build',
        buildStart() {
          if (this.meta.watchMode) {
            this.addWatchFile(declarationConfig);
            this.addWatchFile(getAbsolutePath('tsconfig.json'));
            globSync('src/**/*.ts', {
              ignore: ['**/*.test.ts', '**/*.test.*.ts', '**/*.examples.ts']
            }).forEach(file => this.addWatchFile(getAbsolutePath(file)));
          }
        },
        writeBundle({ dir }) {
          execFileSync(process.execPath, [compilerPath, '--project', declarationConfig, '--outDir', dir ?? dist()], {
            stdio: 'inherit'
          });
        }
      }
    ],
    build: {
      reportCompressedSize: false,
      cssCodeSplit: true,
      minify: true,
      watch: mode === 'watch' ? {} : undefined,
      outDir: dist(),
      emptyOutDir: true,
      sourcemap: prod,
      target: 'esnext',
      lib: {
        entry: Object.fromEntries(
          [
            './src/index.ts',
            ...globSync('./src/**/index.ts', { ignore: ['./src/index.ts'] }),
            ...globSync('./src/**/define.ts')
          ].map(file => [file.replace(/^\.?\/?src\//, '').replace(/\.ts$/, ''), getAbsolutePath(file)])
        )
      },
      rolldownOptions: {
        preserveEntrySignatures: 'strict',
        external: [
          ...Object.keys(packageFile.dependencies || {}),
          ...Object.keys(packageFile.peerDependencies || {}),
          ...Object.keys(packageFile.optionalDependencies || {})
        ].map(packageName => new RegExp(`^${packageName}(/.*)?`)),
        output: [
          {
            format: 'esm',
            preserveModules: true,
            assetFileNames: '[name].[ext]',
            entryFileNames: '[name].js'
          }
        ],
        plugins: [prod ? minifyHTML() : false]
      }
    }
  };
});
