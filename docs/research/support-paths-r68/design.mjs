import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { check, exposure } from '../theory-synthesis-r66/audit.mjs';
import { build } from '../receiving-support-r65/graph.mjs';
import { water, predict } from '../capacity-r67/audit.mjs';
import { inventory } from '../food-control-r57/screen.mjs';

const digest = '0cb1627efc034e39d621867c588ce7cce08684662f26a60265eb15115c606897';
const stems = '甲乙丙丁戊己庚辛壬癸', branches = '子丑寅卯辰巳午未申酉戌亥';
const e = s => Math.floor(stems.indexOf(s)/2);
const pos = '年月日时';
const clean = s => s.replace(/<[^<>]*>/g,' ').replace(/\s+/g,' ').trim();

export function source(path) {
    const bytes = readFileSync(path);
    if (createHash('sha256').update(bytes).digest('hex') !== digest) throw Error('Different R68 edition');
    const sections = bytes.toString('utf8').split('</head>').at(-1).split('</article>')[0].split('<h3').slice(3,120);
    const entries = sections.map((s,i) => {
        const [name,...d] = clean('<h3'+s.split('<h4')[0]).split(' ');
        if (d.length !== 15 || d[5] !== '天干' || d[10] !== '地支') throw Error(name);
        const chart = d.slice(6,10).map((v,j)=>v+d[11+j]).join('|');
        return {id:i+1,name:name.split('、')[1],chart};
    });
    return {entries,comment(id) {
        const s = sections[id-1].split('<h4')[2];
        if (!s?.split('</h4>')[0].includes('林庚白断')) throw Error(String(id));
        return clean(s.split('</h4>')[1]);
    }};
}

export function filter(entries,index=exposure(build()).index) {
    return entries.map(({id,name,chart}) => {
        let reason = '-';
        if (!/^(?:[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]\|){3}[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/.test(chart))
            reason = '干支异常';
        else if ((2*stems.indexOf(chart[0])+2+(branches.indexOf(chart[4])+10)%12)%10 !== stems.indexOf(chart[3]) ||
                 (2*stems.indexOf(chart[6])+branches.indexOf(chart[10]))%10 !== stems.indexOf(chart[9]))
            reason = '月时干异常';
        else if (index.has(chart)) reason = '既见';
        else if (check(index,chart).near.length) reason = '一字近邻';
        else if ([77,79,81].includes(id)) reason = '已见姓名';
        else if (entries.some(t=>t.id!==id && t.chart===chart)) reason = '重复';
        else if (name==='某女士') reason = '匿名';
        return {id,name,chart,reason};
    });
}

export function paths(chart) {
    const st = chart.split('|').map(p=>p[0]), types = st.map(e);
    const hidden = Object.keys(inventory(chart)).filter(k=>k.length===4);
    const matches = i => hidden.filter(k=>e(k[3])===types[i]);
    const local = i => matches(i).some(k=>k[0]===pos[i]);
    const unique = t => types.filter(x=>x===t).length===1;
    const rows = [];
    for (const [i,t] of types.entries()) {
        const u = (t+1)%5;
        if (!unique(t) || !unique(u)) continue;
        const j = types.indexOf(u);
        const near = Math.abs(i-j)===1, backed = matches(i).length>0;
        const blocked = types.slice(Math.min(i,j)+1,Math.max(i,j)).some(v=>(v+2)%5===t);
        rows.push({edge:pos[i]+st[i]+'→'+pos[j]+st[j],恒能:true,恒否:false,
            相邻:near,施坐:local(i),施有:backed,受坐:local(j),无隔克:!blocked,邻且有:near&&backed});
    }
    return rows;
}

export function predictBatch(frame) {
    const W = [], A = [];
    for (const {id,chart,reason} of frame) {
        if (reason !== '-') continue;
        if (water(chart)) W.push({id,edge:'日'+chart[6]+'受水',...predict(chart,'木')});
        for (const p of paths(chart)) A.push({id,...p});
    }
    return {W,A};
}

export function tsv(rows) {
    const encode = x => x === null ? '?' : typeof x === 'boolean' ? Number(x) : x;
    return [Object.keys(rows[0]),...rows.map(r=>Object.values(r).map(encode))]
        .map(t=>t.join('\t')).join('\n')+'\n';
}

export const file = name => readFileSync(new URL(name,import.meta.url),'utf8').replaceAll('\r\n','\n');
export function table(name) {
    const [keys,...rows] = file(name).trimEnd().split('\n').map(s=>s.split('\t'));
    return rows.map(t=>{
        if (keys.length!==t.length || t.includes('')) throw Error(name+' '+t[0]);
        return Object.fromEntries(keys.map((k,i)=>[k,k==='id'?+t[i]:t[i]]));
    });
}
