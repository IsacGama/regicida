// Run after npm ci with the official standalone Node.js distribution for the
// target platform. Never package npm, the build machine's PATH or node_modules.
import { execFileSync } from 'node:child_process';
import {
  chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync,
  realpathSync, statSync, writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const output = process.argv[2];
if (!output || process.argv.length !== 3 || !statSync(output).isDirectory()) {
  throw new Error('Uso: node native/Tools/runtime.mjs <pasta do pacote>');
}
const read = file => readFileSync(file, 'utf8');
const shared = Object.entries(process.config.variables).filter(([name, value]) =>
  name.startsWith('node_shared') && [true, 'true', 1, '1'].includes(value));
if (process.release.name !== 'node' || !/^24\.\d+\.\d+$/.test(process.versions.node) ||
    !['linux', 'win32'].includes(process.platform) || process.arch !== 'x64' || shared.length) {
  throw new Error('Use o Node.js 24 x64 oficial para Linux ou Windows, sem bibliotecas externas do Node.');
}

// The setup-node tool cache and version managers preserve the archive layout:
// <root>/bin/node on Linux and <root>/node.exe on Windows.
const source = realpathSync(process.execPath);
const bin = dirname(source);
const nodeLicense = process.env.NODE_LICENSE_FILE || [
  join(bin, 'LICENSE'), join(bin, '..', 'LICENSE'), join(bin, '..', 'share/doc/node/LICENSE'),
].find(path => existsSync(path) && read(path).includes('Copyright Node.js contributors'));
if (!nodeLicense || !read(nodeLicense).includes('Copyright Node.js contributors')) {
  throw new Error(`Defina NODE_LICENSE_FILE com o arquivo LICENSE da distribuição oficial Node.js ${process.version}.`);
}

function licenseText(folder) {
  const files = readdirSync(folder).filter(name => /^(licen[cs]e|copying|notice)(\.(txt|md))?$/i.test(name));
  if (files.some(name => !/^notice/i.test(name))) {
    return files.sort().map(name => read(join(folder, name)).trim()).join('\n\n');
  }
  // cookie-signature@1.0.7 distributes its MIT license in Readme.md only.
  const readme = readdirSync(folder).find(name => /^readme\.md$/i.test(name));
  if (readme) return read(join(folder, readme)).match(/^## License\s+([\s\S]+)/im)?.[1].trim();
}

const { packages } = JSON.parse(read(join(root, 'package-lock.json')));
const notices = new Map();
for (const [path, entry] of Object.entries(packages)) {
  if (!path.includes('node_modules/') || entry.dev || entry.link) continue;
  const folder = join(root, path);
  const pkg = JSON.parse(read(join(folder, 'package.json')));
  if (entry.version !== pkg.version) throw new Error(`Execute npm ci para atualizar ${path}.`);
  const key = `${pkg.name}@${pkg.version}`;
  if (notices.has(key)) continue;
  const body = licenseText(folder);
  if (!body) throw new Error(`Licença ausente para ${key}.`);
  notices.set(key, body);
}
if (!notices.size) throw new Error('Nenhuma dependência de produção encontrada no package-lock.json.');
const sections = [
  `Regicida · Licenças de terceiros\nNode.js ${process.version} · Consulte runtime/LICENSE.`,
  ...['Cinzel', 'Lato'].map(font => `${font}\n\n${read(join(root, 'native/assets/fonts', font + '-OFL.txt')).trim()}`),
  ...[...notices.keys()].sort().map(key => `${key}\n\n${notices.get(key)}`),
];
const runtime = resolve(output, 'runtime');
const executable = join(runtime, process.platform === 'win32' ? 'node.exe' : 'node');
mkdirSync(runtime, { recursive: true });
copyFileSync(source, executable);
if (process.platform === 'linux') chmodSync(executable, 0o755);
const version = execFileSync(executable, ['--version'], { cwd: runtime, windowsHide: true, encoding: 'utf8' });
if (version.trim() !== process.version) throw new Error('Versão inesperada do Node.js empacotado.');
copyFileSync(nodeLicense, join(runtime, 'LICENSE'));
writeFileSync(join(output, 'Licencas.txt'), sections.join('\n\n' + '-'.repeat(72) + '\n\n') + '\n');
console.log(`Node.js ${process.version} para ${process.platform}-x64 e licenças de ${notices.size} pacotes.`);
