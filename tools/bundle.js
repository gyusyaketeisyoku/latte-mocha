// 画像を js/assets.js に埋め込み、さらに index.html と CSS・JS・画像を latte-mocha.html 1つにまとめる: node tools/bundle.js
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const assets = {};
for (const dir of ['assets/cats', 'assets/album'])
  for (const f of fs.readdirSync(path.join(root, dir)).sort())
    if (f.endsWith('.webp')) assets[`${dir}/${f}`] = 'data:image/webp;base64,' + fs.readFileSync(path.join(root, dir, f), 'base64');
fs.writeFileSync(path.join(root, 'js/assets.js'), '// tools/bundle.js が作るファイル\nwindow.ASSETS = ' + JSON.stringify(assets) + ';\n');
const script = code => `<script>\n${code.replace(/<\/script/gi, '<\\/script')}\n</script>`;

let html = read('index.html')
  .replace(/<link rel="icon" href="([^"]+)">/, (_, f) => `<link rel="icon" href="${assets[f]}">`)
  .replace(/<link rel="stylesheet" href="([^"]+)">/, (_, f) => `<style>\n${read(f)}</style>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => script(read(f)));
const out = path.join(root, 'latte-mocha.html');
fs.writeFileSync(out, html);
console.log(out, (fs.statSync(out).size / 1e6).toFixed(1) + ' MB');
