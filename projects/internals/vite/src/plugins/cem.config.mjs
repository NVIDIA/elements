import path from 'path';
import fs from 'fs';
import { createRequire } from 'module';
import { Project, SyntaxKind, ts } from 'ts-morph';
import { customElementJsxPlugin } from 'custom-element-jsx-integration';
import { customElementVuejsPlugin } from 'custom-element-vuejs-integration';

const require = createRequire(import.meta.url);
const resolve = rel => path.resolve(process.cwd(), rel);
const pkg = JSON.parse(fs.readFileSync(resolve('./package.json'), 'utf-8'));
const runtimeEnvironment = {};
const baseInterface = getBaseInterface();

function isOmittedTypeBranch(type) {
  const value = type.trim();
  return value === '' || value === 'undefined';
}

function isTemplateLiteralPattern(type) {
  return type.startsWith('`') && type.endsWith('`') && type.includes('${');
}

export function getDocumentedTypeValues(type) {
  if (typeof type !== 'string') {
    return [];
  }

  return type
    .split('|')
    .map(value => value.trim())
    .filter(
      value => !isOmittedTypeBranch(value) && !isTemplateLiteralPattern(value) && value !== "''" && value !== '""'
    )
    .map(value => value.replace(/^(['"])(.*)\1$/, '$2'));
}

function normalizeTypeValues(type) {
  if (typeof type !== 'string') {
    return new Set();
  }

  return new Set(
    type
      .split('|')
      .map(value => value.trim())
      .filter(value => !isOmittedTypeBranch(value))
      .map(value => value.replace(/^(['"])(.*)\1$/, '$2'))
  );
}

export function rewriteTypesText(entry, stringLiteralsByTypeAlias = new Map()) {
  let text = entry.type?.text;
  if (!text) {
    return;
  }

  if (text.startsWith('Extract')) {
    text = text
      .replace('Extract<', '')
      .replace(/>(?=\s*(?:\||$))/, '')
      .split(',')[1]
      .trim();
    entry.type.text = text;
  }

  const types = text.split('|').map(value => value.trim());
  const rewrittenTypes = new Set();
  let performRewrite = false;
  const sourceAliases = [];

  for (const type of types) {
    const stringLiterals = stringLiteralsByTypeAlias.get(type);
    if (stringLiterals !== undefined) {
      performRewrite = true;
      sourceAliases.push(type);
      for (const stringLiteral of stringLiterals) {
        // NOTE: This has() check is necessary to retain TypeScript's first-declaration-wins ordering.
        if (!rewrittenTypes.has(stringLiteral)) {
          rewrittenTypes.add(stringLiteral);
        }
      }
    } else {
      rewrittenTypes.add(type);
    }
  }

  if (performRewrite) {
    entry.type.text = Array.from(rewrittenTypes).join(' | ');
  }

  entry.type._sourceAliases = sourceAliases;
}

export function typesMatch(entry, baseProperty) {
  const entryTypes = normalizeTypeValues(entry.type?.text);
  const baseTypes = normalizeTypeValues(baseProperty.type);

  return (
    entryTypes.size > 0 && entryTypes.size === baseTypes.size && [...entryTypes].every(type => baseTypes.has(type))
  );
}

/** APIs whose local or inherited descriptions intentionally specialize the broad NveElement contract. */
const standardDescriptionExclusions = {
  value: declaration =>
    declaration.tagName === 'nve-copy-button' ||
    declaration.tagName === 'nve-preferences-input' ||
    declaration.tagName === 'nve-dashboard' ||
    declaration.tagName === 'nve-workspace',
  readOnly: (_declaration, entry) => entry.inheritedFrom?.name === 'ButtonFormControlMixin'
};

export function shouldUseStandardDescription(declaration, entry) {
  const propertyName = entry.fieldName ?? entry.name;
  return !standardDescriptionExclusions[propertyName]?.(declaration, entry);
}

/** todo: this should be more generalized and not coupled specifically to the elements core package */
function getBaseInterface() {
  const baseInterfacePath = resolve('src/internal/types/index.ts');

  if (fs.existsSync(baseInterfacePath)) {
    const project = new Project();
    const file = project.addSourceFileAtPath(baseInterfacePath);
    const base = file.getChildrenOfKind(SyntaxKind.InterfaceDeclaration).find(i => i.getName() === 'NveElement');
    return base ? base.getStructure().properties.reduce((p, n) => ({ ...p, [n.name]: n }), {}) : {};
  } else {
    return {};
  }
}

function metadataPlugin() {
  return {
    // https://github.com/webcomponents/custom-elements-manifest/issues/42
    name: 'metadata',
    analyzePhase({ ts, node, moduleDoc }) {
      const metadata = [
        'responsive',
        'themes',
        'vqa',
        'aria',
        'stable',
        'performance',
        'package',
        'since',
        'axe',
        'entrypoint',
        'example',
        'documentation'
      ];

      switch (node.kind) {
        case ts.SyntaxKind.ClassDeclaration:
          const classDeclaration = moduleDoc.declarations.find(
            declaration => declaration.name === node.name?.getText()
          );

          node.jsDoc?.forEach(jsDoc => {
            jsDoc.tags?.forEach(tag => {
              const tagName = tag.tagName?.getText();

              if (tagName === 'description') {
                classDeclaration.description = tag.comment?.trim() ?? '';
              }

              if (metadata.find(m => m === tagName)) {
                let value = tag.comment;
                if (value === 'true') {
                  value = true;
                }

                if (value === 'false') {
                  value = false;
                }

                classDeclaration.metadata = { ...classDeclaration.metadata, [tagName]: value };
              }
            });
          });

          if (classDeclaration.metadata && classDeclaration.tagName) {
            const sourceMetadata = classDeclaration.metadata;
            classDeclaration.metadata = {
              unitTests: true,
              apiReview: true,
              performance: true,
              stable: true,
              vqa: true,
              responsive: true,
              themes: true,
              aria: false,
              entrypoint: '',
              example: '',
              package: isEntrypointExported(sourceMetadata.entrypoint, pkg),
              ...sourceMetadata
            };

            classDeclaration.metadata.entrypoint = classDeclaration.metadata.entrypoint.replaceAll('\\', '');
            classDeclaration.metadata.status = getElementStability(classDeclaration.metadata);
            classDeclaration.metadata.behavior = getBehaviorCategory(classDeclaration);
            classDeclaration.metadata.aria = getSpecUrl(classDeclaration);
            classDeclaration.metadata.example = getExample(classDeclaration, moduleDoc.path);
          }
          break;
      }
    }
  };
}

export function isEntrypointExported(entrypoint, packageJson) {
  if (typeof entrypoint !== 'string' || typeof packageJson?.name !== 'string') {
    return false;
  }

  const normalizedEntrypoint = entrypoint.replaceAll('\\', '');
  const exportPath =
    normalizedEntrypoint === packageJson.name
      ? '.'
      : normalizedEntrypoint.startsWith(`${packageJson.name}/`)
        ? `.${normalizedEntrypoint.slice(packageJson.name.length)}`
        : '';

  return exportPath !== '' && Object.hasOwn(packageJson.exports ?? {}, exportPath);
}

function getExample(classDeclaration, path) {
  if (classDeclaration.metadata.example?.length) {
    return classDeclaration.metadata.example;
  } else {
    const examplePath = path.replace('src', 'dist').replace('.ts', '.examples.json');

    if (fs.existsSync(examplePath)) {
      const exampleJSON = JSON.parse(fs.readFileSync(examplePath, 'utf-8'));
      const example = exampleJSON.items[0]?.template?.trim();
      return example ? example : '';
    }
  }
  return '';
}

function getElementStability(metadata) {
  let status = 'unknown';
  const preRelease = metadata.apiReview;
  const beta = metadata.unitTests && metadata.apiReview && metadata.vqa && metadata.package;
  const stable = metadata.stable && metadata.performance && metadata.aria?.length;

  if (preRelease) {
    status = 'pre-release';
  }

  if (preRelease && beta) {
    status = 'beta';
  }

  if (preRelease && beta && stable) {
    status = 'stable';
  }

  return status;
}

function getBehaviorCategory(classDeclaration) {
  const ariaSpecs = {
    navigation: [
      'https://www.w3.org/WAI/ARIA/apg/patterns/tabs/',
      'https://www.w3.org/WAI/ARIA/apg/patterns/breadcrumb/',
      'https://www.w3.org/WAI/ARIA/apg/patterns/menubar/',
      'https://www.w3.org/WAI/ARIA/apg/patterns/menubar/examples/menubar-navigation/',
      'https://www.w3.org/WAI/ARIA/apg/patterns/menubar/examples/menubar-editor/',
      'https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/',
      'https://developer.mozilla.org/en-US/docs/Web/HTML/Element/nav'
    ],
    list: ['https://www.w3.org/WAI/ARIA/apg/patterns/grid/', 'https://www.w3.org/WAI/ARIA/apg/patterns/treeview/'],
    feedback: ['https://www.w3.org/WAI/ARIA/apg/patterns/alert/'],
    container: [
      'https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/',
      'https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Roles/group_role'
    ]
  };

  if (
    classDeclaration.superclass?.name === 'Button' ||
    classDeclaration.mixins?.some(mixin => mixin.name === 'ButtonFormControlMixin')
  ) {
    return 'button';
  }

  if (
    classDeclaration.attributes?.some(attribute => attribute.name === 'popover') ||
    JSON.stringify(classDeclaration.members).includes('TypeNativePopoverController')
  ) {
    return 'popover';
  }

  if (ariaSpecs.feedback.find(i => i === classDeclaration.metadata.aria)) {
    return 'feedback';
  }

  if (ariaSpecs.navigation.find(i => i === classDeclaration.metadata.aria)) {
    return 'navigation';
  }

  if (ariaSpecs.list.find(i => i === classDeclaration.metadata.aria)) {
    return 'list';
  }

  if (ariaSpecs.container.find(i => i === classDeclaration.metadata.aria) || classDeclaration.name.startsWith('Card')) {
    return 'container';
  }

  if (
    classDeclaration.mixins?.find(i => i.name === 'FormControlMixin') ||
    classDeclaration.superclass?.name === 'Control' ||
    classDeclaration.superclass?.name === 'ControlGroup' ||
    classDeclaration.name.startsWith('Control') ||
    classDeclaration.members?.some(m => m.name === 'formAssociated')
  ) {
    return 'form';
  }

  return classDeclaration.metadata.category ?? 'content';
}

function getSpecUrl(classDeclaration) {
  if (classDeclaration.metadata.aria) {
    return classDeclaration.metadata.aria;
  }

  if (getBehaviorCategory(classDeclaration) === 'button') {
    return 'https://www.w3.org/WAI/ARIA/apg/patterns/button/';
  }

  if (getBehaviorCategory(classDeclaration) === 'form') {
    return 'https://developer.mozilla.org/en-US/docs/Web/API/HTMLElement/attachInternals';
  }

  if (getBehaviorCategory(classDeclaration) === 'popover') {
    return 'https://developer.mozilla.org/en-US/docs/Web/HTML/Global_attributes/popover';
  }

  return '#';
}

function commandPlugin() {
  return {
    name: 'command',
    analyzePhase({ ts, node, moduleDoc }) {
      switch (node.kind) {
        case ts.SyntaxKind.ClassDeclaration:
          const classDeclaration = moduleDoc.declarations.find(
            declaration => declaration.name === node.name?.getText()
          );

          const commands = [];
          node.jsDoc?.forEach(jsDoc => {
            jsDoc.tags?.forEach(tag => {
              if (tag.tagName?.getText() === 'command') {
                const comment = tag.comment?.trim();
                if (comment) {
                  const parts = comment.split(/\s+-\s+/);
                  const name = parts[0].trim();
                  const description = parts[1]?.trim() ?? '';
                  commands.push({ name, description });
                }
              }
            });
          });

          if (commands.length) {
            classDeclaration.commands = commands;
          }
          break;
      }
    }
  };
}

function getPackageName(value) {
  if (!value?.startsWith('@')) {
    return value?.split('/')[0];
  }

  return value.split('/').slice(0, 2).join('/');
}

function getPackageRoot(packageName) {
  if (!packageName) {
    return null;
  }

  if (packageName === pkg.name) {
    return process.cwd();
  }

  try {
    return path.dirname(require.resolve(`${packageName}/package.json`, { paths: [process.cwd()] }));
  } catch {
    return null;
  }
}

function getDependencyPackageNames() {
  return Array.from(
    new Set(
      [
        ...Object.keys(pkg.dependencies ?? {}),
        ...Object.keys(pkg.peerDependencies ?? {}),
        ...Object.keys(pkg.optionalDependencies ?? {}),
        ...Object.keys(pkg.devDependencies ?? {})
      ]
        .map(getPackageName)
        .filter(Boolean)
    )
  );
}

function getMixinSourceRoots() {
  return [pkg.name, ...getDependencyPackageNames()]
    .map(getPackageRoot)
    .filter(Boolean)
    .flatMap(packageRoot => [
      path.join(packageRoot, 'src', 'mixins'),
      path.join(packageRoot, 'src', 'internal', 'types')
    ])
    .filter(sourceRoot => fs.existsSync(sourceRoot));
}

function getDependencyManifests() {
  return getDependencyPackageNames()
    .map(packageName => {
      const packageRoot = getPackageRoot(packageName);
      if (!packageRoot) {
        return null;
      }

      const packageJson = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf-8'));
      const manifestPath = packageJson.customElements
        ? path.join(packageRoot, packageJson.customElements)
        : path.join(packageRoot, 'dist', 'custom-elements.json');

      if (!fs.existsSync(manifestPath)) {
        return null;
      }

      return {
        packageName,
        manifest: JSON.parse(fs.readFileSync(manifestPath, 'utf-8'))
      };
    })
    .filter(Boolean);
}

function getJsDocDescription(node) {
  return node
    .getJsDocs()
    .map(jsDoc => jsDoc.getCommentText())
    .filter(Boolean)
    .join('\n')
    .trim();
}

function getJsDocTag(node, name) {
  return node
    .getJsDocs()
    .flatMap(jsDoc => jsDoc.getTags())
    .find(tag => tag.getTagName() === name);
}

function getTypeText(type, location) {
  if (type.isUnion() && type.getUnionTypes().every(unionType => unionType.isStringLiteral())) {
    return type
      .getUnionTypes()
      .map(unionType => `'${unionType.getLiteralValue()}'`)
      .join(' | ');
  }

  return type.getText(location);
}

function isElementReferenceTypeBranch(type) {
  return /^(?:[A-Za-z_$][\w$]*\.)?[A-Za-z_$][\w$]*Element$/.test(type);
}

// CEM attribute types normally follow the property's converted type. Properties containing an element reference accept
// an element or ID string in JavaScript, while their HTML attributes accept only the ID string.
export function getAttributeFacingTypeText(propertyTypeText, attributeTypeText = propertyTypeText) {
  const branches = propertyTypeText
    .split('|')
    .map(type => type.trim())
    .filter(type => type !== 'null' && type !== 'undefined');
  const hasElementReference = branches.some(isElementReferenceTypeBranch);

  return hasElementReference && branches.every(type => type === 'string' || isElementReferenceTypeBranch(type))
    ? 'string'
    : attributeTypeText;
}

function getExplicitAttributeDoc(tag, sourceFile) {
  if (!['attr', 'attribute'].includes(tag.tagName?.getText(sourceFile))) {
    return undefined;
  }

  const match = tag
    .getText(sourceFile)
    .trim()
    .match(/^@(?:attr|attribute)\s+(?:\{([^}]+)\}\s+)?(\S+)(?:\s+([\s\S]*))?$/);
  if (!match) {
    return undefined;
  }

  const [, type, name, descriptionText] = match;
  const description = descriptionText?.replace(/^-\s*/, '').trim();
  return {
    name,
    ...(type && { type: { text: type } }),
    ...(description && { description })
  };
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function typeTextReferencesName(typeText, name) {
  return new RegExp(`(?<![\\w$])${escapeRegExp(name)}(?![\\w$])`).test(typeText);
}

function replaceTypeName(typeText, name, replacement) {
  return typeText.replace(new RegExp(`(?<![\\w$])${escapeRegExp(name)}(?![\\w$])`, 'g'), replacement);
}

export function createMixinApiEntry(property, location, mixinName) {
  const declarations = property.getDeclarations();
  const declaration = declarations.find(item => typeof item.getJsDocs === 'function');
  if (!declaration) {
    return null;
  }

  const description = getJsDocDescription(declaration);
  const attributeTag = getJsDocTag(declaration, 'attr') ?? getJsDocTag(declaration, 'attribute');
  const deprecatedTag = getJsDocTag(declaration, 'deprecated');
  const internalTag = getJsDocTag(declaration, 'internal');
  const protectedTag = getJsDocTag(declaration, 'protected');

  if ((!description && !attributeTag) || internalTag || protectedTag || property.getName().startsWith('_')) {
    return null;
  }

  const attribute = attributeTag?.getCommentText()?.trim();
  const propertyType = property.getTypeAtLocation(location);
  const typeText = getTypeText(propertyType, location);
  const isMethod = declaration.getKindName() === 'MethodSignature';
  const requiresMixinTypeSpecialization = location
    .getTypeParameters()
    .some(typeParameter => typeTextReferencesName(typeText, typeParameter.getName()));
  const member = {
    kind: isMethod ? 'method' : 'field',
    name: property.getName(),
    ...(isMethod
      ? {
          parameters: declaration.getParameters().map(parameter => ({
            name: parameter.getName(),
            ...(parameter.isOptional() && { optional: true }),
            type: { text: getTypeText(parameter.getType(), location) }
          })),
          return: { type: { text: getTypeText(declaration.getReturnType(), location) } }
        }
      : { type: { text: typeText } }),
    description,
    inheritedFrom: {
      name: mixinName
    }
  };

  if (deprecatedTag) {
    member.deprecated = deprecatedTag.getCommentText()?.trim() ?? true;
  }

  if (attribute) {
    member.attribute = attribute;
    member.reflects = Boolean(getJsDocTag(declaration, 'reflect'));
  }

  return {
    member,
    requiresMixinTypeSpecialization,
    attribute: attribute
      ? {
          name: attribute,
          fieldName: member.name,
          type: { text: getAttributeFacingTypeText(typeText) },
          description,
          inheritedFrom: member.inheritedFrom
        }
      : null
  };
}

function getMixinApiRegistry() {
  const sourceRoots = getMixinSourceRoots();
  if (!sourceRoots.length) {
    return new Map();
  }

  const project = new Project({
    compilerOptions: {
      strictNullChecks: true
    },
    skipAddingFilesFromTsConfig: true
  });

  project.addSourceFilesAtPaths(sourceRoots.map(sourceRoot => path.join(sourceRoot, '**', '*.ts')));

  const registry = new Map();
  project
    .getSourceFiles()
    .flatMap(sourceFile => sourceFile.getInterfaces())
    .filter(declaration => declaration.isExported() && declaration.getName().endsWith('MixinInstance'))
    .forEach(declaration => {
      const mixinName = declaration.getName().replace(/Instance$/, '');
      const entries = declaration
        .getType()
        .getProperties()
        .map(property => createMixinApiEntry(property, declaration, mixinName))
        .filter(Boolean);

      if (entries.length) {
        registry.set(mixinName, entries);
      }
    });

  return registry;
}

function getManifestDeclarationKey(declaration) {
  return `${declaration.package ?? ''}:${declaration.name}`;
}

function getDeclarationRegistry(customElementsManifest) {
  const registry = new Map();
  const manifests = [{ manifest: customElementsManifest }, ...getDependencyManifests()];

  manifests.forEach(({ packageName, manifest }) => {
    manifest.modules
      ?.flatMap(module =>
        (module.declarations ?? []).map(declaration => ({
          ...declaration,
          package: packageName,
          module: module.path
        }))
      )
      .filter(declaration => declaration.name)
      .forEach(declaration => {
        registry.set(getManifestDeclarationKey(declaration), declaration);
        if (!declaration.package) {
          registry.set(declaration.name, declaration);
        }
      });
  });

  return registry;
}

function getSuperclassDeclaration(declaration, declarationRegistry) {
  const superclass = declaration.superclass;
  if (!superclass?.name) {
    return null;
  }

  const packageName = getPackageName(superclass.package);
  return declarationRegistry.get(`${packageName ?? ''}:${superclass.name}`) ?? declarationRegistry.get(superclass.name);
}

function getDeclarationMixins(declaration, declarationRegistry, seen = new Set()) {
  if (!declaration || seen.has(getManifestDeclarationKey(declaration))) {
    return [];
  }

  seen.add(getManifestDeclarationKey(declaration));

  return [
    ...getDeclarationMixins(getSuperclassDeclaration(declaration, declarationRegistry), declarationRegistry, seen),
    ...(declaration.mixins ?? [])
  ];
}

export function addUniqueMember(declaration, member) {
  declaration.members ??= [];
  const existingMember = declaration.members.find(item => item.name === member.name);

  if (existingMember) {
    const inheritedTypeValues = member.type?.text
      ?.split('|')
      .map(type => type.trim())
      .filter(type => type !== 'undefined');
    const hasFiniteStringUnion =
      inheritedTypeValues?.length > 1 && inheritedTypeValues.every(type => /^(['"]).*\1$/.test(type));

    if (existingMember.type?.text === 'string' && hasFiniteStringUnion) {
      existingMember.type = structuredClone(member.type);
    }
    if (!existingMember.description && member.description) {
      existingMember.description = member.description;
    }
    return;
  }

  declaration.members.push(structuredClone(member));
}

// Mixin APIs are analyzed generically. Resolve type parameters against each concrete component before projection, then
// preserve the distinction between element-valued JavaScript properties and their string-valued attributes.
function resolveConcreteMixinAttributeType(modulePath, declarationName, memberName) {
  const sourcePath = resolve(modulePath.replace(/^\//, '').replace(/\.js$/, '.ts'));
  const sourceFile = runtimeEnvironment.program?.getSourceFile(sourcePath);
  const ts = runtimeEnvironment.ts;
  const typeChecker = runtimeEnvironment.typeChecker;
  const classDeclaration = sourceFile?.statements.find(
    statement => ts.isClassDeclaration(statement) && statement.name?.text === declarationName
  );
  const classType = classDeclaration && typeChecker.getTypeAtLocation(classDeclaration);
  const property = classType && typeChecker.getPropertyOfType(classType, memberName);

  if (!classDeclaration || !property) {
    return null;
  }

  const type = typeChecker.getTypeOfSymbolAtLocation(property, classDeclaration);
  const typeText = typeChecker.typeToString(type, classDeclaration, ts.TypeFormatFlags.NoTruncation);
  return getAttributeFacingTypeText(typeText);
}

const projectedMixinAttributeExclusions = {
  value: declaration => declaration.tagName === 'nve-dropzone'
};

export function shouldProjectMixinAttribute(declaration, attribute) {
  return !projectedMixinAttributeExclusions[attribute.fieldName]?.(declaration);
}

function addProjectedMixinAttribute(declaration, attribute, { modulePath, requiresMixinTypeSpecialization }) {
  if (!attribute || !shouldProjectMixinAttribute(declaration, attribute)) {
    return;
  }

  declaration.attributes ??= [];
  if (declaration.attributes.some(item => item.name === attribute.name || item.fieldName === attribute.fieldName)) {
    return;
  }

  const projectedAttribute = structuredClone(attribute);
  if (requiresMixinTypeSpecialization) {
    const concreteType = resolveConcreteMixinAttributeType(modulePath, declaration.name, attribute.fieldName);
    if (!concreteType) {
      throw new Error(
        `Unable to specialize generic mixin attribute "${attribute.name}" from property "${attribute.fieldName}" on ${declaration.name} (${modulePath}).`
      );
    }

    projectedAttribute.type = { ...projectedAttribute.type, text: concreteType };
  }

  declaration.attributes.push(projectedAttribute);
}

function mixinApiProjectionPlugin() {
  return {
    name: 'mixin-api-projection',
    packageLinkPhase({ customElementsManifest }) {
      const mixinApiRegistry = getMixinApiRegistry();
      const declarationRegistry = getDeclarationRegistry(customElementsManifest);

      customElementsManifest.modules.forEach(module => {
        module.declarations
          ?.filter(declaration => declaration.kind === 'class')
          .forEach(declaration => {
            getDeclarationMixins(declaration, declarationRegistry).forEach(mixin => {
              mixinApiRegistry.get(mixin.name)?.forEach(({ member, attribute, requiresMixinTypeSpecialization }) => {
                addUniqueMember(declaration, member);
                addProjectedMixinAttribute(declaration, attribute, {
                  modulePath: module.path,
                  requiresMixinTypeSpecialization
                });
              });
            });
          });
      });
    }
  };
}

/** Keeps JavaScript element-reference properties distinct from their ID-reference HTML attributes. */
export function attributeTypesPlugin() {
  return {
    name: 'attribute-types',
    analyzePhase({ ts, node, moduleDoc }) {
      if (node.kind !== ts.SyntaxKind.ClassDeclaration) {
        return;
      }

      const sourceFile = node.getSourceFile();
      const declaration = moduleDoc.declarations?.find(item => item.name === node.name?.getText(sourceFile));
      node.jsDoc?.forEach(jsDoc => {
        jsDoc.tags?.forEach(tag => {
          const explicitAttribute = getExplicitAttributeDoc(tag, sourceFile);
          const attribute = declaration?.attributes?.find(item => item.name === explicitAttribute?.name);
          if (attribute) {
            Object.assign(attribute, explicitAttribute);
          }
        });
      });
    },
    packageLinkPhase({ customElementsManifest }) {
      customElementsManifest.modules
        .flatMap(module => module.declarations ?? [])
        .filter(declaration => declaration.tagName)
        .forEach(declaration => {
          declaration.attributes?.forEach(attribute => {
            const member = declaration.members?.find(
              item => item.name === attribute.fieldName || item.name === attribute.name
            );
            if (!member?.type?.text || !attribute.type?.text) {
              return;
            }

            attribute.type.text = getAttributeFacingTypeText(member.type.text, attribute.type.text);
          });
        });
    }
  };
}

function basePathPlugin() {
  return {
    name: 'base',
    packageLinkPhase({ customElementsManifest }) {
      const base = resolve(process.cwd(), 'src');
      customElementsManifest.modules = JSON.parse(
        JSON.stringify(customElementsManifest.modules).replaceAll(`"/${base}`, '"').replaceAll(`"${base}`, '"')
      );
    }
  };
}

function extensionPlugin() {
  return {
    name: 'extensions',
    packageLinkPhase({ customElementsManifest }) {
      customElementsManifest.modules = JSON.parse(
        JSON.stringify(customElementsManifest.modules).replace(/\.ts"/g, '.js"')
      );
    }
  };
}

function orderPlugin() {
  return {
    name: 'order',
    packageLinkPhase({ customElementsManifest }) {
      customElementsManifest.modules.sort((a, b) => (a.path < b.path ? -1 : 1));
    }
  };
}

function deprecatedPlugin() {
  return {
    name: 'deprecated',
    packageLinkPhase({ customElementsManifest }) {
      // remove deprecated slots
      customElementsManifest.modules
        .flatMap(module => module.declarations)
        .forEach(declaration => {
          if (declaration.slots) {
            declaration.slots = declaration.slots.filter(slot => !slot.description?.includes('deprecated'));
          }
        });
    }
  };
}

function dynamicSlotsPlugin() {
  return {
    name: 'dynamic-slots',
    packageLinkPhase({ customElementsManifest }) {
      customElementsManifest.modules
        .flatMap(module => module.declarations)
        .forEach(declaration => {
          declaration.slots?.forEach(slot => {
            if (slot.name === '' && slot.type?.text) {
              slot.name = slot.type.text;
              slot.dynamic = true;
            }
          });
        });
    }
  };
}

// Framework declarations are standalone package entrypoints. Inline source interfaces reachable from published types.
function getPublishedFrameworkTypeTexts(customElementsManifest) {
  return customElementsManifest.modules
    .flatMap(module => module.declarations ?? [])
    .filter(declaration => declaration.tagName)
    .flatMap(declaration => [...(declaration.attributes ?? []), ...(declaration.members ?? [])])
    .map(item => item.type?.text)
    .filter(Boolean);
}

function collectReachableStandaloneTypes(customElementsManifest) {
  const sourceTypes = new Map();
  const sourceRoot = resolve('src');
  runtimeEnvironment.program
    ?.getSourceFiles()
    .filter(sourceFile => sourceFile.fileName.startsWith(sourceRoot))
    .forEach(sourceFile => {
      sourceFile.statements.forEach(statement => {
        if (runtimeEnvironment.ts.isInterfaceDeclaration(statement)) {
          sourceTypes.set(statement.name.text, getInlineInterfaceTypeText(statement));
        } else if (runtimeEnvironment.ts.isTypeAliasDeclaration(statement)) {
          // Local aliases are not expanded by the interface inliner.
          sourceTypes.set(statement.name.text, undefined);
        }
      });
    });

  const standaloneTypes = new Map();
  const pendingTypeTexts = getPublishedFrameworkTypeTexts(customElementsManifest);

  for (let index = 0; index < pendingTypeTexts.length; index += 1) {
    const typeText = pendingTypeTexts[index];

    sourceTypes.forEach((interfaceType, name) => {
      if (standaloneTypes.has(name) || !typeTextReferencesName(typeText, name)) {
        return;
      }

      standaloneTypes.set(name, interfaceType);
      if (interfaceType !== undefined) pendingTypeTexts.push(interfaceType);
    });
  }

  return standaloneTypes;
}

function getInlineInterfaceTypeText(declaration) {
  const ts = runtimeEnvironment.ts;
  const typeChecker = runtimeEnvironment.typeChecker;
  const type = typeChecker.getTypeAtLocation(declaration);
  const properties = typeChecker.getPropertiesOfType(type).map(property => {
    const isOptional = Boolean(property.flags & ts.SymbolFlags.Optional);
    const name = /^[A-Z_$][\w$]*$/i.test(property.name) ? property.name : JSON.stringify(property.name);
    let propertyType = typeChecker.typeToString(
      typeChecker.getTypeOfSymbolAtLocation(property, declaration),
      declaration,
      ts.TypeFormatFlags.NoTruncation
    );

    if (isOptional) {
      propertyType = propertyType.replace(/ \| undefined$/, '');
    }

    const isReadonly = property.declarations?.some(member =>
      member.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ReadonlyKeyword)
    );
    return `${isReadonly ? 'readonly ' : ''}${name}${isOptional ? '?' : ''}: ${propertyType}`;
  });

  return `{ ${properties.join('; ')} }`;
}

function expandStandaloneTypeText(type, standaloneTypes, resolvingNames = new Set()) {
  let result = type ?? 'string';
  for (const [name, interfaceType] of standaloneTypes) {
    if (!typeTextReferencesName(result, name)) continue;
    if (interfaceType === undefined || resolvingNames.has(name)) return undefined;

    const expanded = expandStandaloneTypeText(interfaceType, standaloneTypes, new Set(resolvingNames).add(name));
    if (expanded === undefined) return undefined;
    result = replaceTypeName(result, name, expanded);
  }
  return result;
}

// Framework generators normally replace an attributed property with its attribute alias. Preserve differently named
// bindings independently, and prefer the property for a shared name because frameworks assign it through the element.
export function projectFrameworkPropertyBindings(declaration) {
  const replacedAttributes = new Set();

  declaration.members?.forEach(member => {
    const attribute = declaration.attributes?.find(
      item => item.name === member.attribute && (item.fieldName === undefined || item.fieldName === member.name)
    );

    if (!attribute) {
      return;
    }

    delete member.attribute;

    if (attribute.name === member.name) {
      replacedAttributes.add(attribute);
    }
  });

  declaration.attributes = declaration.attributes?.filter(attribute => !replacedAttributes.has(attribute));
}

// Vue normalizes Boolean attribute aliases to their linked properties. Keep the camel-cased property binding without
// duplicating it as a kebab-cased Boolean prop. Preserve attribute-only Boolean APIs.
export function omitVueBooleanAttributeAliases(declaration) {
  const memberNames = new Set(declaration.members?.map(member => member.name));

  declaration.attributes = declaration.attributes?.filter(
    attribute => attribute.type?.text !== 'boolean' || !attribute.fieldName || !memberNames.has(attribute.fieldName)
  );
}

// Keep simple interfaces inline; use the published property when recursion or local aliases prevent expansion.
export function getStandaloneMemberTypeText(item, declaration, standaloneTypes) {
  const inlineType = expandStandaloneTypeText(item.type?.text, standaloneTypes);
  if (inlineType !== undefined) return inlineType;

  const entrypoint = declaration.metadata?.entrypoint;
  if (item.kind === 'field' && entrypoint) {
    return `import(${JSON.stringify(entrypoint)}).${declaration.name}[${JSON.stringify(item.name)}]`;
  }
  return item.type?.text ?? 'string';
}

// Preserve the shared CEM types and select standalone types only for framework declaration generators.
export function createStandaloneTypesManifest(customElementsManifest) {
  const standaloneTypesManifest = structuredClone(customElementsManifest);
  // Framework props are assignable; readonly fields stay in the CEM for documentation.
  standaloneTypesManifest.modules
    .flatMap(module => module.declarations ?? [])
    .filter(declaration => declaration.tagName)
    .forEach(declaration => {
      declaration.members = declaration.members?.filter(member => member.kind !== 'field' || !member.readonly);
    });
  const standaloneTypes = collectReachableStandaloneTypes(standaloneTypesManifest);

  standaloneTypesManifest.modules
    .flatMap(module => module.declarations ?? [])
    .filter(declaration => declaration.tagName)
    .forEach(declaration => {
      projectFrameworkPropertyBindings(declaration);

      [...(declaration.attributes ?? []), ...(declaration.members ?? [])].forEach(item => {
        item.standaloneType = { text: getStandaloneMemberTypeText(item, declaration, standaloneTypes) };
      });
    });

  return standaloneTypesManifest;
}

const standaloneTypesManifestCache = new WeakMap();

function getStandaloneTypesManifest(customElementsManifest) {
  if (!standaloneTypesManifestCache.has(customElementsManifest)) {
    standaloneTypesManifestCache.set(customElementsManifest, createStandaloneTypesManifest(customElementsManifest));
  }

  return standaloneTypesManifestCache.get(customElementsManifest);
}

const vueTypesManifestCache = new WeakMap();

function getVueTypesManifest(customElementsManifest) {
  if (!vueTypesManifestCache.has(customElementsManifest)) {
    const vueTypesManifest = structuredClone(getStandaloneTypesManifest(customElementsManifest));

    vueTypesManifest.modules
      .flatMap(module => module.declarations ?? [])
      .filter(declaration => declaration.tagName)
      .forEach(omitVueBooleanAttributeAliases);

    vueTypesManifestCache.set(customElementsManifest, vueTypesManifest);
  }

  return vueTypesManifestCache.get(customElementsManifest);
}

function withStandaloneTypes(plugin, getManifest = getStandaloneTypesManifest) {
  return {
    ...plugin,
    packageLinkPhase({ customElementsManifest }) {
      plugin.packageLinkPhase({ customElementsManifest: getManifest(customElementsManifest) });
    }
  };
}

function jsxTypesPlugin() {
  return withStandaloneTypes(
    customElementJsxPlugin({
      outdir: resolve('dist'),
      fileName: 'custom-elements-jsx.d.ts',
      typesSrc: 'standaloneType',
      globalEvents: `
      onClick?: (event: MouseEvent) => void;
      onKeyDown?: (event: KeyboardEvent) => void;
      onKeyUp?: (event: KeyboardEvent) => void;
      onKeyPressed?: (event: KeyboardEvent) => void;
      onFocus?: (event: FocusEvent) => void;
      onBlur?: (event: FocusEvent) => void;
      onMouseEnter?: (event: MouseEvent) => void;
      onMouseLeave?: (event: FocusEvent) => void;
      onMouseMove?: (event: FocusEvent) => void;
      onPointerDown?: (event: PointerEvent) => void;
      onPointerUp?: (event: PointerEvent) => void;
      onPointerMove?: (event: PointerEvent) => void;
    `
    })
  );
}

function vueTypesPlugin() {
  return withStandaloneTypes(
    customElementVuejsPlugin({
      outdir: resolve('dist'),
      fileName: 'custom-elements-vue.d.ts',
      typesSrc: 'standaloneType'
    }),
    getVueTypesManifest
  );
}

function cssPropsPlugin() {
  const standardCSSProps = new Set([
    'color',
    'background',
    'padding',
    'border',
    'border-bottom',
    'border-color',
    'border-radius',
    'border-top',
    'border-left',
    'border-right',
    'border-width',
    'font-family',
    'font-size',
    'font-weight',
    'line-height',
    'overflow',
    'justify-content',
    'align-items',
    'transition',
    'white-space',
    'animation-duration',
    'cursor',
    'gap',
    'text-wrap',
    'text-align',
    'text-transform',
    'line-height',
    'text-decoration',
    'width',
    'height',
    'min-width',
    'max-width',
    'min-height',
    'max-height',
    'accent-color',
    'animation-duration',
    'box-shadow',
    'opacity',
    'top',
    'bottom',
    'left',
    'right'
  ]);

  return {
    name: 'cssprops',
    packageLinkPhase({ customElementsManifest }) {
      customElementsManifest.modules
        ?.flatMap(module => module.declarations)
        ?.flatMap(declaration => declaration.cssProperties ?? [])
        ?.forEach(cssProperty => {
          cssProperty.description = cssProperty.description ?? '';
          const name = cssProperty.name
            .replace('--label-', '')
            .replace('--control-', '')
            .replace('--icon-', '')
            .replace('--track-', '')
            .replace('--thumb-', '')
            .replace('--anchor-', '')
            .replace('--arrow-', '')
            .replace('--', '');
          if (standardCSSProps.has(name)) {
            cssProperty.description =
              `${cssProperty.description} [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/${name})`.trim();
          }
        });
    }
  };
}

function elementMetadataToMarkdownPlugin() {
  return {
    name: 'element-metadata-to-markdown',
    packageLinkPhase({ customElementsManifest }) {
      customElementsManifest.modules.forEach(module => {
        module.declarations
          .filter(declaration => declaration.tagName)
          .forEach(declaration => {
            if (!declaration.metadata) {
              declaration.metadata = {};
            }
            declaration.metadata.markdown = elementMetadataToMarkdown(declaration);
          });
      });
    }
  };
}

/** Deduplicate properties by name, preferring entries that have a description. */
function deduplicateByName(members) {
  const seen = new Map();
  for (const member of members) {
    const existing = seen.get(member.name);
    if (!existing || (!existing.description && member.description)) {
      seen.set(member.name, member);
    }
  }
  return [...seen.values()];
}

function sortByName(items) {
  return [...items].sort((a, b) => a.name.localeCompare(b.name));
}

function overloadMethodsPlugin() {
  return {
    name: 'overload-methods-plugin',
    analyzePhase({ ts, node, moduleDoc }) {
      if (!ts.isClassDeclaration(node) || !node.name) return;

      const declaration = moduleDoc.declarations.find(item => item.name === node.name.getText());
      if (!declaration?.members) return;

      const sourceMethods = node.members.filter(
        member =>
          ts.isMethodDeclaration(member) &&
          !member.jsDoc?.some(doc => doc.tags?.some(tag => ['ignore', 'internal'].includes(tag.tagName.getText())))
      );
      const overloadNames = new Set(sourceMethods.filter(method => !method.body).map(method => method.name.getText()));
      if (!overloadNames.size) return;

      const excludedMembers = new Set();
      for (const name of overloadNames) {
        const sourceEntries = sourceMethods.filter(method => method.name.getText() === name);
        const manifestEntries = declaration.members.filter(member => member.kind === 'method' && member.name === name);
        if (sourceEntries.length !== manifestEntries.length) continue;

        const overloadEntries = manifestEntries.filter((_member, index) => !sourceEntries[index].body);
        const implementationDescription = manifestEntries.find(
          (member, index) => sourceEntries[index].body && member.description
        )?.description;
        if (implementationDescription && !overloadEntries.some(member => member.description)) {
          overloadEntries[0].description = implementationDescription;
        }

        sourceEntries.forEach((method, index) => {
          if (method.body) excludedMembers.add(manifestEntries[index]);
        });
      }
      declaration.members = declaration.members.filter(member => !excludedMembers.has(member));
    }
  };
}

function formatMethodSignature(method) {
  const parameters = (method.parameters ?? [])
    .map(parameter => {
      const optional = parameter.optional || parameter.default !== undefined ? '?' : '';
      const type = formatMarkdownTableType(parameter.type?.text ?? 'unknown');
      return `${parameter.name}${optional}: ${type}`;
    })
    .join(', ');
  const returnType = formatMarkdownTableType(method.return?.type?.text ?? 'unknown');
  return `${method.name}(${parameters}): ${returnType}`;
}

function groupMethods(methods) {
  const groups = new Map();
  for (const method of methods) {
    const group = groups.get(method.name) ?? [];
    group.push(method);
    groups.set(method.name, group);
  }
  return [...groups.values()].map(group => ({
    ...(group.find(method => method.description) ?? group[0]),
    signatures: [...new Set(group.map(formatMethodSignature))]
  }));
}

function getMemberAttribute(manifest, member) {
  const normalizedMemberName = member.name.toLowerCase();
  return manifest.attributes?.find(
    attr =>
      attr.name === member.attribute ||
      attr.fieldName === member.name ||
      attr.name === member.name ||
      attr.name.toLowerCase() === normalizedMemberName
  );
}

function getMemberAttributeName(manifest, member) {
  return member.attribute ?? getMemberAttribute(manifest, member)?.name;
}

function memberAttributesPlugin() {
  return {
    name: 'member-attributes',
    packageLinkPhase({ customElementsManifest }) {
      customElementsManifest.modules
        .flatMap(module => module.declarations)
        .filter(declaration => declaration.tagName)
        .forEach(declaration => {
          declaration.members?.forEach(member => {
            const attribute = getMemberAttributeName(declaration, member);
            if (attribute) {
              member.attribute = attribute;
            }
          });
        });
    }
  };
}

function isPublicMember(member) {
  return member.privacy == null || member.privacy === 'public';
}

function flattenTypeLines(type) {
  return type
    .replace(/[ \t]*[\r\n]\s*/g, ' ')
    .trim()
    .replace(/^\|\s*/, '');
}

function printMultilineType(type, flattened) {
  const source = ts.createSourceFile('type.ts', `type Value = ${type};`, ts.ScriptTarget.Latest);
  const [declaration] = source.statements;
  if (source.parseDiagnostics.length || !declaration || !ts.isTypeAliasDeclaration(declaration)) {
    return flattened;
  }

  const printer = ts.createPrinter({ removeComments: true });
  return flattenTypeLines(printer.printNode(ts.EmitHint.Unspecified, declaration.type, source));
}

function formatMarkdownTableType(type) {
  if (!/[\r\n]/.test(type)) return type;
  const flattened = flattenTypeLines(type);
  if (type.includes('//')) return printMultilineType(type, flattened);
  if (!type.includes('{')) return flattened;

  const inline = ts.createSourceFile('type.ts', `type Value = ${flattened};`, ts.ScriptTarget.Latest);
  return inline.parseDiagnostics.length ? printMultilineType(type, flattened) : flattened;
}

function escapeMarkdownTableText(text) {
  return text.replace(/\\/g, '\\\\').replace(/\|/g, '\\|');
}

export function elementMetadataToMarkdown(manifest) {
  if (manifest.tagName) {
    const slots = sortByName(manifest.slots?.filter(i => !i.description?.includes('deprecated')) ?? []);
    const members = manifest.members?.filter(i => !i.deprecated && isPublicMember(i)) ?? [];
    const properties = sortByName(deduplicateByName(members.filter(i => i.kind !== 'method')));
    const methods = sortByName(groupMethods(members.filter(i => i.kind === 'method')));
    const events = sortByName(manifest.events ?? []);
    const commands = sortByName(manifest.commands ?? []);
    const cssProperties = sortByName(manifest.cssProperties ?? []);
    return `
## ${manifest.tagName}
${manifest.description ? `\n${manifest.description}\n` : ''}${manifest.metadata.example ? `\n### Example\n\n\`\`\`html\n${manifest.metadata.example}\n\`\`\`\n` : ''}
### Import

\`\`\`javascript
import '${manifest.metadata.entrypoint}/define.js';
\`\`\`

${
  slots.length
    ? `### Slots\n
| name | value | description |
| ---- | ----- | ----------- |
${slots
  .map(
    i => `| ${i.dynamic ? `{${i.name}}` : i.name || '(default)'} | \`string\` | ${formatDescription(i.description)} |`
  )
  .join('\n')}\n`
    : ''
}

${
  properties.length
    ? `### Properties / Attributes\n
| property (attribute) | value | description |
| -------------------- | ----- | ----------- |
${properties
  .map(i => {
    const propertyType = i.type?.text;
    const attributeType = getMemberAttribute(manifest, i)?.type?.text;
    const formattedPropertyType = propertyType ? escapeMarkdownTableText(formatMarkdownTableType(propertyType)) : '';
    const formattedAttributeType = attributeType ? escapeMarkdownTableText(formatMarkdownTableType(attributeType)) : '';
    let type = formattedPropertyType ? `\`${formattedPropertyType}\`` : '';

    if (propertyType && attributeType && propertyType !== attributeType) {
      type = `property: \`${formattedPropertyType}\`; attribute: \`${formattedAttributeType}\``;
    }

    if (manifest.tagName.startsWith('nve-icon') && i.name === 'name') {
      const values = i.type?.values
        ?.slice(0, 20)
        .map(v => `\`${v.value}\``)
        .join(' \\| ');
      type = `${values} ... (use \`icons_list\` tool for full list)`;
    }

    const attribute = getMemberAttributeName(manifest, i);
    return `| ${i.name}${attribute && attribute !== i.name ? ` (${attribute})` : ''} | ${type} | ${formatDescription(i.description)} |`;
  })
  .join('\n')}\n`
    : ''
}

${
  events.length
    ? `### Events\n
| name | value | description |
| ---- | ----- | ----------- |
${events.map(i => `| ${i.name} | \`CustomEvent\` | ${formatDescription(i.description)} |`).join('\n')}\n`
    : ''
}

${
  commands.length
    ? `### Invoker Commands\n
| name | value | description |
| ---- | ----- | ----------- |
${commands.map(i => `| ${i.name} | \`CommandEvent\` | ${formatDescription(i.description)} |`).join('\n')}\n`
    : ''
}

${
  methods.length
    ? `### Methods\n
| method | signatures | description |
| ------ | ---------- | ----------- |
${methods
  .map(
    method =>
      `| ${method.name} | ${method.signatures.map(signature => `\`${escapeMarkdownTableText(signature)}\``).join('<br>')} | ${formatDescription(method.description)} |`
  )
  .join('\n')}\n`
    : ''
}

${
  cssProperties.length
    ? `### CSS Properties\n
| name | value | description |
| ---- | ----- | ----------- |
${cssProperties.map(i => `| ${i.name} | \`string\` | ${formatDescription(i.description)} |`).join('\n')}`
    : ''
}`
      .trim()
      .replace(/(?:\r\n|\r|\n){2,}/g, '\n\n');
  }
}

/**
 * rewrites exported string literal type aliases to their compiled type values and adds value descriptions to the entries.
 */
function rewriteExportedStringLiteralTypeAliasesPlugin() {
  // Leverage the TypeScript compiler to evaluate exported string literal (union) types to their compiled type values.
  // Note: https://ts-ast-viewer.com/ is helpful for understanding the TypeScript AST and type checker return values.
  function quoteWrap(string) {
    return `'${string}'`;
  }

  const stringLiteralsByTypeAlias = new Map();
  const valueDescriptionsByTypeAlias = new Map();

  /**
   * Parse JSDoc comment to extract value descriptions.
   * Expected format: - `value` Description text or - `value` - Description text
   * Also supports numeric values: - `3000` Description text
   * Example:
   *   - `emphasis` Indicates the interaction is intended to be used for emphasis
   *   - `emphasis` - Indicates the interaction is intended to be used for emphasis
   *   - `destructive` Indicates the interaction is intended to be used for destructive actions
   *   - `3000` Brief success or confirmation messages
   */
  function parseValueDescriptions(jsDocComment) {
    if (!jsDocComment) return {};

    const descriptions = {};
    // Match patterns like: - `value` Description text or - `value` - Description text
    // Also matches numeric values with or without backticks: - `3000` or - 3000
    const valueDescPattern = /^\s*-\s*[`']?([^`'\s]+)[`']?\s*-?\s*(.+)$/gm;
    let match;

    while ((match = valueDescPattern.exec(jsDocComment)) !== null) {
      const [, valueName, description] = match;
      // Only capture if there's a meaningful description (not just a dash or empty)
      if (description && description.trim() !== '-') {
        descriptions[valueName] = description.trim();
      }
    }

    return descriptions;
  }

  /**
   * Extract JSDoc comment text from a node
   */
  function getJsDocText(node) {
    if (!node.jsDoc || node.jsDoc.length === 0) return '';

    return node.jsDoc.map(doc => doc.comment || '').join('\n');
  }

  function isArbitraryType(type) {
    const cleanType = type.trim();
    if (/^(['"]).*\1$/.test(cleanType)) {
      return false;
    }
    return /^[A-Z][A-Za-z0-9]*$/.test(cleanType);
  }

  /**
   * Remove value descriptions from a description string
   * Removes lines like: - `value` Description text or - `value` - Description text
   */
  function removeValueDescriptionsFromText(description) {
    if (!description) {
      return description;
    }

    // Remove lines that match the value description pattern (with or without dash after value)
    const valueDescPattern = /^\s*-\s*[`']([^`']+)[`']\s*-?\s*.+$/gm;
    let cleaned = description.replace(valueDescPattern, '');

    // Clean up extra newlines and whitespace
    cleaned = cleaned
      .split('\n')
      .filter(line => line.trim()) // Remove empty lines
      .join('\n')
      .trim();

    return cleaned;
  }

  /**
   * Add value descriptions to a member or attribute entry
   */
  function addValueDescriptions(entry) {
    if (!entry.type?.text) {
      return;
    }

    const rawTypes = entry.type.text.split('|').map(t => t.trim());
    const types = getDocumentedTypeValues(entry.type.text);
    let hasAnyDescriptions = false;

    // Check if this is a string literal union (contains quoted strings)
    const isStringLiteralUnion =
      rawTypes.some(type => /^['"].*['"]$/.test(type)) &&
      rawTypes.every(type => /^['"].*['"]$/.test(type) || isOmittedTypeBranch(type) || isTemplateLiteralPattern(type));

    // Initialize values array if it doesn't exist
    if (!entry.type.values) {
      entry.type.values = [];
    }

    if (rawTypes.some(isArbitraryType)) {
      entry.type.values = [];
      return;
    }

    // Special handling for boolean types - extract true/false descriptions from the entry's own description
    if (entry.type.text === 'boolean' && entry.description) {
      const booleanDescriptions = parseValueDescriptions(entry.description);
      if (Object.keys(booleanDescriptions).length > 0) {
        hasAnyDescriptions = true;
      }
      ['true', 'false'].forEach(value => {
        entry.type.values.push({
          value: value,
          description: booleanDescriptions[value] || ''
        });
      });
    } else if (entry.type.text === 'number' && entry.description) {
      // Special handling for number types - extract numeric value descriptions from the entry's own description
      const numericDescriptions = parseValueDescriptions(entry.description);

      // Filter to only numeric values
      const numericValues = Object.entries(numericDescriptions)
        .filter(([key]) => /^-?\d+(\.\d+)?$/.test(key))
        .sort(([a], [b]) => parseFloat(a) - parseFloat(b)); // Sort numerically

      if (numericValues.length > 0) {
        hasAnyDescriptions = true;
      }

      // Add generic "number" value first
      entry.type.values.push({
        value: 'number',
        description: ''
      });

      // Add specific numeric values with descriptions
      numericValues.forEach(([value, description]) => {
        entry.type.values.push({
          value: parseFloat(value),
          description: description
        });
      });
    } else if (isStringLiteralUnion) {
      const sourceAliases = entry.type._sourceAliases || [];

      for (const [typeAlias, valueDescriptions] of valueDescriptionsByTypeAlias.entries()) {
        if (sourceAliases.includes(typeAlias) && Object.keys(valueDescriptions).length > 0) {
          hasAnyDescriptions = true;

          // Add descriptions for values that match this type alias
          types.forEach(type => {
            const cleanType = type.replace(/^['"]|['"]$/g, '');

            // Only add if we have a description for this value and it's not already in the array
            if (valueDescriptions[cleanType] && !entry.type.values.some(v => v.value === cleanType)) {
              entry.type.values.push({
                value: cleanType,
                description: valueDescriptions[cleanType]
              });
            }
          });
        }
      }

      // For inline string literal unions (not from type aliases), parse descriptions from the entry's own description
      if (entry.description) {
        const inlineDescriptions = parseValueDescriptions(entry.description);
        if (Object.keys(inlineDescriptions).length > 0) {
          hasAnyDescriptions = true;
          types.forEach(type => {
            const cleanType = type.replace(/^['"]|['"]$/g, '');
            if (inlineDescriptions[cleanType] && !entry.type.values.some(v => v.value === cleanType)) {
              entry.type.values.push({
                value: cleanType,
                description: inlineDescriptions[cleanType]
              });
            }
          });
        }
      }

      // Add all remaining values (with or without descriptions)
      types.forEach(type => {
        const cleanType = type.replace(/^['"]|['"]$/g, '');
        if (!entry.type.values.some(v => v.value === cleanType)) {
          entry.type.values.push({
            value: cleanType,
            description: ''
          });
        }
      });
    } else {
      // For all other types (string, number, HTMLElement, etc.), add a single value
      types.forEach(type => {
        entry.type.values.push({
          value: type,
          description: ''
        });
      });
    }

    // Only modify description if we found actual descriptions
    if (hasAnyDescriptions && entry.description) {
      entry.descriptionText = removeValueDescriptionsFromText(entry.description);
      const itemsWithDescriptions = entry.type.values.filter(v => v.description);
      if (itemsWithDescriptions.length > 0) {
        entry.description = `${entry.descriptionText}\n${itemsWithDescriptions.map(v => `- \`${v.value}\` ${v.description}`).join('\n\n')}`;
      }
    }
  }

  return {
    name: 'rewrite-exported-string-literal-type-aliases',
    analyzePhase({ ts, node }) {
      switch (node.kind) {
        case ts.SyntaxKind.TypeAliasDeclaration:
          if (node.modifiers?.[0]?.kind === ts.SyntaxKind.ExportKeyword) {
            // Evaluate types that look like this:
            //   export type Inverse = 'inverse';
            if (
              node.type.kind === ts.SyntaxKind.LiteralType &&
              node.type.literal.kind === ts.SyntaxKind.StringLiteral
            ) {
              const typeAlias = node.name.escapedText;
              const { value } = runtimeEnvironment.typeChecker.getTypeAtLocation(node);
              const stringLiterals = [quoteWrap(value)];
              stringLiteralsByTypeAlias.set(typeAlias, stringLiterals);
            }
            // Evaluate types that look like this:
            //   export type Interaction = 'emphasize' | 'destructive';
            //   export type FlatInteraction = 'flat' | `${'flat'}-${interaction}`;
            //   export type LineNumbersType = 'on' | 'off' | 'relative' | 'interval' | LineNumberFormatter;
            if (node.type.kind === ts.SyntaxKind.UnionType) {
              const typeAlias = node.name.escapedText;
              const stringLiterals = node.type.types.map(typeNode => {
                const type = runtimeEnvironment.typeChecker.getTypeAtLocation(typeNode);
                return type.value !== undefined ? quoteWrap(type.value) : typeNode.getText();
              });
              stringLiteralsByTypeAlias.set(typeAlias, stringLiterals);

              // Extract value descriptions from JSDoc comments
              const jsDocText = getJsDocText(node);
              if (jsDocText) {
                const valueDescriptions = parseValueDescriptions(jsDocText);
                if (Object.keys(valueDescriptions).length > 0) {
                  valueDescriptionsByTypeAlias.set(typeAlias, valueDescriptions);
                }
              }
            }

            // Evaluate types that look like this:
            // const ICON_IMPORTS = { 'user': 'svg...', 'bell': 'svg...' };
            // export type IconName = keyof typeof ICON_IMPORTS;
            // checking for IconName to optimize performance
            if (node.name.escapedText === 'IconName' && node.type.kind === ts.SyntaxKind.TypeOperator) {
              const typeAlias = node.name.escapedText;
              const typeOperator = node.type;

              // Check if it's a keyof typeof expression
              if (
                typeOperator.operator === ts.SyntaxKind.KeyOfKeyword &&
                typeOperator.type.kind === ts.SyntaxKind.TypeQuery
              ) {
                const typeQuery = typeOperator.type;
                const exprName = typeQuery.exprName.escapedText;

                // Find the const declaration for this object
                const sourceFile = node.getSourceFile();
                let constDeclaration = null;

                // Walk through the AST to find the const declaration
                function findConstDeclaration(node) {
                  if (node.kind === ts.SyntaxKind.VariableStatement) {
                    const declList = node.declarationList;
                    if (declList && declList.declarations) {
                      const found = declList.declarations.find(
                        decl =>
                          decl.name.escapedText === exprName &&
                          decl.initializer?.kind === ts.SyntaxKind.ObjectLiteralExpression
                      );
                      if (found) {
                        return node;
                      }
                    }
                  }

                  // Recursively search child nodes
                  ts.forEachChild(node, child => {
                    if (!constDeclaration) {
                      const result = findConstDeclaration(child);
                      if (result) {
                        constDeclaration = result;
                      }
                    }
                  });

                  return constDeclaration;
                }

                findConstDeclaration(sourceFile);

                if (constDeclaration) {
                  const declList = constDeclaration.declarationList;
                  const objectDecl = declList.declarations.find(decl => decl.name.escapedText === exprName);

                  if (objectDecl?.initializer?.kind === ts.SyntaxKind.ObjectLiteralExpression) {
                    const objectLiteral = objectDecl.initializer;
                    const stringLiterals = objectLiteral.properties
                      .filter(prop => prop.kind === ts.SyntaxKind.PropertyAssignment)
                      .map(prop => {
                        if (prop.name.kind === ts.SyntaxKind.StringLiteral) {
                          return quoteWrap(prop.name.text);
                        } else if (prop.name.kind === ts.SyntaxKind.Identifier) {
                          return quoteWrap(prop.name.escapedText);
                        }
                        return null;
                      })
                      .filter(Boolean);

                    if (stringLiterals.length > 0) {
                      stringLiteralsByTypeAlias.set(typeAlias, stringLiterals);
                    }
                  }
                }
              }
            }

            // remove any @deprecated types
            if (
              (node.type.kind === ts.SyntaxKind.LiteralType &&
                node.type.literal.kind === ts.SyntaxKind.StringLiteral) ||
              node.type.kind === ts.SyntaxKind.UnionType ||
              node.type.kind === ts.SyntaxKind.TypeOperator
            ) {
              const deprecated = node.jsDoc
                ?.flatMap(doc => doc.tags?.find(tag => tag.tagName.escapedText === 'deprecated'))
                ?.filter(i => i !== undefined);
              if (deprecated?.length) {
                stringLiteralsByTypeAlias.set(node.name.escapedText, '');
              }
            }
          }
          break;
        case ts.SyntaxKind.TypeReference:
          if (node.typeName.escapedText === 'Extract') {
            const { types } = runtimeEnvironment.typeChecker.getTypeAtLocation(node);
            if (types?.every(type => type.value !== undefined)) {
              const stringLiterals = types.map(type => quoteWrap(type.value));
              stringLiteralsByTypeAlias.set(node.getFullText(), stringLiterals);
            }
          }
          break;
      }
    },
    packageLinkPhase({ customElementsManifest }) {
      for (const module of customElementsManifest.modules) {
        for (const declaration of module.declarations) {
          switch (declaration.kind) {
            case 'class':
              for (const member of declaration.members ?? []) {
                rewriteTypesText(member, stringLiteralsByTypeAlias);

                if (
                  member.name !== 'name' &&
                  member.name !== 'direction' &&
                  shouldUseStandardDescription(declaration, member) &&
                  baseInterface[member.name] &&
                  baseInterface[member.name].docs.length &&
                  typesMatch(member, baseInterface[member.name])
                ) {
                  member.description = baseInterface[member.name].docs[0]?.description;
                }
                addValueDescriptions(member);
              }

              for (const attribute of declaration.attributes ?? []) {
                rewriteTypesText(attribute, stringLiteralsByTypeAlias);

                if (
                  shouldUseStandardDescription(declaration, attribute) &&
                  baseInterface[attribute.name] &&
                  baseInterface[attribute.name].docs.length &&
                  typesMatch(attribute, baseInterface[attribute.name])
                ) {
                  attribute.description = baseInterface[attribute.name].docs[0]?.description;
                }
                addValueDescriptions(attribute);
              }
              break;
            case 'function':
              for (const parameter of declaration.parameters ?? []) {
                rewriteTypesText(parameter, stringLiteralsByTypeAlias);
              }
              break;
          }
        }
      }
    }
  };
}

function isDocumentedPublicMember(member) {
  return (
    (member.kind === 'field' || member.kind === 'method') &&
    !member.name.startsWith('_') &&
    !member.name.startsWith('#') &&
    !member.static &&
    isPublicMember(member) &&
    (!member.readonly || Boolean(member.description?.trim()))
  );
}

/** Filters members by kind, privacy, name, readonly, and static status, plus attributes linked to non-public members. */
export function publicPropertiesPlugin() {
  return {
    name: 'public-properties-plugin',
    packageLinkPhase({ customElementsManifest }) {
      for (const module of customElementsManifest.modules) {
        for (const declaration of module.declarations) {
          if (declaration.tagName) {
            const nonPublicMemberNames = new Set(
              declaration.members?.filter(member => !isDocumentedPublicMember(member)).map(member => member.name)
            );
            declaration.attributes = declaration.attributes?.filter(
              attribute => !attribute.fieldName || !nonPublicMemberNames.has(attribute.fieldName)
            );
            declaration.members = declaration.members?.filter(isDocumentedPublicMember) ?? [];
          }
        }
      }
    }
  };
}

/** ensures elements inherit parent super class metadata */
function superClassMetadataPlugin() {
  return {
    name: 'super-class-metadata-plugin',
    analyzePhase({ ts, node, moduleDoc }) {
      switch (node.kind) {
        case ts.SyntaxKind.ClassDeclaration:
          const classDeclaration = moduleDoc.declarations.find(
            declaration => declaration.name === node.name?.getText()
          );

          if (classDeclaration.tagName) {
            const superclassManifest = moduleDoc.declarations.find(
              e => e.name === classDeclaration.superclass?.name
            ) ?? { metadata: {} };
            classDeclaration.metadata = { ...superclassManifest.metadata, ...classDeclaration.metadata };
          }
          break;
      }
    }
  };
}

function formatDescription(description) {
  if (description == null || description === '') return '';
  return removeMdnLinks(description).replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
}

function removeMdnLinks(description) {
  return description
    .replaceAll('https://developer.mozilla.org/en-US/docs/Web/Accessibility/', 'https://mdn.dev/')
    .replaceAll('https://developer.mozilla.org/en-US/docs/Web/API/', 'https://mdn.dev/')
    .replaceAll('https://developer.mozilla.org/en-US/docs/Web/', 'https://mdn.dev/');
}

export default {
  globs: [resolve('./src')],
  exclude: [
    resolve('src/**/*.css'),
    resolve('src/**/*.examples.ts'),
    resolve('src/**/*.test.ts'),
    resolve('src/**/*.test.axe.ts'),
    resolve('src/**/*.test.ssr.ts'),
    resolve('src/**/*.test.lighthouse.ts'),
    resolve('src/**/*.test.visual.ts'),
    resolve('src/**/*.test.webgpu.ts'),
    resolve('src/**/*.test.performance.ts'),
    resolve('src/**/*.test.render.ts')
  ],
  litelement: true,
  plugins: [
    basePathPlugin(),
    extensionPlugin(),
    orderPlugin(),
    metadataPlugin(),
    commandPlugin(),
    mixinApiProjectionPlugin(),
    rewriteExportedStringLiteralTypeAliasesPlugin(),
    attributeTypesPlugin(),
    overloadMethodsPlugin(),
    publicPropertiesPlugin(),
    superClassMetadataPlugin(),
    dynamicSlotsPlugin(),
    deprecatedPlugin(),
    memberAttributesPlugin(),
    jsxTypesPlugin(),
    vueTypesPlugin(),
    cssPropsPlugin(),
    elementMetadataToMarkdownPlugin()
  ],
  overrideModuleCreation: ({ ts, globs }) => {
    const configFile = ts.findConfigFile(process.cwd(), ts.sys.fileExists, resolve('tsconfig.json'));
    const { config } = ts.readConfigFile(configFile, ts.sys.readFile);
    const { options } = ts.parseJsonConfigFileContent(config, ts.sys, process.cwd());
    const program = ts.createProgram(globs, options);
    runtimeEnvironment.ts = ts;
    runtimeEnvironment.program = program;
    runtimeEnvironment.typeChecker = program.getTypeChecker();
    return program.getSourceFiles().filter(sf => globs.find(glob => sf.fileName.includes(glob)));
  }
};
