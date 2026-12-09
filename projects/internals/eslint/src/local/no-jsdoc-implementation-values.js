const decimal = /[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?/.source;
const cssUnit = [
  /px|cm|mm|in|pt|pc|q|r?(?:em|ex|ch|cap|ic|lh)/.source,
  /[sld]?v(?:w|h|i|b|min|max)|cq(?:w|h|i|b|min|max)/.source,
  /deg|grad|rad|turn|ms|s|hz|khz|dpi|dpcm|dppx|fr/.source
].join('|');
const defaultLiteral = [
  /\x60[^\x60\r\n]+\x60|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'/.source,
  /\[[^\]\r\n]*\]|\{[^}\r\n]*\}/.source,
  /0(?:x[\da-f]+|b[01]+|o[0-7]+)n?/.source,
  decimal + '[%n]?',
  /(?:true|false|null|undefined|NaN|Infinity|auto|stretch|transparent|none|initial|inherit|unset|(?:min|max|fit)-content)\b/
    .source
].join('|');

const valuePatterns = [
  new RegExp(String.raw`(?<![\w./#])(?<value>${decimal}(?:${cssUnit}))(?![\w/])`, 'dgiu'),
  /(?<![\w/#])(?<value>#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3}))(?![\w/-])/dgiu,
  /\b(?<value>(?:rgba?|hsla?|hwb|(?:ok)?l(?:ab|ch))\([ \t]*[+-]?(?:\d|\.\d)[^()\r\n]*\))/dgiu,
  new RegExp(
    String.raw`\bdefault(?:s| value)?(?:\s+(?:to|is)\s+|\s*[:=]\s*)(?<value>${defaultLiteral})(?![\w%-]|\.\d)`,
    'dgiu'
  ),
  /^[ \t]*@default(?:Value)?[ \t]+(?<value>\S[^\r\n]*?)(?=[ \t]*\r?$)/dgimu,
  /^[ \t]*@(?:param|arg|argument|property|prop)[ \t]+(?:\{[^\r\n]*\}[ \t]+)?\[[^\s\]=]+[ \t]*=[ \t]*(?<value>[^\r\n]+?)\](?=[ \t]|\r?$)/dgmu
];

function blank(text) {
  return text.replace(/[^\r\n]/g, ' ');
}

function getProse(text) {
  let fence;
  let example = false;
  // Preserve source offsets while masking delimiters, examples, and link destinations.
  return text
    .replace(/^\/\*\*|\*\/$|^[ \t]*\*(?!\/)/gmu, blank)
    .replace(/^[^\r\n]+/gmu, line => {
      const marker = /^[ \t]*(\x60{3,}|~{3,})/u.exec(line)?.[1];
      if (fence) {
        if (marker?.startsWith(fence) && line.trim() === marker) fence = undefined;
        return blank(line);
      }
      if (marker) {
        fence = marker;
        return blank(line);
      }
      const tag = /^[ \t]*@([\w-]+)/u.exec(line)?.[1];
      if (tag) example = tag === 'example';
      return example ? blank(line) : line;
    })
    .replace(/\{@(?:link|linkcode|linkplain)\s+[^}\r\n]*\}|https?:\/\/[^\s<>)\x60]+|(?<=\]\()[^)\r\n]+/gu, blank);
}

function reportImplementationValues(context, comment) {
  const { sourceCode } = context;
  const prose = getProse(sourceCode.getText(comment));
  const ranges = valuePatterns
    .flatMap(pattern => Array.from(prose.matchAll(pattern), match => match.indices.groups.value))
    .sort(([startA, endA], [startB, endB]) => startA - startB || endB - endA);
  let previousEnd = 0;
  for (const [start, end] of ranges) {
    if (start < previousEnd) continue;
    previousEnd = end;
    context.report({
      loc: {
        start: sourceCode.getLocFromIndex(comment.range[0] + start),
        end: sourceCode.getLocFromIndex(comment.range[0] + end)
      },
      messageId: 'implementation-value',
      data: { value: prose.slice(start, end) }
    });
  }
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'suggestion',
    docs: { description: 'Disallows hardcoded CSS values and duplicated defaults in JSDoc prose.' },
    schema: [],
    messages: {
      'implementation-value':
        'Remove the implementation value "{{value}}" from JSDoc. Describe the API behavior or UX intent instead.'
    }
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (comment.type === 'Block' && comment.value.startsWith('*') && !comment.value.startsWith('**')) {
            reportImplementationValues(context, comment);
          }
        }
      }
    };
  }
};
