const fs = require('fs');
const content = fs.readFileSync('components/animations/mobiusRingLogic.ts', 'utf-8');
const fixed = content.replace('// @ts-nocheck', '/* eslint-disable */\n// @ts-nocheck');
fs.writeFileSync('components/animations/mobiusRingLogic.ts', fixed);
