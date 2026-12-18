const { hashPassword } = require('../src/utils/passwords');

async function main() {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new Error('Run this command in an interactive terminal so the password stays hidden.');
  }

  const codePoints = [];
  process.stderr.write('Password (hidden, minimum 12 characters): ');
  process.stdin.setEncoding('utf8');
  process.stdin.setRawMode(true);
  process.stdin.resume();

  const password = await new Promise((resolve, reject) => {
    const restoreTerminal = () => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.removeListener('data', onData);
    };
    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === '\u0003') {
          restoreTerminal();
          process.stderr.write('\nCancelled.\n');
          reject(new Error('Password entry cancelled'));
          return;
        }
        if (character === '\r' || character === '\n') {
          restoreTerminal();
          process.stderr.write('\n');
          resolve(codePoints.join(''));
          return;
        }
        if (character === '\u007f' || character === '\b') {
          codePoints.pop();
        } else if (character >= ' ' && codePoints.length < 1024) {
          codePoints.push(character);
        }
      }
    };
    process.stdin.on('data', onData);
  });

  if ([...password].length < 12) {
    throw new Error('Password must contain at least 12 characters.');
  }
  process.stdout.write(`${await hashPassword(password)}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
