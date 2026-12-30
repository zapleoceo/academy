/** Build offline reader copies. Run from the repository root after npm ci in web. */
import fs from 'node:fs';
import path from 'node:path';
import { marked } from '../web/node_modules/marked/lib/marked.esm.js';

const output = process.argv[2];
if (!output) throw new Error('Supply an output directory');
fs.mkdirSync(output, {recursive: true});
const read = name => fs.readFileSync(name, 'utf8');
const save = (name, data) => fs.writeFileSync(path.join(output, name), data);
const embed = html => html.replace(/url\(fonts\/(onest-[\w-]+\.woff2)\)/g,
  (_, file) => 'url(data:font/woff2;base64,' + fs.readFileSync('docs/prototype/fonts/'+file).toString('base64') + ')');
const prototype = embed(read('docs/prototype/research-v3.html')
  .replace("import { initial, advance, routes } from './research-v3.mjs';", () => read('docs/prototype/research-v3.mjs')));
save('Start.html', prototype);
save('Onest-LICENSE.txt',read('docs/prototype/fonts/LICENSE'));
if (process.argv.includes('--sample')) process.exit(0);
const sections = [
  ['product-v3','Решение'], ['deep-v3','Исследование'], ['evidence-v3','Аудитория'],
  ['ux-v3','Интерфейс'], ['brand-v3','Бренд'], ['pilot-v3','Пилот'],
  ['lesson-inventory','26 уроков'], ['verification-v3','Проверки']
];
const escapeText = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const html = sections.map(([key,name],i) => {
  const raw = read('docs/research/'+key+'.md');
  const body = marked.parse(raw)
    .replace(/href="([^"]+)"/g, (attr, link) => {
      if (link.startsWith('https:') || link.startsWith('#')) return attr;
      if (link.endsWith('research-v3.html')) return 'href="Start.html"';
      const stem = path.basename(link,'.md');
      if (sections.some(([id])=>id===stem)) return 'href="#'+stem+'"';
      const file = path.posix.normalize('docs/research/'+link);
      return 'href="https://github.com/zapleoceo/academy/blob/main/'+file+'"';
    }).replaceAll('<table>', '<div class="table" tabindex="0"><table>').replaceAll('</table>', '</table></div>');
  return '<section id="'+key+'"><div class="num">'+String(i+1).padStart(2,'0')+' / '+escapeText(name)+'</div>'+body+'<a href="#top">К оглавлению ↑</a></section>';
}).join('');
const nav = sections.map(([key,name])=>'<a href="#'+key+'">'+name+'</a>').join('');
const template=read('docs/prototype/report-v3.html');
save('Academy.html',embed(template.replace('<!--nav-->',()=>nav).replace('<!--report-->',()=>html)));
