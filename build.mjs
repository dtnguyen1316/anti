import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, 'dist');
const distFile = path.join(outDir, 'index.html');
const rootFile = path.join(__dirname, 'index.html');

function collectModules(entryRel) {
  const visited = new Set();
  const order = [];

  function walk(rel) {
    const normRel = rel.replace(/\\/g, '/');
    if (visited.has(normRel)) return;
    visited.add(normRel);
    const full = path.join(__dirname, normRel);
    const src = fs.readFileSync(full, 'utf8');
    const dir = path.posix.dirname(normRel);
    const importRe = /^\s*import\s+\{[^}]+\}\s+from\s+['"]([^'"]+)['"]\s*;?/gm;
    let m;
    while ((m = importRe.exec(src)) !== null) {
      const target = path.posix.normalize(path.posix.join(dir, m[1]));
      walk(target);
    }
    order.push({ id: normRel, src });
  }

  walk(entryRel);
  return order;
}

function transformModule(id, src) {
  const dir = path.posix.dirname(id);
  const exportedNames = [];

  let code = src.replace(
    /^\s*import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"]\s*;?/gm,
    (_, specs, relTarget) => {
      const target = path.posix.normalize(path.posix.join(dir, relTarget));
      const mappedSpecs = specs.replace(/\b(\w+)\s+as\s+(\w+)\b/g, '$1: $2');
      return `const {${mappedSpecs}} = __require(${JSON.stringify(target)});`;
    }
  );

  code = code.replace(/^export\s+(async\s+)?function\s+(\w+)\s*\(/gm, (_, asyncKw = '', name) => {
    exportedNames.push(name);
    return `${asyncKw}function ${name}(`;
  });

  code = code.replace(/^export\s+class\s+(\w+)\b/gm, (_, name) => {
    exportedNames.push(name);
    return `class ${name}`;
  });

  code = code.replace(/^export\s+(const|let)\s+(\w+)\s*=/gm, (_, decl, name) => {
    exportedNames.push(name);
    return `${decl} ${name} =`;
  });

  const exportLines = exportedNames.map((n) => `exports.${n} = ${n};`).join('\n');
  return `__modules[${JSON.stringify(id)}] = function(exports, __require) {\n${code}\n${exportLines}\n};`;
}

function build() {
  const templatePath = fs.existsSync(path.join(__dirname, 'template.html'))
    ? path.join(__dirname, 'template.html')
    : rootFile;
  const html = fs.readFileSync(templatePath, 'utf8');
  const css = fs.readFileSync(path.join(__dirname, 'css', 'styles.css'), 'utf8');
  const modules = collectModules('js/app.js');

  const bundledModules = modules.map((m) => transformModule(m.id, m.src)).join('\n\n');
  const runtime = `
(function() {
  const __modules = {};
  const __cache = {};
  function __require(id) {
    if (__cache[id]) return __cache[id].exports;
    const mod = (__cache[id] = { exports: {} });
    if (!__modules[id]) throw new Error('Missing module: ' + id);
    __modules[id](mod.exports, __require);
    return mod.exports;
  }

${bundledModules}

  __require('js/app.js');
})();
`;

  const safeJs = runtime.replace(/<\/script>/gi, '<\\/script>');
  const safeCss = css.replace(/<\/style>/gi, '<\\/style>');

  const outHtml = html
    .replace(/<link\s+rel="stylesheet"\s+href="\.\/css\/styles\.css"\s*\/?>/i, `<style>\n${safeCss}\n</style>`)
    .replace(/<script\s+type="module"\s+src="\.\/js\/app\.js"\s*><\/script>/i, () => `<script>\n${safeJs}\n</script>`);

  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(distFile, outHtml, 'utf8');
  fs.writeFileSync(rootFile, outHtml, 'utf8');

  const sizeKB = (Buffer.byteLength(outHtml, 'utf8') / 1024).toFixed(1);
  console.log(`Built ${distFile} and ${rootFile} (${sizeKB} KB, ${modules.length} modules bundled)`);
}

build();
