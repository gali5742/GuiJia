// Optional, self-contained research viewer. Generated outside the site.
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {build} from './graph.mjs';
import {compare} from './compare.mjs';

function viewer({rows,edges,report}) {
    const el=id=>document.getElementById(id);
    const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
    const item=id=>rows.find(t=>t.号===id);
    const info=id=>report.find(t=>t.判读[0]===id);
    const label=t=>t.主体+' '+t.动作+' '+t.对象;
    let group='13',current='AG6';
    const names=new Map(report.map(t=>[t.组,t.问题]));
    const options=list=>list.map(([value,title])=>'<option value="'+esc(value)+'">'+esc(title)+'</option>').join('');
    el('group').innerHTML=options([['','全部对照'],...[...names].map(([n,t])=>[n,n+'　'+t])]);
    function link(id) {
        return '<button class="ref" data-id="'+id+'">'+id+'　'+esc(label(item(id)))+'</button>';
    }
    function node(v) {
        return v.startsWith('@')?'<span class="nested">'+esc(label(item(v.slice(1))))+'</span>':esc(v);
    }
    function draw() {
        el('group').value=group;
        const q=el('search').value.trim().toLowerCase();
        const matches=rows.filter(t=>(!group||info(t.号).组===group)&&
            [t.号,t.案,t.source.四柱,t.阶段,t.语境,t.维度,t.主体,t.动作,t.对象,t.判词,t.source.声音,label(t)].join(' ').toLowerCase().includes(q)&&
            (!el('manual').checked||t.manual));
        el('total').textContent=matches.length+' 条判读';
        el('bar').textContent=group?names.get(group):'全部专题对照';
        if (!matches.length) {
            el('list').innerHTML='<p>未检索到记录。可清空筛选后再查。</p>';
            el('side').innerHTML='';
            return;
        }
        if (!matches.some(r=>r.号===current)) current=matches[0].号;
        const cases=Map.groupBy(matches,t=>t.案);
        el('list').innerHTML=Array.from(cases,([id,g])=>{
            const s=g[0].source;
            return '<h3>'+esc(id)+'　'+esc(s.四柱.replaceAll('|','　'))+'</h3>'+g.map(r=>
                '<button class="row '+(r.号===current?'active':'')+'" data-id="'+r.号+'">'+
                '<small>'+r.号+' · '+esc(r.阶段)+' / '+esc(r.语境)+' · '+esc(r.维度)+(r.manual?' · 校读':'')+'</small>'+
                '<span class="path"><b>'+node(r.主体)+'</b><i>'+esc(r.动作)+'</i><b>'+node(r.对象)+'</b><em>'+esc(r.判词)+'</em></span></button>'
            ).join('');
        }).join('');
        const t=item(current), s=t.source, r=info(current);
        const relations=edges.filter(e=>e.from===current||e.to===current).map(e=>
            '<p>'+(e.from===current?esc(e.kind)+'　'+link(e.to):'被引用　'+link(e.from))+'</p>');
        if(t.manual&&t.manual.旁证!=='-') relations.push('<p>旁证　'+link(t.manual.旁证)+'</p>');
        const keys=['见证','阶段','语境','维度','主体','动作','对象'];
        for(const other of rows) if(other!==t&&keys.every(k=>t[k]===other[k])) relations.push('<p>并存异读　'+link(other.号)+'</p>');
        el('side').innerHTML='<small>'+esc(s.书本)+' · '+esc(s.声音)+' · '+esc(s.定位)+'</small>'+
            '<h2>'+current+'　'+esc(t.判词)+'</h2><p>'+esc(r.历史限定)+'</p>'+
            '<div class="caution">本组不能推出<br>'+esc(r.不外推)+'</div>'+
            (relations.length?'<h4>关系与旁证</h4>'+relations.join(''):'')+
            '<h4>'+esc(r.方式)+(t.manual?' · '+t.changes.length+' 个字段':' · 依原记录取项')+'</h4>'+
            (t.manual?'<p>'+esc(t.manual.依据)+'</p>'+t.changes.map(c=>'<div>'+esc(c.field)+'　'+esc(c.before??'缺项')+' → '+esc(c.after)+'</div>').join(''):'')+
            '<h4>来源记录 · '+t.refs.length+'</h4>'+t.refs.map(e=>{
                const x=e.row??e.node;
                const quote=x.quote??e.evidence?.quote??x.锚??x.锚点??x.核读依据??x.短引??x.录文??x.证据一??x.核对词??x.依据;
                return '<details><summary>'+esc(e.ref)+'</summary><pre>'+esc(JSON.stringify(e,null,2))+'</pre></details>'+
                    '<p>'+esc(quote??'展开核对原表')+'</p>';
            }).join('');
    }
    el('group').onchange=()=>{group=el('group').value;el('search').value='';draw();};
    el('search').oninput=()=>{group='';draw();};
    el('manual').onchange=draw;
    el('reset').onclick=()=>{group='';el('search').value='';el('manual').checked=false;draw();};
    document.onclick=e=>{
        const button=e.target.closest('button[data-id]');
        if (!button) return;
        current=button.dataset.id;
        if (button.classList.contains('ref')) {
            group=info(current).组;el('search').value='';el('manual').checked=false;
        }
        draw();
        document.querySelector('.active')?.scrollIntoView({block:'nearest'});
    };
    draw();
}

export function render(g=build()) {
    const result=compare(g);
    if (result.diff.length) throw Error('Resolve differences before exporting');
    const data=JSON.stringify({rows:g.rows,edges:g.edges,report:result.rows}).replaceAll('<','\\u003c');
    const html=String.raw `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline'">
<title>R80 · 关系作用证据图</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f3ee;color:#183a36;font:15px/1.65 system-ui,"Microsoft YaHei",sans-serif}
header{background:#133e38;color:#faf8ed;padding:22px max(4vw,16px)}
h1,h2,h3,h4,p{margin:0 0 10px}h1,h2{font-family:serif}h1{font-size:29px}header span{color:#d0ddc8}
nav,main{margin:18px auto;width:min(1250px,94%);display:flex;gap:14px;align-items:center;flex-wrap:wrap}
button,select,input{font:inherit;color:inherit;cursor:pointer;border:1px solid #ccdad2;background:white;border-radius:6px;padding:7px 12px}
input[type=search]{cursor:text;flex:1}select,input{max-width:100%}main{display:grid;grid-template-columns:1.5fr 1fr;align-items:start;gap:24px}
h3{font-weight:500;margin-top:20px}h4{margin-top:22px;color:#516661;border-top:1px solid #e1e1d8;padding-top:10px}
.row{text-align:left;width:100%;margin-bottom:6px;padding:12px 17px;border:1px solid #dfdfd3}
.active{border-color:#177063;box-shadow:inset 4px 0 #177063;background:#e8f2eb}
.row:hover,.ref:hover{background:#f8e7ce}small,#total{color:#516661;font-size:13px}
.path{display:grid;grid-template-columns:1fr minmax(50px,1fr) 1fr auto;align-items:center;gap:12px;margin-top:6px}
.path i{display:flex;align-items:center;gap:6px;font-style:normal;color:#786039;white-space:nowrap}
.path i:before,.path i:after{content:'';flex:1;height:1px;background:#b6ab8e}
.path em{font-style:normal;padding:2px 10px;border-radius:5px;background:#ecece2}
.nested{font-size:14px;color:#17564b}.ref{padding:2px 7px}
aside{padding:23px;background:white;position:sticky;top:12px;max-height:96vh;overflow:auto;border-radius:8px;overflow-wrap:anywhere}
.caution{background:#fbf4e6;border-left:3px solid #aa7132;padding:10px 12px;color:#77471d}
summary{cursor:pointer;color:#156a5d}pre{white-space:pre-wrap;font-size:13px;background:#f6f6f2;padding:8px}
@media(max-width:800px){main{display:block}aside{position:static;max-height:none;margin-top:14px}#list{max-height:45vh;overflow:auto}.path{gap:5px;font-size:14px}.row{padding:10px}}
</style>
<header><h1>关系作用证据图　<small style="color:#dfc899">R80</small></h1>
<span>19 组对照　/　141 个问题　/　142 条判读　/　168 次引证　 ·　既见材料，离线只读</span></header>
<nav><select id="group" aria-label="对照组"></select><input id="search" type="search" aria-label="全表搜索" placeholder="全表搜索案号、四柱、端点或判词">
<label><input type="checkbox" id="manual"> 仅校读</label><button id="reset">清空筛选</button><span id="total"></span></nav>
<main><section><h2 id="bar"></h2><small>选择判读查看依据。两端按句式排列，合、冲等不据列序定方向。</small><div id="list"></div></section>
<aside id="side" aria-live="polite"></aside></main></html>`;
    return html.replace('</html>',()=>'<script>('+viewer.toString()+')('+data+')</script></html>');
}
if (process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
    if (!process.argv[2]) throw Error('Specify a new HTML file path outside the site');
    writeFileSync(process.argv[2],render(),{flag:'wx'});
}
