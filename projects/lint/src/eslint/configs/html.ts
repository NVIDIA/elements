// SPDX-FileCopyrightText: Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

import htmlParser from '@html-eslint/parser';
import type { Linter } from 'eslint';

import noComplexPopovers from '../rules/no-complex-popovers.js';
import noDeprecatedAttributes from '../rules/no-deprecated-attributes.js';
import noDeprecatedCssVariable from '../rules/no-deprecated-css-variable.js';
import noDeprecatedGlobalAttributeValue from '../rules/no-deprecated-global-attribute-value.js';
import noDeprecatedGlobalAttributes from '../rules/no-deprecated-global-attributes.js';
import noDeprecatedIconNames from '../rules/no-deprecated-icon-names.js';
import noDeprecatedPopoverAttributes from '../rules/no-deprecated-popover-attributes.js';
import noDeprecatedSlots from '../rules/no-deprecated-slots.js';
import noDeprecatedTags from '../rules/no-deprecated-tags.js';
import noExcessivePopoverInstances from '../rules/no-excessive-popover-instances.js';
import noExcessivePrimaryActions from '../rules/no-excessive-primary-actions.js';
import noInvalidDateFormatOptions from '../rules/no-invalid-date-format-options.js';
import noInvalidDateValue from '../rules/no-invalid-date-value.js';
import noInvalidEventListeners from '../rules/no-invalid-event-listeners.js';
import noInvalidInvokerTriggers from '../rules/no-invalid-invoker-triggers.js';
import noInvalidMeterGroup from '../rules/no-invalid-meter-group.js';
import noInvalidNumberFormatOptions from '../rules/no-invalid-number-format-options.js';
import noInvalidNumericValue from '../rules/no-invalid-numeric-value.js';
import noInvalidPageHeaderSlot from '../rules/no-invalid-page-header-slot.js';
import noInvalidParentElements from '../rules/no-invalid-parent-elements.js';
import noInvalidSlottedElements from '../rules/no-invalid-slotted-elements.js';
import noInvalidVirtualList from '../rules/no-invalid-virtual-list.js';
import noMisprefixedTags from '../rules/no-misprefixed-tags.js';
import noMissingControlLabel from '../rules/no-missing-control-label.js';
import noMissingGapSpace from '../rules/no-missing-gap-space.js';
import noMissingIconName from '../rules/no-missing-icon-name.js';
import noMissingPopoverTrigger from '../rules/no-missing-popover-trigger.js';
import noMissingSlottedElements from '../rules/no-missing-slotted-elements.js';
import noMultiplePageElements from '../rules/no-multiple-page-elements.js';
import noNestedContainerTypes from '../rules/no-nested-container-types.js';
import noNestedInteractiveElements from '../rules/no-nested-interactive-elements.js';
import noRestrictedAttributes from '../rules/no-restricted-attributes.js';
import noRestrictedContainerFull from '../rules/no-restricted-container-full.js';
import noRestrictedPageSizing from '../rules/no-restricted-page-sizing.js';
import noSlottedPopovers from '../rules/no-slotted-popovers.js';
import noTailwindClasses from '../rules/no-tailwind-classes.js';
import noUnexpectedAttributeValue from '../rules/no-unexpected-attribute-value.js';
import noUnexpectedGlobalAttributeValue from '../rules/no-unexpected-global-attribute-value.js';
import noUnexpectedInputType from '../rules/no-unexpected-input-type.js';
import noUnexpectedSlotValue from '../rules/no-unexpected-slot-value.js';
import noUnexpectedStyleCustomization from '../rules/no-unexpected-style-customization.js';
import noUnknownCssVariable from '../rules/no-unknown-css-variable.js';
import noUnknownTags from '../rules/no-unknown-tags.js';
import noUnstyledTypography from '../rules/no-unstyled-typography.js';
import preferAriaLabelInCompactContainers from '../rules/prefer-aria-label-in-compact-containers.js';
import { elementsIgnorePatterns } from './ignores.js';

const source = ['src/**/*.html', 'src/**/*.js', 'src/**/*.md', 'src/**/*.ts', 'src/**/*.tsx'];

const ignores = [...elementsIgnorePatterns, 'src/**/*.snippets.html'];

export const elementsHtmlConfig: Linter.Config = {
  files: [...source],
  ignores,
  languageOptions: {
    parser: htmlParser,
    parserOptions: {
      frontmatter: true
    }
  },
  plugins: {
    '@nvidia-elements/lint': {
      rules: {
        'no-complex-popovers': noComplexPopovers,
        'no-deprecated-tags': noDeprecatedTags,
        'no-deprecated-attributes': noDeprecatedAttributes,
        'no-deprecated-icon-names': noDeprecatedIconNames,
        'no-deprecated-popover-attributes': noDeprecatedPopoverAttributes,
        'no-deprecated-css-variable': noDeprecatedCssVariable,
        'no-deprecated-global-attribute-value': noDeprecatedGlobalAttributeValue,
        'no-deprecated-global-attributes': noDeprecatedGlobalAttributes,
        'no-deprecated-slots': noDeprecatedSlots,
        'no-excessive-primary-actions': noExcessivePrimaryActions,
        'no-excessive-popover-instances': noExcessivePopoverInstances,
        'no-multiple-page-elements': noMultiplePageElements,
        'no-missing-slotted-elements': noMissingSlottedElements,
        'no-missing-control-label': noMissingControlLabel,
        'no-missing-icon-name': noMissingIconName,
        'no-missing-popover-trigger': noMissingPopoverTrigger,
        'no-misprefixed-tags': noMisprefixedTags,
        'no-restricted-attributes': noRestrictedAttributes,
        'no-restricted-container-full': noRestrictedContainerFull,
        'no-restricted-page-sizing': noRestrictedPageSizing,
        'no-slotted-popovers': noSlottedPopovers,
        'no-unexpected-global-attribute-value': noUnexpectedGlobalAttributeValue,
        'no-unexpected-style-customization': noUnexpectedStyleCustomization,
        'no-unexpected-slot-value': noUnexpectedSlotValue,
        'no-unknown-tags': noUnknownTags,
        'no-unexpected-attribute-value': noUnexpectedAttributeValue,
        'no-unexpected-input-type': noUnexpectedInputType,
        'no-invalid-event-listeners': noInvalidEventListeners,
        'no-invalid-date-value': noInvalidDateValue,
        'no-invalid-date-format-options': noInvalidDateFormatOptions,
        'no-invalid-invoker-triggers': noInvalidInvokerTriggers,
        'no-invalid-numeric-value': noInvalidNumericValue,
        'no-invalid-number-format-options': noInvalidNumberFormatOptions,
        'no-invalid-page-header-slot': noInvalidPageHeaderSlot,
        'no-invalid-parent-elements': noInvalidParentElements,
        'no-invalid-slotted-elements': noInvalidSlottedElements,
        'no-invalid-virtual-list': noInvalidVirtualList,
        'no-invalid-meter-group': noInvalidMeterGroup,
        'no-nested-interactive-elements': noNestedInteractiveElements,
        'no-missing-gap-space': noMissingGapSpace,
        'no-unknown-css-variable': noUnknownCssVariable,
        'no-nested-container-types': noNestedContainerTypes,
        'no-unstyled-typography': noUnstyledTypography,
        'no-tailwind-classes': noTailwindClasses,
        'prefer-aria-label-in-compact-containers': preferAriaLabelInCompactContainers
      }
    }
  },
  rules: {
    '@nvidia-elements/lint/no-complex-popovers': ['error'],
    '@nvidia-elements/lint/no-deprecated-tags': ['error'],
    '@nvidia-elements/lint/no-deprecated-attributes': ['error'],
    '@nvidia-elements/lint/no-deprecated-icon-names': ['error'],
    '@nvidia-elements/lint/no-deprecated-popover-attributes': ['error'],
    '@nvidia-elements/lint/no-deprecated-css-variable': ['error'],
    '@nvidia-elements/lint/no-deprecated-global-attribute-value': ['error'],
    '@nvidia-elements/lint/no-deprecated-global-attributes': ['error'],
    '@nvidia-elements/lint/no-deprecated-slots': ['error'],
    '@nvidia-elements/lint/no-excessive-primary-actions': ['error'],
    '@nvidia-elements/lint/no-excessive-popover-instances': ['warn'],
    '@nvidia-elements/lint/no-multiple-page-elements': ['error'],
    '@nvidia-elements/lint/no-missing-slotted-elements': ['error'],
    '@nvidia-elements/lint/no-missing-control-label': ['error'],
    '@nvidia-elements/lint/no-missing-icon-name': ['error'],
    '@nvidia-elements/lint/no-missing-popover-trigger': ['error'],
    '@nvidia-elements/lint/no-misprefixed-tags': ['error'],
    '@nvidia-elements/lint/no-restricted-attributes': ['error'],
    '@nvidia-elements/lint/no-restricted-container-full': ['error'],
    '@nvidia-elements/lint/no-restricted-page-sizing': ['error'],
    '@nvidia-elements/lint/no-slotted-popovers': ['error'],
    '@nvidia-elements/lint/no-unexpected-global-attribute-value': ['error'],
    '@nvidia-elements/lint/no-unexpected-slot-value': ['error'],
    '@nvidia-elements/lint/no-unknown-tags': ['error'],
    '@nvidia-elements/lint/no-unexpected-attribute-value': ['error'],
    '@nvidia-elements/lint/no-unexpected-input-type': ['error'],
    '@nvidia-elements/lint/no-invalid-event-listeners': ['error'],
    '@nvidia-elements/lint/no-invalid-date-value': ['error'],
    '@nvidia-elements/lint/no-invalid-date-format-options': ['error'],
    '@nvidia-elements/lint/no-invalid-invoker-triggers': ['error'],
    '@nvidia-elements/lint/no-invalid-numeric-value': ['error'],
    '@nvidia-elements/lint/no-invalid-number-format-options': ['error'],
    '@nvidia-elements/lint/no-invalid-page-header-slot': ['error'],
    '@nvidia-elements/lint/no-invalid-parent-elements': ['error'],
    '@nvidia-elements/lint/no-invalid-slotted-elements': ['error'],
    '@nvidia-elements/lint/no-invalid-virtual-list': ['error'],
    '@nvidia-elements/lint/no-invalid-meter-group': ['error'],
    '@nvidia-elements/lint/no-nested-interactive-elements': ['error'],
    '@nvidia-elements/lint/no-unknown-css-variable': ['error'],
    '@nvidia-elements/lint/no-nested-container-types': ['error'],
    '@nvidia-elements/lint/no-unstyled-typography': ['error'],
    '@nvidia-elements/lint/no-tailwind-classes': ['warn', { strict: true }],
    '@nvidia-elements/lint/prefer-aria-label-in-compact-containers': ['error'],
    '@nvidia-elements/lint/no-missing-gap-space': ['error'],
    '@nvidia-elements/lint/no-unexpected-style-customization': ['off']
  }
};
