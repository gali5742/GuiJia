// Optional. Pass two separately built .site directories with the same build id.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
const [base,tip]=process.argv.slice(2);
if (!base || !tip) throw Error('Expected main and R89 .site directories');
const same=path=>readFileSync(join(base,path)).equals(readFileSync(join(tip,path)));
assert.ok(same('index.html'));
const html=readFileSync(join(base,'index.html'),'utf8');
const scripts=new Set([...html.matchAll(/<script\b[^>]*?\bsrc=["']([^"']+)["']/gi)]
    .map(m=>m[1].split(/[?#]/)[0].replace(/^\.\//,'')).filter(s=>s.startsWith('js/')));
assert.equal(scripts.size,24);
assert.ok(!scripts.has('js/bazi-research-bootstrap.js'));
for (const file of scripts) assert.ok(same(file),file);
function files(root,rel='') {
    return readdirSync(join(root,rel),{withFileTypes:true}).flatMap(d=>{
        const path=rel?rel+'/'+d.name:d.name;
        return d.isDirectory()?files(root,path):[path];
    });
}
const old=new Set(files(base)), next=new Set(files(tip));
const added=[...next].filter(s=>!old.has(s));
const changed=[...old].filter(s=>next.has(s) && !same(s));
assert.ok([...old].every(s=>next.has(s)));
assert.ok([...added,...changed].every(s=>s==='build-meta.json'||s.startsWith('js/bazi-')));
assert.equal(added.length+changed.length,18);
console.log({entries:scripts.size,added,changed});
