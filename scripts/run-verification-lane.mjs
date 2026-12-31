import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync, execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const PRIVATE_TEST_FILES = ['tests/audits/kitSourceDifferential.test.ts', 'tests/audits/kitSourceReaderReplacement.test.ts'];
export function publicExecutionScope(args) {
  for (let index = 0; index < args.length; index++) {
    if (['--reporter', '--outputFile', '--maxWorkers', '--minWorkers'].includes(args[index]) && args[index + 1]) { index++; continue; }
    if (/^--(?:reporter|outputFile|maxWorkers|minWorkers)=.+/.test(args[index]) || ['--no-cache', '--no-file-parallelism'].includes(args[index])) continue;
    return 'focused'; // Unknown options can filter or shard tests; fail closed.
  }
  return 'full';
}
// The ordinary public test script can run focused controls without private
// producer artifacts. Formal current collection requires every one of these
// inputs before the native listing can silently omit a conditional control.
export function requireCurrentPublicPrerequisites(authority, env) {
  const required = [
    ['LAB_R3_KIT_ARCHIVE', 'LAB_R3_INSTALLED_KIT'],
    ['LAB_B5_P1_R7B_KIT_ARCHIVE', 'LAB_B5_P1_R7B_KIT_ROOT'],
    ['LAB_R8_R6_R2_KIT_ARCHIVE', 'LAB_R8_R6_R2_KIT_PACKAGE'],
    ['LAB_SW123_P6_R8_PACKAGE_ROOT'],
    ['LAB_FACTS02_KIT_ARCHIVE', 'LAB_FACTS02_KIT_PACKAGE_ROOT'],
    ['LAB_FACTS03_LOCAL_ARCHIVE', 'LAB_FACTS03_LOCAL_PACKAGE_ROOT'],
    ['LAB_FACTS03_KIT_ARCHIVE', 'LAB_FACTS03_KIT_ROOT'],
    ['LAB_HISTORICAL_1_16_1_ARCHIVE', 'LAB_HISTORICAL_1_16_1_PACKAGE_ROOT'],
  ];
  const missing = required.filter(group => group.some(name => !env[name]?.trim()));
  if (missing.length) throw new Error('Missing current public prerequisites: ' + missing.map(group => group.join(' + ')).join('; '));
  if (env.LAB_FACTS03_LOCAL_PAIR !== '1') throw new Error('Current public requires LAB_FACTS03_LOCAL_PAIR=1');
  const root = fs.realpathSync(authority);
  const inputs = {};
  for (const name of required.flat()) {
    const input = env[name];
    if (!path.isAbsolute(input)) throw new Error(name + ' must identify an absolute project-owned path');
    const resolved = fs.realpathSync(input);
    const relative = path.relative(root, resolved);
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
      throw new Error(name + ' is outside the physical project root');
    }
    if (name.startsWith('LAB_FACTS02_') && path.relative(input, resolved) !== '') {
      throw new Error(name + ' must name the physical FACTS02 custody path');
    }
    const stat = fs.statSync(resolved);
    if (name.endsWith('_ARCHIVE') ? !stat.isFile() :
      !stat.isDirectory() || !fs.statSync(path.join(resolved, 'package.json'), { throwIfNoEntry: false })?.isFile()) {
      throw new Error(name + ' has the wrong archive or installed-package layout');
    }
    inputs[name] = resolved;
  }
  return inputs;
}
function inventoryError(reason, file = '') {
  const error = new Error('SOURCE_INVENTORY_ERROR: ' + reason + (file ? ' ' + JSON.stringify(file) : ''));
  error.code = 'SOURCE_INVENTORY_ERROR';
  return error;
}
export function sourceIdentity(root) {
  root = fs.realpathSync(root);
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', windowsHide: true }).split('\0').filter(Boolean).sort();
  const rows = files.map(file => {
    const absolute = path.resolve(root, file), relative = path.relative(root, absolute);
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative) || path.isAbsolute(file)) throw inventoryError('path escape', file);
    try {
      let current = root;
      const parts = relative.split(path.sep);
      for (const [index, part] of parts.entries()) {
        current = path.join(current, part);
        const stat = fs.lstatSync(current);
        if (stat.isSymbolicLink()) throw inventoryError('symbolic link or junction', file);
        if (index < parts.length - 1 ? !stat.isDirectory() : !stat.isFile()) throw inventoryError('unexpected directory or unsafe entry type', file);
      }
      return [file, createHash('sha256').update(fs.readFileSync(absolute)).digest('hex')];
    } catch (error) {
      if (error.code === 'SOURCE_INVENTORY_ERROR') throw error;
      throw inventoryError('cannot inspect entry (' + (error.code ?? 'unknown') + ')', file);
    }
  });
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex');
}
// Shared observation boundary: inventory failures are evidence, not uncaught fs errors.
export function observeSourceExecution(root, execute) {
  let before = null, after = null, result = { status: null }, inventoryDiagnostic = null;
  try { before = sourceIdentity(root); }
  catch (error) { inventoryDiagnostic = error.message; }
  if (!inventoryDiagnostic) {
    result = execute();
    try { after = sourceIdentity(root); }
    catch (error) { inventoryDiagnostic = error.message; }
  }
  return { before, after, result, inventoryDiagnostic };
}
export function ownedDirectory(root, directory) {
  const relative = path.relative(root, directory);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Verification output outside repository');
  let current = root;
  for (const component of relative.split(path.sep)) {
    current = path.join(current, component);
    if (fs.existsSync(current)) {
      const stat = fs.lstatSync(current);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Unsafe verification directory');
    } else fs.mkdirSync(current);
  }
  return fs.realpathSync(directory);
}
export function currentRuntimeDirectory(authority, fallbackRoot, directory, configured) {
  if (!configured) return ownedDirectory(fallbackRoot, directory);
  if (!path.isAbsolute(configured) || path.resolve(configured) !== configured ||
      !fs.statSync(configured, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error('Expected existing canonical project-owned runtime directory');
  }
  return ownedDirectory(authority, configured);
}
export function verificationOutputDirectory(authority, filename) {
  const directory = path.dirname(path.resolve(filename));
  if (![path.join(authority, '.my-dev-kit-workflow'), path.join(authority, '.my-dev-kit-context')].some(root => {
    const relative = path.relative(root, directory);
    return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
  })) throw new Error('Verification results must remain in private project-owned output roots');
  return ownedDirectory(authority, directory);
}
export function publicTemporaryRoot(root, platform = process.platform) {
  root = fs.realpathSync(root);
  const temp = ownedDirectory(root, path.join(root, '.my-dev-kit-workflow/t'));
  // tsx appends /tsx-<uid>/<pid>.pipe. Include worst-case numeric IDs
  // and the terminating NUL in sockaddr_un.sun_path.
  const ipc = path.join(temp, 'tsx-4294967295', '2147483647.pipe');
  const bound = platform === 'darwin' ? 104 : platform === 'linux' ? 108 : Infinity;
  if (Buffer.byteLength(ipc) + 1 > bound) throw new Error('Project path too long for tsx IPC; use a shorter physical checkout');
  return temp;
}

async function prepareHistoricalCiProducer(root, envFile) {
  const { QUALIFIED_PUBLISHED_KIT_1_16_1: profile } = await import('../src/audits/core/kitSourceProvider.ts');
  const { historicalPublishedKit } = await import('../tests/audits/historicalPublishedKit.ts');
  const directory = ownedDirectory(root, path.join(root, '.my-dev-kit-workflow/tools/ci-kit-1.16.1'));
  const manifest = path.join(directory, 'package.json');
  if (!fs.existsSync(manifest)) fs.writeFileSync(manifest, '{"private":true}\n', { flag: 'wx' });
  const npmArgs = args => {
    const npm = process.env.npm_execpath;
    if (!npm) throw new Error('Historical Kit setup requires an npm script environment');
    return execFileSync(process.execPath, [npm, ...args], { cwd: directory, encoding: 'utf8', windowsHide: true });
  };
  const metadata = JSON.parse(npmArgs([
    'pack', `${profile.packageName}@${profile.packageVersion}`, '--registry=https://registry.npmjs.org',
    '--ignore-scripts', '--json',
  ]));
  const packed = Array.isArray(metadata) ? metadata[0] : metadata[profile.packageName];
  const archive = path.join(directory, 'dailephd-my-dev-kit-1.16.1.tgz');
  if (packed?.filename !== path.basename(archive) || packed.integrity !== profile.archiveIntegrity ||
      createHash('sha256').update(fs.readFileSync(archive)).digest('hex') !== profile.archiveSha256) {
    throw new Error('Historical Kit 1.16.1 registry archive identity mismatch');
  }
  npmArgs(['install', '--prefix', directory, '--ignore-scripts', '--no-audit', '--no-fund', archive]);
  const values = {
    LAB_HISTORICAL_1_16_1_ARCHIVE: archive,
    LAB_HISTORICAL_1_16_1_PACKAGE_ROOT: path.join(directory, 'node_modules', profile.packageName),
  };
  Object.assign(process.env, values);
  historicalPublishedKit();
  fs.appendFileSync(envFile, Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n') + '\n');
}
export function runPublicTests(args = [], root = process.cwd()) {
  const command = [path.join(root, 'node_modules/vitest/vitest.mjs'), 'run', ...PRIVATE_TEST_FILES.flatMap(file => ['--exclude', file]), ...args];
  console.log('PUBLIC_LANE: current regression. Current-product acceptance also requires the SW-121 protected lane. Original historical private verification remains NOT_PASSED.');
  const { before, after, result, inventoryDiagnostic } = observeSourceExecution(root, () => {
    const temp = publicTemporaryRoot(root);
    ownedDirectory(root, path.join(root, '.my-dev-kit-context'));
    const env = { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp, TSX_DISABLE_CACHE: '1', LAB_VERIFICATION_LANE: 'public' };
    return spawnSync(process.execPath, command, { cwd: root, env, stdio: 'inherit', windowsHide: true });
  });
  const sourceUnchanged = before !== null && before === after;
  const passed = !inventoryDiagnostic && result.status === 0 && sourceUnchanged;
  if (inventoryDiagnostic) console.error(inventoryDiagnostic);
  const record = { schemaVersion: '1.0.0', lane: 'public', scope: publicExecutionScope(args), status: passed ? 'PASS' : 'FAIL', exitCode: passed ? 0 : (result.status || 1), childExitCode: result.status, inventoryDiagnostic, candidateSha: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', windowsHide: true }).trim(), sourceIdentity: before, sourceUnchanged, command: [process.execPath, ...command], excludedPrivateFiles: PRIVATE_TEST_FILES, privateLane: 'REQUIRED_SEPARATE_GATE', environment: { node: process.version, platform: process.platform, arch: process.arch }, timestamp: new Date().toISOString() };
  const output = process.env.LAB_PUBLIC_VERIFICATION_RESULT;
  if (output) {
    const common = path.resolve(root, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8', windowsHide: true }).trim());
    if (path.basename(common) !== '.git') throw new Error('Unrecognized Git ownership');
    verificationOutputDirectory(path.dirname(common), output);
    fs.writeFileSync(output, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' });
  }
  return passed ? 0 : 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (process.argv[2] === '--prepare-ci') {
    const root = fs.realpathSync(process.cwd()), temp = publicTemporaryRoot(root);
    const values = { TEMP: temp, TMP: temp, TMPDIR: temp, TSX_DISABLE_CACHE: '1', npm_config_cache: ownedDirectory(root, path.join(root, '.my-dev-kit-workflow/npm-cache')), npm_config_logs_dir: ownedDirectory(root, path.join(root, '.my-dev-kit-workflow/npm-logs')), PLAYWRIGHT_BROWSERS_PATH: ownedDirectory(root, path.join(root, '.my-dev-kit-workflow/browser-cache')) };
    ownedDirectory(root, path.join(root, '.my-dev-kit-context'));
    if (!process.env.GITHUB_ENV) throw new Error('CI environment output missing');
    fs.appendFileSync(process.env.GITHUB_ENV, Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n') + '\n');
    console.log('Public prerequisites use physical project-owned paths. Current protected verification and historical private provenance retain separate outcomes.');
  } else if (process.argv[2] === '--prepare-historical-ci') {
    if (!process.env.GITHUB_ENV) throw new Error('CI environment output missing');
    await prepareHistoricalCiProducer(fs.realpathSync(process.cwd()), process.env.GITHUB_ENV);
  } else {
    if (process.argv[2] !== 'public') throw new Error('Expected public verification lane');
    process.exitCode = runPublicTests(process.argv.slice(3));
  }
}
