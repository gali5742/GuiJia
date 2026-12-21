import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';

function build(prior,cases) {
  const rows=prior.test.map((x,i)=>({...x,group:'test',id:'test/'+i}));
  const norm=t=>t.replace(/[\p{P}\s]/gu,'');
  const seen=new Set(Object.values(prior).flat().map(x=>norm(x.text)));
  const fresh=new Set();
  const vocabulary=new Set();
  for(const [i,line] of cases.trim().split(/\r?\n/).entries()){
    const [topic,name,...events]=line.split(' ');
    assert.equal(events.length,4);
    for(const [j,pair] of events.entries()){
      const terms=pair.split('/');
      for(const term of terms){
        assert(!vocabulary.has(term)&&![...seen].some(t=>t.includes(term)),term);
        vocabulary.add(term);
      }
      for(const order of [0,1]){
        const family='new-'+i+'-'+j;
        const [p,q]=order?[...terms].reverse():terms;
        const a=name+'能否'+p,b=name+'能否'+q;
        const stem=a+'，'+b+'。';
        function emit(kind,text,label){
          const roles=[p,q].map((word,k)=>{
            const at=text.indexOf(word);
            assert(at>=0&&text.lastIndexOf(word)===at);
            return [at,at+word.length,Number(label[k]!=='0'),false];
          });
          assert(roles[0][1]<=roles[1][0]&&!seen.has(norm(text))&&!fresh.has(norm(text)),text);
          fresh.add(norm(text));
          rows.push({text,roles,kind,label,topic,family,order,group:'scope',multi:!label.includes('0'),id:[family,order,kind,label].join('/')});
        }
        // Compare three answer sets at the same content and order.
        for(const [kind,one,two] of [
          ['exclude','这项不算','这项也算' ],
          ['omit','这项略去','这项也请回答' ],
          ['seen','不问','也想问' ]
        ]){
          emit(kind,a+'，'+b+one,'10');
          emit(kind,a+one+'，'+b,'01');
          emit(kind,a+two+'，'+b+two,'11');
          emit(kind,a+'，'+b+two,'1+');
          emit(kind,a+two+'，'+b,'+1');
        }
        for(const [kind,x,y,z] of [
          ['withdraw','后一个问题撤回','前一个问题撤回','两个问题都保留'],
          ['correct','更正一下，我要问的是前一项，不是后一项','更正一下，我要问的是后一项，不是前一项','更正一下，两项我都要问'],
          ['only','只回答第一问','只回答第二问','两问都回答'],
          ['reference','前者要答，后者不用答','前者不用答，后者要答','前者要答，后者也要答']
        ]){
          for(const [tail,label] of [[x,'10'],[y,'01'],[z,'11']])emit(kind,stem+tail,label);
        }
        emit('condition',a+'，假如'+name+q,'10');
        emit('condition','假如'+name+p+'，'+b,'01');
        emit('condition',a+'，'+b,'11');
      }
    }
  }
  assert.equal(vocabulary.size,80);
  assert.equal(rows.length,640+40*2*30);
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
  return rows;
}

const load=p=>readFileSync(new URL(p,import.meta.url));
const prior=JSON.parse(gunzipSync(load('../liuyao-role-joint-v01/outputs/panels.json.gz')));
const rows=build(prior,load('cases.txt').toString());
writeFileSync('out/material.json',JSON.stringify({n:rows.length,replay:640,fresh:2400}));
writeFileSync('out/panels.json.gz',gzipSync(JSON.stringify({test:rows})));
