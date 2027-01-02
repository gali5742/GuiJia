import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { scan } from '../paired-path-evidence-r49/screen.mjs';
import { external } from '../recovery-r86/frame.mjs';
import { frame as extract,questions,selectD,selectF } from './frame.mjs';
import { outputs,read,prior,frame,score,classify,bound } from './audit.mjs';

const pins={
    "protocol.md": "91aac94df7461fef1402214a92bff85e2caecb48bb585cd3777d625da41df40c",
    "frame.tsv": "249d8d7fdd106dadaea978eab7daab67e31758a8e7dfead7dd2a3c2efa71d519",
    "hits.tsv": "8f2e958612cfc761fb7a4fd95d91567bd4dc72635221b8d0d86bfaf74c7124ae",
    "screen.tsv": "116d0f3ad30bf19d11596cbcd64dddd53d5279b859c291ef33a5589211e15408",
    "readings.tsv": "2a61cf0653deba13c08b140dc3ccc57f4ce5a2a99f50cc74d982b6569dd533a8",
    "time.tsv": "950d0f7a203a43f940c7233e5da2aed15cbdd725a0f4fced272b89063bf8d621",
    "comparisons.tsv": "cf9780f0f890c72b7cfd692fabf5ed5f789c2ad37a86a3dfdea1120a16f636f1",
    "cases.tsv": "5df6608c2d95b3b00a0139e3b508f3426bc880b9129191c149738c8024b408a5",
    "bounds.tsv": "dbf9f824add8cf2e1c1fee9c19c56465b23979130dfc37d741ab791c75199445"
};
for (const [name,hash] of Object.entries(pins)) {
    const source=readFileSync(new URL(name,import.meta.url),'utf8').replaceAll('\r','');
    assert.equal(createHash('sha256').update(source).digest('hex'),hash,name);
}
const ids=rows=>rows.map(t=>t.号);
const hits=read('hits'),notes=read('readings'),evidence=read('comparisons');
assert.deepEqual(ids(hits),ids(read('screen')));
assert.deepEqual(ids(frame),ids(notes));
assert.deepEqual([frame.length,new Set(ids(frame)).size,new Set(frame.map(t=>t.四柱)).size],[97,97,97]);
assert.deepEqual([hits.length,hits.filter(t=>t.号[0]==='F').length,evidence.length],[65,34,47]);
assert.deepEqual([frame.filter(t=>t.重字==='是').length,frame.filter(t=>t.较近==='等').length,
    frame.filter(t=>t.同路==='生').length],[49,23,56]);
for(const t of frame) assert.deepEqual(questions(t.四柱,t.行.split('/')),[t]);
assert.deepEqual(questions('甲寅|甲戌|甲子|丙辰',[1]),[]);
assert.deepEqual(questions('丙辰|辛丑|庚辰|丙子',[1]),[]);
const generated=outputs(),{ledger,scores,timeline,counts,overlap}=generated;
for(const [name,data] of Object.entries(generated))
    assert.deepEqual(data.map(t=>Object.fromEntries(Object.entries(t).map(([k,v])=>[k,String(v)]))),read(name),name);
assert.equal(new Set(ids(ledger)).size,291);
assert.deepEqual(ids(ledger.filter(t=>t.判!=='?')),['D2402丙','D3558丙','D4034丙','D5534甲']);
const row=(rows,id)=>rows.find(t=>t.号===id);
assert.equal(row(ledger,'D5534乙').判,'?');
assert.equal(row(ledger,'D5534乙').复制,'+');
assert.equal(row(ledger,'D5534甲').复制,'?');
assert.equal(row(ledger,'D5534甲').只近,'?');
for(const id of ['D3720','D5618','D12955','D11497'])
    for(const k of '甲乙') assert.equal(row(ledger,id+k).判,'?');
assert.deepEqual(scores.filter(t=>t.范围==='同向').map(t=>[t.出判,t.对,t.错,t.核内待,t.出判无标]),
    [[194,1,0,0,193],[194,0,1,0,193],[74,0,0,1,74],[148,0,0,1,148],[1,0,0,1,1],[1,0,0,1,1]]);
assert.equal(score([],'空')[0].明确正确,'不适用');
assert.equal(scores.length,42);
assert(scores.filter(t=>t.范围==='同向去劫回指').every(t=>!t.可核));
assert.equal(scores.find(t=>t.范围==='同向去劫回指'&&t.法==='复制').出判,0);
for(const t of read('cases')) assert.equal(classify(t),t.应判,t.号);
assert.deepEqual(ids(read('time')),ids(timeline));
assert.equal(timeline.length,31);
const repeat=timeline.filter(t=>t.两段均行==='是');
assert.equal(repeat.length,7);
assert.equal(repeat.filter(t=>t.判==='来源未分').length,5);
assert.equal(row(repeat,'W101').判,'群含旧');
assert.equal(row(repeat,'D8353').判,'对象或动作不等');
assert(!timeline.some(t=>t.判==='接替'||t.判==='另行旧停'));
assert.equal(row(counts,'D2672').原至少,2);
assert.deepEqual(counts.filter(t=>t.号==='D11129').map(t=>t.原至少),[1,0]);
assert.throws(()=>bound({...read('bounds')[0],数词:'4'}));
assert.throws(()=>bound({...read('bounds')[0],新候选:'年申'}));
const old=(dir,file,id)=>row(prior(dir,file),id);
assert.equal(old('multi-source-r74','routes','D2672.c').中间端,'年申/时申/运申');
assert.equal(old('continuity-r75','paths','W101').后源,'运年建三亥');
assert.equal(old('role-transitions-r78','timeline','D11129').后受,'同组');
assert.equal(old('semantics-r79','assertions','AE2').对象,'类:壬');
assert.equal(old('evidence-graph-r80','annotations','AE2').对象,'类:壬');
assert.equal(old('transfer-r81','reference','P20').对象,'?');
assert.equal(old('capability-r82','claims','A07').主体,'组:年辰+日辰');
assert.equal(old('environment-r83','paths','T10').施者,'庚');
assert.equal(old('support-outcomes-r84','ledger','D3720').施端,'两癸');
assert.equal(prior('contrasts-r87','evidence').find(t=>t.左==='D8043').问题,'两亥分工');
assert.equal(overlap.filter(t=>t.表==='R85').length,28);
const same=overlap.filter(t=>t.表==='R89');
assert.equal(same.length,12);
assert.equal(new Set(same.map(t=>parseInt(t.问,10))).size,9);
assert(same.every(t=>t.关系==='同造异受'));
const gold=overlap.find(t=>t.问==='6947月庚时壬');
assert.deepEqual([gold.比较,gold.O,gold.P],['?','?','+']);
const [d,f]=process.argv.slice(2);
if(d) {
    assert.equal(scan(d).length,511);
    assert.deepEqual(extract(d),frame);
    assert.deepEqual(selectD(d),hits.filter(t=>t.号[0]==='D'));
    const lines=readFileSync(d,'utf8').split(/\r?\n/);
    for(const t of [...notes,...evidence.filter(t=>t.号[0]==='D')])
        assert(lines[Number(t.号.slice(1))-1].includes(t.录文锚点??t.证据),t.号);
    assert(lines[12696].includes('刘中堂'));
    assert(lines[12706].includes('钱尚书'));
}
if(f) {
    assert.deepEqual(selectF(f),hits.filter(t=>t.号[0]==='F'));
    const lines=external(f);
    for(const t of evidence.filter(t=>t.号[0]==='F'))
        assert(lines[Number(t.号.slice(1))-1].includes(t.证据),t.号);
    assert(lines[831].startsWith('丁亥 壬子 辛巳 丁酉'));
}
console.log('R89 passed: 97 charts, 291 paths, 31 sequences, 40 cross-table matches'+(d?', D verified':'')+(f?', F verified':'')+'.');
