import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { witnesses } from '../source-collation-r69/audit.mjs';
import { repeats,guards,paths,groups,shenfeng,wei,bindings,lookup,retrieve,summary,scores,trials } from './audit.mjs';

assert.deepEqual(summary(),{后冲:{未指:14,指明:3,泛称:1},卫运:{否定初护:2,无复判:7,护端变化:2,受端旁证:2},
    时序:{迭运:25,嵌套:6,补柱:1,推断:1,预忧:1,预断:4,倒叙:1,转闻:1,异说:1},
    对象:{同端:8,部分:5,未分:3,同组:1,同职:16,换端:8},组数:9,定向:41,神峰连续:40,韦例:103,既见:188,新增:133});
const charts=new Map();
for (const rows of [repeats,guards,paths,shenfeng,wei,groups]) {
    assert.equal(new Set(rows.map(t=>t.号)).size,rows.length);
    for (const t of rows) {
        assert.ok(!Object.values(t).includes(''),t.号);
        if (rows===groups) continue;
        assert.match(t.四柱,/^([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]\|){3}[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/);
        if (charts.has(t.号)) assert.equal(charts.get(t.号),t.四柱,t.号);
        charts.set(t.号,t.四柱);
    }
}
wei.forEach((t,i)=>assert.equal(t.号,'W'+(i+1)));
shenfeng.forEach((t,i)=>assert.equal(t.号,'F'+(i<32?926+i*3:1053+(i-32)*3)));
for (const t of paths) {
    assert.equal(lookup(t.号,t.后段,t.后源,t.后受),t);
    if (t.号.startsWith('W')) assert.ok(wei.some(w=>w.号===t.号));
}
assert.equal(lookup('D6112','申运','年申','月寅'),null);
assert.equal(lookup('D6112','申运','申','月寅').护端后证,'未断');
assert.equal(lookup('F959','入巳','巳庚','木').早断,'不能克');
assert.equal(lookup('D8161','全局','时丙','月辛').叙法,'补柱');
assert.equal(lookup('W69','亥运','年辛','年卯'),null);
assert.equal(lookup('W61','辛运癸酉','酉','时卯').早段,'壬运癸亥');
assert.equal(lookup('F953','入申壬','水','火').护端后证,'仍有助');

for (const t of groups) {
    assert.ok(paths.some(p=>p.号===t.号));
    for (const [,pos,x] of (t.早源+'+'+t.受域).matchAll(/([年月日时])([甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥])/g))
        assert.ok(charts.get(t.号).split('|')['年月日时'.indexOf(pos)].includes(x),t.号);
}
const sizes=m=>groups.map(t=>bindings(t,m).choices.length);
assert.deepEqual(sizes('named'),[7,3,3,21,3,9,3,7,1]);
assert.deepEqual(sizes('count'),[1,3,1,21,3,5,3,7,1]);
assert.deepEqual(sizes('ignore'),[7,3,3,21,3,9,3,7,7]);
assert.deepEqual(sizes('new'),[1,2,1,14,2,4,2,4,1]);
const required=m=>groups.filter(t=>bindings(t,m).可容.length===1).map(t=>t.号);
assert.deepEqual(required('named'),['W101']);
assert.deepEqual(required('count'),['D2672','D10317','W101']);
assert.deepEqual(required('ignore'),[]);
assert.deepEqual(bindings(groups.at(-1)).choices,[{src:['运亥','岁亥','建亥'],dst:['日寅丙'],来源:'并见'}]);
assert.throws(()=>bindings({...groups[0],数读:'4'},'count'),/No binding/);
assert.throws(()=>bindings({...groups[0],后增:'年申'}),/Invalid/);
assert.throws(()=>bindings(groups[0],'guess'),/Unknown/);
const metrics=scope=>scores(scope).map(t=>[t.对,t.错,t.待定]);
assert.deepEqual(metrics('strict'),[[3,15,0],[15,3,0],[7,11,0],[6,12,0],[3,11,4]]);
assert.deepEqual(metrics('wide'),[[4,14,0],[14,4,0],[8,10,0],[7,11,0],[4,10,4]]);
assert.deepEqual(scores()[2].报中,['D6112','D10317','D13181']);
assert.deepEqual(scores()[3].漏报,['D13181']);
assert.throws(()=>trials('theory'),/Unknown/);

const args=process.argv.slice(2);
assert.ok([0,1,2,4,5].includes(args.length),'Expected R24, optionally F HTML, D and W PDFs, W page extract');
if (args.length) {
    const {blocks,repeat,guard}=retrieve(args[0]);
    assert.equal(blocks.length,511);
    assert.deepEqual(repeat,repeats.map(({号,四柱,支对,再见})=>({号,四柱,支对,再见})));
    assert.deepEqual(guard,guards.map(({号,四柱})=>({号,四柱})));
    for (const t of [...repeats,...guards,...paths.filter(t=>t.号.startsWith('D'))]) {
        const b=blocks.find(x=>'D'+x.number===t.号);
        assert.equal(b.chart,t.四柱);
        assert.ok(b.passage.includes(t.锚),t.号);
    }
}
const hash=data=>createHash('sha256').update(data).digest('hex');
if (args[1]) {
    const lines=readFileSync(args[1],'utf8').split(/\r?\n/).map(l=>l.replace(/<[^>]*>/g,'').trim().replace(/\s+/g,' '));
    const offset=lines.indexOf('偏官格附弃命从杀格')-639;
    const selected=new Map();
    for (const t of [...shenfeng,...paths.filter(t=>t.号.startsWith('F'))]) {
        const i=offset+Number(t.号.slice(1));
        const passage=lines.slice(i,i+3).join('/');
        assert.equal(lines[i].split(' ').slice(0,4).join('|'),t.四柱,t.号);
        if (t.锚) assert.ok(passage.includes(t.锚),t.号);
        selected.set(i,passage);
    }
    assert.equal(hash([...selected.values()].join('\n')),'2b48b3edef41d7bb581d09bf6f1156e6bb92d3c65ed27032678ba6775f5361ab');
}
for (const [i,file] of args.slice(2,4).entries())
    assert.equal(hash(readFileSync(file)),witnesses.find(t=>t.本===['D','W'][i]).摘要);
if (args[4]) {
    const extract=readFileSync(args[4],'utf8').replace(/\\n/g,'\n').replace(/\s+/g,'');
    const starts=extract.split('#').slice(1).flatMap(p=>[...p.matchAll(/(?:例|(?=49、乾造))(\d+)、/g)]
        .map(m=>['W'+m[1],String(parseInt(p))]));
    assert.deepEqual(starts,wei.map(t=>[t.号,t.起页]));
    const sections=extract.replace(/#\d+www\.sf280\.com-\d+-/g,'').split(/例(?=\d+、)|(?=49、乾造)/).slice(1);
    assert.equal(sections.length,103);
    for (const [j,t] of wei.entries()) {
        const part=sections[j];
        assert.equal(parseInt(part),j+1);
        const head=part.replace(/[（(][^）)]+[）)]/g,'').replace('（沂水易士注：午丑酉午','午丑酉午');
        assert.ok(head.startsWith((j+1)+'、')&&head.slice(0,18).includes([0,1].map(k=>
            t.四柱.split('|').map(b=>b[k]).join('')).join('')),t.号);
        const row=paths.find(p=>p.号===t.号);
        if (row) assert.ok(part.includes(row.锚),t.号);
    }
}
console.log('R75: 18 repeated pairs, 13 protection passages, 41 comparisons, 9 group readings. No holdout.');
