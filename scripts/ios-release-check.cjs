const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');

function parts(value) {
  if (!/^\d+(\.\d+){0,2}$/.test(value)) throw new Error('Expected a numeric release version');
  return [...value.split('.').map(Number), 0, 0].slice(0, 3);
}

function check(version, approved, sdk) {
  const previous = parts(approved);
  const change = parts(version)
    .map((n, i) => n - previous[i])
    .find((n) => n !== 0);
  if (!change || change < 0) throw new Error(`iOS version must be newer than ${approved}`);
  if (parts(sdk)[0] < 27) throw new Error('Use an EAS image with iOS SDK 27 or later');
}

if (
  process.env.EAS_BUILD_PLATFORM === 'ios' &&
  ['production', 'testflight'].includes(process.env.EAS_BUILD_PROFILE)
) {
  // EAS pre-install runs before JS dependencies are installed. Check the literal Expo version.
  const version = readFileSync('app.config.js', 'utf8').match(
    /^\s*version:\s*['"]([^'"]+)['"]/m,
  )?.[1];
  const sdk = execFileSync('xcrun', ['--sdk', 'iphoneos', '--show-sdk-version'], {
    encoding: 'utf8',
  }).trim();
  // Update the floor after approval, including versions not yet visible on the public store.
  check(version, '3.3.0', sdk);
  if (process.env.IOS_LAST_APPROVED_VERSION)
    check(version, process.env.IOS_LAST_APPROVED_VERSION, sdk);
  console.log(`iOS release ${version}, SDK ${sdk}`);
}
module.exports = { check };
