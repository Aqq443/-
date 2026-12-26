/* cloth.html を作る。node build.js [出力先]。追加のパッケージは不要 */
'use strict';
const fs = require('fs'), path = require('path'), at = (...p) => path.join(__dirname, ...p), read = p => fs.readFileSync(at(p), 'utf8');
const ENGINE = ['mesh', 'cloth', 'theory', 'fabrics', 'drape', 'body', 'wear', 'scenes', 'fields'];
function build() {
  const json = p => JSON.stringify(JSON.parse(read(p))).replace(/</g, '\\u003c');
  const parts = { STYLE: read('view/style.css'), ENGINE: ENGINE.map(f => read('engine/' + f + '.js')).join('\n'), WORKER: read('view/worker.js'), GAIT: json('data/gait.json'), DRAPE: json('data/drape.json'), GL: read('view/gl.js'), APP: read('view/app.js').replace('/*WHY*/{}', () => json('data/why.json')) };
  let page = read('view/index.html');
  for (const k in parts) { if (/<\/script/i.test(parts[k])) throw new Error(k + ' に script の終了タグがあります'); page = page.replace('/*' + k + '*/', () => parts[k]); }
  return page;
}
module.exports = { build, ENGINE };
if (require.main === module) { const out = process.argv[2] || at('..', 'cloth.html'), page = build(); fs.writeFileSync(out, page); console.log(out, (page.length / 1024).toFixed(0) + ' KB'); }
