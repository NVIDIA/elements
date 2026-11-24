export function attachInternals(element: HTMLElement & { _internals?: ElementInternals }) {
  if (element._internals === undefined) {
    element._internals = element.attachInternals();
  }
}

const interactiveElementSelector =
  'a[href],button,input,select,textarea,[contenteditable]:not([contenteditable="false"]),[tabindex],[role="button"],[role="checkbox"],[role="combobox"],[role="textbox"]';

export function isInteractiveElement(target: EventTarget): boolean {
  return (
    target instanceof Element &&
    (target.matches(interactiveElementSelector) ||
      (target.constructor as typeof HTMLElement & { formAssociated?: boolean }).formAssociated === true)
  );
}
