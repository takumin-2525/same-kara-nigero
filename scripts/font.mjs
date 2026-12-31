// 使う文字だけのフォントを作る（ひらがな・カタカナ・数字・記号）
import fs from 'node:fs';
import subset from 'subset-font';
const dir = 'node_modules/@fontsource/mochiy-pop-one/files/';
let s = ' 0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!?-+.,、。！？ー〜・…「」';
for (let c = 0x3041; c <= 0x3096; c++) s += String.fromCharCode(c);
for (let c = 0x30a1; c <= 0x30fa; c++) s += String.fromCharCode(c);
const out = await subset(fs.readFileSync(dir + 'mochiy-pop-one-japanese-400-normal.woff2'), s, { targetFormat: 'woff2' });
fs.writeFileSync('src/assets/mochi.woff2', out);
console.log('font', (out.length / 1024).toFixed(1) + 'KB');
