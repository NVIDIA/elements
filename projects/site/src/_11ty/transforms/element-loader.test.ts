import { describe, expect, it } from 'vitest';

import { elementLoaderTransform, getStaticImports } from './element-loader.js';

describe('element loader static imports', () => {
  it('should register unique static icons and requested solid variants', () => {
    expect(
      getStaticImports(
        '<nve-icon name="person"></nve-icon><nve-icon-button icon-name="person" appearance="solid"></nve-icon-button>'
      )
    ).toEqual([
      "import '@nvidia-elements/core/icon/icons/person.js';",
      "import '@nvidia-elements/core/icon/icons/person-solid.js';"
    ]);
  });

  it('should ignore URLs, unknown names, and escaped example content', () => {
    expect(
      getStaticImports(
        '<nve-icon name="custom.svg"></nve-icon><nve-icon name="unknown-icon"></nve-icon><textarea><nve-icon name="person"></nve-icon></textarea>'
      )
    ).toEqual([]);
  });

  it('should retain outline fallback when no solid asset exists', () => {
    expect(getStaticImports('<nve-icon name="drag" appearance="solid"></nve-icon>')).toEqual([
      "import '@nvidia-elements/core/icon/icons/drag.js';"
    ]);
  });

  it('should import the canvas once on pages that render examples', () => {
    expect(getStaticImports('<nvd-canvas></nvd-canvas><nvd-canvas></nvd-canvas>')).toEqual([
      "import '/_internal/canvas/canvas.js';"
    ]);
    expect(getStaticImports('<pre>&lt;nvd-canvas&gt;&lt;/nvd-canvas&gt;</pre>')).toEqual([]);
  });

  it('should import glyphs before component registrations', async () => {
    const html = await elementLoaderTransform(
      '<html><head></head><body><nve-icon name="person"></nve-icon></body></html>'
    );
    expect(html.indexOf("import '@nvidia-elements/core/icon/icons/person.js';")).toBeLessThan(
      html.indexOf("import '@nvidia-elements/core/icon/define.js';")
    );
  });
});
