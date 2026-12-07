const spec=await (await fetch('/spec.json')).json();
const vocab=(await (await fetch('/tokenizer.json')).json()).model.vocab;
const ids=['[CLS]',...Array.from(spec.text),'[SEP]'].map(t=>vocab[t]??vocab['[UNK]']);
if(JSON.stringify(ids)!==JSON.stringify(spec.feed.input_ids[0]))throw Error('Browser token IDs differ');
const hex=async arr=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',arr)),v=>v.toString(16).padStart(2,'0')).join('');
async function summarize(data,shape){
 const n=Math.min(data.length,128);
 return {shape,hash:await hex(new Uint8Array(data.buffer,data.byteOffset,data.byteLength)),sample:Array.from({length:n},(_,i)=>Number(data[Math.floor(i*data.length/n)]))};
}
async function run(){
 const out={agent:navigator.userAgent,backend:'wasm',threads:1,input:spec.text,inputHash:await hex(new TextEncoder().encode(spec.text)),ids,runs:{}};
 ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths=location.origin+'/dist/';
 for(const [key,file,opt] of [['q8-original','model_quantized.onnx','all'],['q8-plain','model_quantized.onnx','disabled'],['q8-tapped','q8-tapped.onnx','disabled'],['fp32-original','model.onnx','all']]){
  const session=await ort.InferenceSession.create('/'+file,{executionProviders:['wasm'],graphOptimizationLevel:opt});
  const feed=Object.fromEntries(session.inputNames.map(k=>[k,new ort.Tensor('int64',BigInt64Array.from(k==='input_ids'?ids:ids.map(()=>k==='attention_mask'?1:0),BigInt),[1,ids.length])]));
  const vals=await session.run(feed),y=vals[spec.target],width=y.dims[2],mean=new Float32Array(width);
  for(let j=0;j<width;j++){let v=0;for(let t=0;t<ids.length;t++)v+=y.data[t*width+j];mean[j]=v/ids.length;}
  const norm=Math.hypot(...mean),vec=Float32Array.from(mean,v=>v/norm),logits=spec.head.weights.map((w,k)=>w.reduce((s,v,j)=>s+v*vec[j],spec.head.bias[k]));
  const p=1/(1+Math.exp(logits[0]-logits[1])),layers={};
  if(key==='q8-tapped')for(const [k,v] of Object.entries(spec.probes))layers[k]=await summarize(vals[v].data,vals[v].dims);
  out.runs[key]={tokens:await summarize(y.data,y.dims),pool:await summarize(mean,[width]),vector:await summarize(vec,[width]),logits,p,stop:p>=0.5,layers};
  await session.release();
 }
 return out;
}
window.measure=run;
