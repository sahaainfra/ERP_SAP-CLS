import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';

const client = fileURLToPath(new URL('../src/client/', import.meta.url));

// CSS custom properties cannot be used in media query conditions. Keep the sm, lg
// and xl thresholds here, with an exclusive upper edge for phone and tablet.
const allowed = /\(\s*(?:(?:min-width\s*:|width\s*>=)\s*(?:600|1200|1600)px|(?:max-width\s*:|width\s*<=)\s*(?:599|1199)\.98px)\s*\)/gi;

export function widthViolations(css, file) {
  const errors = [];
  postcss.parse(css, { from: file }).walkAtRules(/^media$/i, (rule) => {
    // Removing whole valid conditions also catches extra widths in a query list,
    // reversed ranges and conditions hidden behind another media feature.
    if (/\bwidth\b/i.test(rule.params.replace(allowed, ''))) {
      errors.push(`${file}:${rule.source.start.line} @media ${rule.params}`);
    }
  });
  return errors;
}

export function checkSharedWidths() {
  return readdirSync(client, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.css') && !name.startsWith('modules' + sep))
    .flatMap((name) => {
      const file = join(client, name);
      return widthViolations(readFileSync(file, 'utf8'), relative(process.cwd(), file));
    });
}
