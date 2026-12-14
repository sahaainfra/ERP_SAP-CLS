import { existsSync, globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parse, VisitorKeys } from 'espree';
import { pageCode, registeredPages } from '../e2e/pages.js';

const prompts = {
  eng: 15, iam: 16, admin: 16, core: 17, msg: 17, pol: 17, fin: 18, close: 19, pay: 19,
  proc: 20, ctr: 20, inv: 21, rmc: 21, mdm: 22, bill: 23, bud: 23, proj: 24, plan: 24,
  site: 25, portal: 25, hse: 26, qa: 27, plant: 27, engg: 28, est: 28, bd: 29, bi: 29,
  ui: 30, ai: 30, tst: 30,
};
const pages = registeredPages();
const specs = new Map(pages.map(({ route }) => [route, new Set()]));
const hrHalf = Math.ceil(pages.filter((page) => page.module === 'hr').length / 2);

function walk(node, visit, owner) {
  if (!node?.type) return;
  if (node.type === 'FunctionDeclaration') owner = node;
  if (node.type === 'VariableDeclarator' && node.init?.params) owner = { ...node.init, id: node.id };
  visit(node, owner);
  for (const key of VisitorKeys[node.type]) {
    const child = node[key];
    if (Array.isArray(child)) child.forEach((item) => walk(item, visit, owner));
    else walk(child, visit, owner);
  }
}

function indexSpec(file) {
  const source = readFileSync(file, 'utf8');
  if (!source.includes('.goto') && !source.includes('-helpers.js')) return;
  const tree = parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
  const calls = [];
  const values = new Map();
  const openHelpers = new Set();
  const loopValues = new Map();
  walk(tree, (node, owner) => {
    // Both shared open helpers navigate to their sixth argument.
    if (node.type === 'ImportDeclaration' && ['./hse-helpers.js', './cls-page-helpers.js'].includes(node.source.value)) {
      for (const binding of node.specifiers) {
        if (binding.imported?.name === 'open') openHelpers.add(binding.local.name);
      }
    }
    if (node.type === 'ForOfStatement' && node.right.type === 'ArrayExpression') {
      const pattern = node.left.declarations?.[0].id;
      if (pattern?.name) loopValues.set(pattern.name, node.right.elements);
      if (pattern?.type === 'ArrayPattern') {
        pattern.elements.forEach((item, index) => {
          if (item?.name) loopValues.set(item.name, node.right.elements.map((row) => row.elements?.[index]));
        });
      }
    }
    if (node.type === 'CallExpression') calls.push({ node, owner });
    if (node.type === 'VariableDeclarator' && node.id.name && node.init) {
      values.set(node.id.name, node.init);
    }
  });

  // Follow common helpers such as open(browser, ..., path) to their call sites.
  function record(expr, owner, depth = 0) {
    if (!expr || depth > 6) return;
    const follow = (value) => record(value, owner, depth + 1);
    if (expr.type === 'Identifier') {
      const index = owner?.params.findIndex((p) => p.name === expr.name);
      if (index >= 0) {
        for (const call of calls) {
          if (call.node.callee.name === owner.id.name) record(call.node.arguments[index], call.owner, depth + 1);
        }
      } else if (loopValues.has(expr.name)) loopValues.get(expr.name).forEach(follow);
      else follow(values.get(expr.name));
      return;
    }
    if (expr.type === 'ConditionalExpression') {
      follow(expr.consequent);
      follow(expr.alternate);
      return;
    }
    if (expr.type === 'BinaryExpression' && expr.operator === '+') {
      if (typeof expr.left.value === 'string' && loopValues.has(expr.right.name)) {
        for (const item of loopValues.get(expr.right.name)) {
          if (typeof item?.value === 'string') follow({ value: expr.left.value + item.value });
        }
      } else follow(expr.left);
      return;
    }
    if (expr.type === 'TemplateLiteral' && !expr.quasis[0].value.cooked && /^[?#]/.test(expr.quasis[1]?.value.cooked)) {
      return follow(expr.expressions[0]);
    }
    if (expr.type === 'MemberExpression' && expr.property.name === 'route' && /(?:registeredPages|allRegisteredPages)\(/.test(source)) {
      for (const { route, onboardingOnly } of pages) {
        if (onboardingOnly) continue;
        if (file === 'e2e/a0-visual.spec.js') {
          const slug = pageCode(route).replace(/[^A-Za-z0-9-]/g, '-');
          if (!existsSync(`${file}-snapshots/${slug}-light-1280-desktop-linux.png`)) continue;
        }
        specs.get(route).add(file);
      }
      return;
    }
    const url = expr.type === 'TemplateLiteral' ? expr.quasis[0].value.cooked : expr.value;
    if (typeof url !== 'string') return;
    const route = url.replace(/^https?:\/\/[^/]+/, '').split(/[?#]/)[0];
    specs.get(route)?.add(file);
  }
  for (const { node, owner } of calls) {
    if (openHelpers.has(node.callee.name)) record(node.arguments[5], owner);
    if (node.callee.property?.name === 'goto') record(node.arguments[0], owner);
  }
}

for (const file of globSync('e2e/**/*.spec.js').sort()) indexSpec(file);
const lines = [
  '# UI coverage', '',
  'Static navigation references include direct goto calls, navigation helpers and registry sweeps. Runtime-only URLs may be absent.',
  '', '| module | route | prompt | specs | done |', '| --- | --- | --- | --- | --- |',
];
let hrIndex = 0;
for (const { module, route } of pages) {
  const prompt = module === 'hr' ? (hrIndex++ < hrHalf ? 13 : 14) : prompts[module];
  if (!prompt) throw new Error(`Missing prompt for ${module}`);
  lines.push(`| ${module} | ${route} | ${prompt} | ${[...specs.get(route)].join(', ')} | |`);
}
mkdirSync('reports', { recursive: true });
writeFileSync('reports/ui-coverage.md', lines.join('\n') + '\n');
console.log(`Total: ${pages.length} registered routes. See reports/ui-coverage.md`);
