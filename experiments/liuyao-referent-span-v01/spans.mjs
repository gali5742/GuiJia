// Learn a single contiguous character span from annotated starts and ends.
function edges(text,i,side){
  const left='^'+text.slice(0,i),right=text.slice(i)+'$';
  return [side+'l'+left.slice(-1),side+'L'+left.slice(-2),side+'r'+right.slice(0,1),
    side+'R'+right.slice(0,2),side+'b'+left.slice(-1)+right.slice(0,1)];
}
function inside(text,i){return ['c'+text[i],'p'+text.slice(i,i+2)];}
const lengthKey=n=>'len'+Math.min(16,n);
const sum=(weights,keys)=>keys.reduce((s,k)=>s+(weights[k]??0),0);
export function locateSpan(text,weights){
  const n=text.length,prefix=[0],starts=[],ends=[];
  for(let i=0;i<=n;i++){
    starts.push(sum(weights,edges(text,i,'s')));
    ends.push(sum(weights,edges(text,i,'e')));
    if(i<n)prefix.push(prefix[i]+sum(weights,inside(text,i)));
  }
  let best=-Infinity,start=0,end=n;
  for(let i=0;i<n;i++)for(let j=i+1;j<=n;j++){
    const score=starts[i]+ends[j]+prefix[j]-prefix[i]+(weights[lengthKey(j-i)]??0);
    if(score>best){best=score;start=i;end=j;}
  }
  return {text:text.slice(start,end),start,end};
}
export function fitLocator(rows){
  const weights=Object.create(null),totals=Object.create(null);
  function update(text,start,end,delta){
    const keys=[...edges(text,start,'s'),...edges(text,end,'e'),lengthKey(end-start)];
    for(let i=start;i<end;i++)keys.push(...inside(text,i));
    for(const key of keys)weights[key]=(weights[key]??0)+delta;
  }
  // Average end-of-epoch models, rotating the start of each deterministic pass.
  for(let epoch=0;epoch<16;epoch++){
    for(let k=0;k<rows.length;k++){
      const gold=rows[(k+epoch*7)%rows.length],out=locateSpan(gold.text,weights);
      if(out.start===gold.start&&out.end===gold.end)continue;
      update(gold.text,gold.start,gold.end,1);
      update(gold.text,out.start,out.end,-1);
    }
    for(const [key,value] of Object.entries(weights))totals[key]=(totals[key]??0)+value/16;
  }
  return totals;
}
function overlap(a,b){
  const A=new Set(a),B=new Set(b);
  return [...A].filter(x=>B.has(x)).length/Math.max(1,new Set([...A,...B]).size);
}
function commonOrder(a,b){
  const A=[...a].filter(x=>b.includes(x)),B=[...b].filter(x=>a.includes(x));
  let row=Array(B.length+1).fill(0);
  for(const x of A){
    const next=[0];
    for(let j=0;j<B.length;j++)next.push(x===B[j]?row[j]+1:Math.max(next[j],row[j+1]));
    row=next;
  }
  return row[B.length]/Math.max(1,A.length,B.length);
}
export function spanFeatures(a,b,va,vb){
  const bigrams=s=>Array.from(s).slice(1).map((_,i)=>s.slice(i,i+2));
  return [Number(a===b),overlap(a,b),overlap(bigrams(a),bigrams(b)),commonOrder(a,b),
    Math.min(a.length,b.length)/Math.max(a.length,b.length),5*(va.reduce((s,x,i)=>s+x*vb[i],0)-0.7)];
}
