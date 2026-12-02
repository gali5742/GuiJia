import assert from 'node:assert/strict';
function balancedFit(rows, labels) {
  const dimensions=rows[0].vector.length;
  const frequencies=labels.map(label=>rows.filter(row=>row.label===label).length);
  assert(frequencies.every(n=>n>0));
  const weights = labels.map(() => new Float64Array(dimensions));
  const model = {labels, weights, bias: labels.map(() => 0)};
  const order = rows.map((_, i) => i);
  const targets = rows.map(row => labels.indexOf(row.label));
  assert(targets.every(k => k >= 0));
  let seed = 7541;
  for (let epoch = 0; epoch < 100; epoch++) {
    for (let i = order.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((seed / 4294967296) * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const rate = 0.15 / (1 + epoch / 30);
    for (const i of order) {
      const vector = rows[i].vector;
      const p = distribution(model, vector);
      for (let k = 0; k < labels.length; k++) {
        const sampleWeight=rows.length/(labels.length*frequencies[targets[i]]);
        const delta = sampleWeight*((k === targets[i] ? 1 : 0) - p[k]);
        model.bias[k] += rate * delta;
        for (let j = 0; j < dimensions; j++) {
          weights[k][j] += rate * (delta * vector[j] - 0.0001 * weights[k][j]);
        }
      }
    }
  }
  assert(model.bias.every(Number.isFinite) && weights.every(w => w.every(Number.isFinite)));
  return {...model, weights: weights.map(w => Array.from(w))};
}



// Rescale centered cosine to let the small linear head use it alongside coordinate differences.
function features(a,b){
  const v=a.map((x,i)=>Math.abs(x-b[i]));
  v[511]=5*(a.reduce((s,x,i)=>s+x*b[i],0)-0.7);
  return v;
}


function relationFeatures(a,b,x,y){
  const vector=features(a,b);
  // Overlap is a soft feature, including for paraphrases and similar distinct entities.
  const grams=text=>new Set(Array.from(text).slice(1).map((_,i)=>text.slice(i,i+2)));
  const one=grams(x),two=grams(y);
  const common=[...one].filter(g=>two.has(g)).length;
  vector[510]=common/Math.max(1,one.size+two.size-common);
  return vector;
}


function distribution(model,vector){
  const scores=model.weights.map((w,k)=>{
    let s=model.bias[k];for(let j=0;j<w.length;j++)s+=w[j]*vector[j];
    return s;
  });
  const max=Math.max(...scores),exp=scores.map(s=>Math.exp(s-max)),sum=exp.reduce((a,b)=>a+b,0);
  return exp.map(s=>s/sum);
}
async function vectors(encode,x,y){
  const separate=relationFeatures(await encode(x),await encode(y),x,y);
  // Both orders keep the representation invariant to which question the user asks first.
  const xy=await encode(x+'？'+y),yx=await encode(y+'？'+x);
  const joint=Array.from(xy,(v,i)=>(v+yx[i])/2);
  return {separate,joint:[...separate,...joint]};
}
function predict(head,vector){
  const p=distribution(head,vector);
  return head.labels[p.indexOf(Math.max(...p))];
}
export {balancedFit,features,relationFeatures,vectors,predict};
