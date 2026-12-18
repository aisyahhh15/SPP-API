const { spawnSync } = require('node:child_process');
const { readdirSync, statSync } = require('node:fs');
const path = require('node:path');

const roots = ['src', 'scripts'];
const files = [];

function collectJavaScript(directory) {
  for (const entry of readdirSync(directory)) {
    const entryPath = path.join(directory, entry);
    if (statSync(entryPath).isDirectory()) {
      collectJavaScript(entryPath);
    } else if (entryPath.endsWith('.js')) {
      files.push(entryPath);
    }
  }
}

for (const root of roots) {
  collectJavaScript(root);
}

for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

process.stdout.write(`Syntax check passed for ${files.length} JavaScript files.\n`);
