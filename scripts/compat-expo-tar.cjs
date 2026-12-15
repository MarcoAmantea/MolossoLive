// Expo SDK 54 passes tar.extract() as the destination of a Node pipeline.
// tar 8 consumes an input iterable instead. Keep Expo's hashing, filters and
// path transforms intact. Recheck this adapter when upgrading Expo CLI.
const { readFileSync, writeFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { dirname, join } = require('node:path');

const fromExpo = createRequire(require.resolve('expo/package.json'));
const cli = fromExpo.resolve('@expo/cli/package.json');
const fromCli = createRequire(cli);
if (fromCli('tar/package.json').version.startsWith('8.') &&
    fromCli(cli).version.startsWith('54.')) {
  const file = join(dirname(cli), 'build', 'src', 'utils', 'npm.js');
  const source = readFileSync(file, 'utf8');
  const oldCall = 'await pipeline(stream, transformStream, (0, _tar().extract)({';
  const newCall = 'await pipeline(stream, transformStream, async input => (0, _tar().extract)({ input,';
  if (!source.includes(newCall)) {
    if (source.split(oldCall).length !== 2) {
      throw new Error('Expo CLI è cambiata. Verificare la compatibilità con tar 8 prima del prebuild.');
    }
    writeFileSync(file, source.replace(oldCall, newCall));
  }
}
