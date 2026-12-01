interface PreviewBundle {
  package: string;
  version: string;
  files: string[];
  prefix?: string;
}

// Bundles without a prefix always load.
export const previewBundles: PreviewBundle[] = [
  { package: '@nvidia-elements/core', version: '2.28.1', files: ['index.js'] },
  { package: '@nvidia-elements/foundations', version: '1.3.0', files: ['index.js'] },
  { package: '@nvidia-elements/code', version: '2.4.0', files: ['index.js'], prefix: 'nve-code' },
  { package: '@nvidia-elements/monaco', version: '2.1.2', files: ['index.js', 'index.css'], prefix: 'nve-monaco' },
  { package: '@nvidia-elements/viewport', version: '1.2.0', files: ['index.js'], prefix: 'nve-viewport' },
  { package: '@nvidia-elements/themes', version: '2.0.3', files: ['index.css'] },
  { package: '@nvidia-elements/styles', version: '2.2.0', files: ['index.css'] }
];

export const previewBundleVersions = Object.fromEntries(previewBundles.map(bundle => [bundle.package, bundle.version]));
