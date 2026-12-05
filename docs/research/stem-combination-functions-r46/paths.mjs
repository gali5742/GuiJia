const elements = ['甲乙','丙丁','戊己','庚辛','壬癸'];
const pairs = ['甲己','乙庚','丙辛','丁壬','戊癸'];
export function paths(key) {
    const stems = key.split('|').map(p => p[0]);
    const result = [];
    const matches = [];
    for (let a=0;a<4;a++) for(let b=a+1;b<4;b++) {
        if (pairs.some(p => p.includes(stems[a]) && p.includes(stems[b]) && stems[a] !== stems[b])) matches.push([a,b]);
    }
    if (matches.length !== 1) return result;
    const [a,b] = matches[0];
    for (const [s,p] of [[a,b],[b,a]]) for (let t=0;t<4;t++) {
        if (t === a || t === b) continue;
        const delta = (elements.findIndex(e=>e.includes(stems[t])) - elements.findIndex(e=>e.includes(stems[s])) + 5) % 5;
        if (delta !== 1 && delta !== 2) continue;
        const pairDistance = Math.abs(s-p), targetDistance = Math.abs(s-t);
        const prediction = pairDistance === 1 && targetDistance > 1 ? '未行' :
            targetDistance === 1 && pairDistance > 1 ? '已行' : '待定';
        result.push({s,p,t,f:delta === 1 ? '生' : '克',prediction});
    }
    return result;
}
