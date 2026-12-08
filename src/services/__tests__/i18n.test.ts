import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';
import { setCurrentLanguage, translate } from '../i18n';

const root = process.cwd();
const load = (lang: string) => JSON.parse(readFileSync(join(root, 'src/translations', `${lang}.json`), 'utf8'));

function flatten(node: object, prefix = '', out = new Map<string, string>()) {
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object') flatten(value, path, out);
    else out.set(path, String(value));
  }
  return out;
}

const es = flatten(load('es'));
const en = flatten(load('en'));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return ['__tests__', 'demo', 'translations'].includes(entry.name) ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function visit(path: string, check: (node: ts.Node, source: ts.SourceFile) => void) {
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const walk = (node: ts.Node) => {
    check(node, source);
    ts.forEachChild(node, walk);
  };
  walk(source);
}

const files = [...sourceFiles(join(root, 'src')), join(root, 'App.tsx')];
const name = (path: string) => relative(root, path).split(sep).join('/');

test('es y en tienen las mismas claves, sin textos vacíos y con las mismas variables', () => {
  assert.deepEqual([...es.keys()].sort(), [...en.keys()].sort());
  const variables = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [key, value] of es) {
    assert.ok(value && en.get(key), `texto vacío: ${key}`);
    assert.equal(variables(en.get(key)!), variables(value), `variables distintas: ${key}`);
  }
});

test('toda clave pedida con t() o translate() existe', () => {
  const missing: string[] = [];
  for (const file of files) {
    visit(file, (node) => {
      if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return;
      if (node.expression.text !== 't' && node.expression.text !== 'translate') return;
      const [key] = node.arguments;
      if (key && ts.isStringLiteralLike(key) && !es.has(key.text)) missing.push(`${name(file)}: ${key.text}`);
    });
  }
  assert.deepEqual(missing, []);
});

// Red de seguridad, no exhaustiva: detecta texto en español (tildes, ñ, ¿¡) escrito en el código.
test('no hay texto en español fijo fuera de las traducciones', () => {
  // Contenido bilingüe propio, nombres internos del menú (se traducen al pintar) y avisos de desarrollo.
  const allowed = [
    'src/features/settings/content/legal.ts',
    'src/navigation/appStructure.ts',
    'src/components/navigation/HamburgerMenu.tsx',
    'src/components/brand/BrandLogo.tsx',
    'src/services/firebaseApp.ts',
    'src/services/supabaseTransport.ts',
    'src/features/map/utils/eta.ts',
  ];
  const found: string[] = [];
  for (const file of files.filter((path) => !allowed.includes(name(path)))) {
    visit(file, (node, source) => {
      const isText = ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node);
      if (!isText || !/[¿¡áéíóúñÁÉÍÓÚÑ]/.test(node.text)) return;
      for (let parent: ts.Node | undefined = node.parent; parent; parent = parent.parent) {
        if (ts.isCallExpression(parent) && /^(console|logger)\./.test(parent.expression.getText(source))) return;
        if (ts.isNewExpression(parent) && /useAuth|useFavorites|useSettings|Provider/.test(parent.getText(source))) return;
      }
      found.push(`${name(file)}: ${node.text.trim().slice(0, 60)}`);
    });
  }
  assert.deepEqual(found, []);
});

test('translate usa el idioma activo y sustituye las variables', () => {
  setCurrentLanguage('en');
  assert.equal(translate('system.getOffAt', { stop: 'Dolega' }), 'get off at Dolega.');
  setCurrentLanguage('es');
  assert.equal(translate('system.getOffAt', { stop: 'Dolega' }), 'bájate en Dolega.');
});
