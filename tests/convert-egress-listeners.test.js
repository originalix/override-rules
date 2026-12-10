const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const CONVERT_FILE = process.env.CONVERT_FILE || path.join(ROOT, 'convert.js');

function loadMain(args = {}) {
  const code = fs.readFileSync(CONVERT_FILE, 'utf8');
  const sandbox = { $arguments: args, console };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: path.basename(CONVERT_FILE) });
  return sandbox.main;
}

const proxies = [
  { name: 'VPS - 美国 🇺🇸', type: 'vless', server: 'vps.example', port: 443 },
  { name: '香港 01', type: 'ss', server: 'hk1.example', port: 443 },
  { name: '香港 01 IPLC', type: 'ss', server: 'hk1-iplc.example', port: 443 },
  { name: '香港 02', type: 'ss', server: 'hk2.example', port: 443 },
];

// Objects built inside the vm context have a different prototype; copy them out before deepEqual.
function listenersFor(args) {
  const config = loadMain(args)({ proxies: JSON.parse(JSON.stringify(proxies)) });
  return config.listeners === undefined ? undefined : JSON.parse(JSON.stringify(config.listeners));
}

function listener(port, proxy) {
  return { name: `egress-${port}`, type: 'mixed', listen: '127.0.0.1', port, proxy };
}

assert.equal(listenersFor({}), undefined, 'expected no listeners without the egress argument');
assert.equal(listenersFor({ egress: true }), undefined, 'expected a bare #egress flag to be ignored');
assert.equal(listenersFor({ egress: '' }), undefined, 'expected an empty egress value to be ignored');

assert.deepEqual(
  listenersFor({ egress: '7899:VPS,7898:DIRECT' }),
  [listener(7899, 'VPS - 美国 🇺🇸'), listener(7898, 'DIRECT')],
  'expected one listener pinned to the matching node and one pinned to DIRECT'
);

assert.deepEqual(
  listenersFor({ egress: ' 7899 : VPS , 7898:direct ' }),
  [listener(7899, 'VPS - 美国 🇺🇸'), listener(7898, 'DIRECT')],
  'expected whitespace to be trimmed and built-in policies to be case-insensitive'
);

assert.deepEqual(
  listenersFor({ egress: '7899:香港,7898:日本,7897:vps,7896:DIRECT' }),
  [listener(7896, 'DIRECT')],
  'expected ambiguous, missing and wrong-case node keywords to be skipped'
);

assert.deepEqual(
  listenersFor({ egress: '7899:香港 01' }),
  [listener(7899, '香港 01')],
  'expected an exact node name to win over a keyword that matches several nodes'
);

assert.deepEqual(
  listenersFor({ egress: '0:DIRECT,65536:DIRECT,abc:DIRECT,78.5:DIRECT,-1:DIRECT,7895:,DIRECT,7899:VPS,7899:DIRECT' }),
  [listener(7899, 'VPS - 美国 🇺🇸')],
  'expected invalid ports, empty targets and duplicate ports to be skipped'
);

assert.equal(
  listenersFor({ egress: '7899:NOPE' }),
  undefined,
  'expected no listeners key when no entry resolves'
);

console.log('egress listener tests passed');
