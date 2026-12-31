// A projection reads a named clause of a selected record, never a chart prediction.
// Missing fields remain absent until explicitly supplied by a cited annotation.
export const columns=['阶段','语境','维度','主体','动作','对象','判词'];
function clause(维度,主体,动作,对象,判词) {
    return {维度,主体,动作,对象,判词};
}
function frame(label) {
    if (['初看','复按','复评','复判','设换月时'].includes(label)||label?.endsWith('设式'))
        return {阶段:'原局',语境:({初看:'初评',复按:'复评',复判:'复评',设换月时:'月时易位设式'})[label]??label};
    return {阶段:/^[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]{2}$/.test(label)?label+'运':label,语境:'本案'};
}
const typed=x=>{
    if (!x) return;
    if (/^[年月日时].$/.test(x)) return x;
    if (/^[运岁].$/.test(x)) return x[0]+':'+x[1];
    if (/^[金木水火土]$/.test(x)) return '类:'+x;
    if (/^两.$/.test(x)) return '组:'+x;
    if (/^[官印身杀煞财伤]$/.test(x)) return '职:'+x;
    return ({露财:'职:财',财星:'职:财',亥水之生:'类:亥水',水生:'类:水',巳戌:'组:巳戌',
        丙丁:'组:丙丁',戌中丁:'藏:戌中丁',地支:'类:地支',本局:'职:身'})[x];
};
function position(s,symbol) {
    const matches=s.四柱.split('|').flatMap((p,i)=>p.includes(symbol)?['年月日时'[i]+symbol]:[]);
    return matches.length===1?matches[0]:undefined;
}
const state=x=>({已行:'行',明行:'行',否:'未行',行:'行',未行:'未行',未断:'未断',让步:'让步',表象:'表象',分工:'分工'})[x];
const results={
    '生/贴生':['作用','行'],'克/克':['作用','行'],'生/病':['取用','忌'],'对/两停':['承载','两停'],
    '合/阻生':['关系','成立'],'生/不能':['作用','受阻'],'破/能破':['能力','能'],
    '制/已行':['作用','行'],'通根/时禄':['根气','有根'],'通根/明言':['根气','有根'],
    '受/明受':['承接','受'],'受/不受':['承接','不受'],'冲/去':['作用','行','冲去'],
    '取用/喜':['取用','喜','取'],'坏/忌':['取用','忌'],'合/财去':['关系','成立'],
    '生/明言':['作用','行'],'克/待校':['作用','待校'],'以为根/明言':['根气','有根','通根'],
    '克去/明言':['作用','行'],'生根/得地':['根气','有根','得根'],'身势/弱':['承载','弱'],
    '制煞/太过':['程度','太过','制'],'卫/明言':['作用','行'],'破/不破':['作用','未行'],
    '破/破':['作用','行'],'攻/攻':['作用','行']
};
function old(item,scope) {
    const {refs:[{node:n,related:d},other],取项:part}=item;
    const r=n.refs;
    const actor=id=>{
        const p=d[id];
        return p.kind==='participant'?'年月日时'[p.index]+p.symbol:typed(p.wording);
    };
    function edge(key,filter) {
        const matches=scope.filter(e=>e.refs[0].node&&filter(e.refs[0].node,key));
        if (matches.length!==1) throw Error('Ambiguous edge '+key);
        return '@'+matches[0].号;
    }
    const byId=(n,k)=>n.id===k||n.refs?.path===k;
    const pair=k=>edge(k,(n,key)=>n.kind==='combination-reading'&&n.refs.subject===key);
    if (part==='干预'||n.kind==='evidence') return {};
    switch(n.kind) {
    case 'combination-reading': {
        const ids=[...d[r.subject].refs.members];
        if (other?.node?.refs.from===ids[1]) ids.reverse();
        return clause('关系',actor(ids[0]),'合',actor(ids[1]),n.state==='明断合'?'成立':undefined);
    }
    case 'transformation': {
        const product=d[r.products[0]]?.element;
        if (r.products.length>1) throw Error('Multiple products');
        return clause('合化',pair(r.subject),'化',product&&'产:'+product,
            product&&n.state==='化'+product?'成化':n.state==='不化'?'不化':undefined);
    }
    case 'transformation-review':
        return n.verdict==='仅相合'?clause('合化',pair(r.subject),'化',undefined,'未断'):{};
    case 'consequence': {
        const p=d[d[r.transformation].refs.products[0]];
        return {主体:'产:'+p.element};
    }
    case 'function-reading': {
        const p=d[r.path],use=n.state==='取用肯定';
        return clause(use?'取用':'作用',actor(p.refs.from),use?undefined:p.predicate,actor(p.refs.to),use?'取':state(n.state));
    }
    case 'context-relation': {
        const [a,b]=[...r.members].sort();
        return clause('关系',actor(a),n.wording,actor(b),({复起:'复引',可解:'可解',已断:'成立'})[n.state]);
    }
    case 'relation-intervention':
    case 'intervention': {
        const [verb,status]=n.kind==='intervention'?['阻','明指']:({可解:['解','可解'],复引:['引','明指']})[n.wording];
        return clause('干预',edge(r.cause,byId),verb,edge(r.affectedPath??r.affectedRelation,byId),status);
    }
    default: {
        if (!n.kind.endsWith('-claim')) throw Error('Unknown graph claim '+n.id);
        const verb=n.action??n.predicate;
        if (verb==='载'&&n.state==='不载') return clause('根气',actor(r.to),'托根',actor(r.from),n.state);
        const [layer,status,action=verb]=results[verb+'/'+n.state]??[];
        return clause(layer,actor(r.from),action,actor(r.to),status);
    }
    }
}

function recent({s,取项:p,refs:[{row:r,ref}]}) {
    const tag=ref.split('.').slice(0,2).join('.');
    switch(tag) {
    case '67.claims': return clause('能力',typed(r.主体),r.作用,typed(r.对象),r.判语);
    case '68.controls': return clause('作用',typed(r.施者),r.关系,typed(r.受者),state(r.状态));
    case '69.evidence': return clause(r.作用==='冲'?'关系':'作用',typed(r.施者),r.作用,typed(r.对象),state(r.判语));
    case '70.contrasts': return clause('作用',typed(r.B),'生',typed(r.C),state(r.出));
    case '71.pairs':
        if (p==='前段') return {...frame(r.前段),...clause('作用',typed(r.施者),r.前辞,typed(r.受者),r.前辞==='破'?'行':undefined)};
        return {...frame(r.后段),...clause('损益',typed(r.施者),'伤',typed(r.受者),r.受方==='不伤'?'免伤':undefined)};
    case '72.routes': {
        if (p==='损益') return clause('损益',typed(r.施者),'伤',typed(r.受者),({伤尽:'受损',不伤:'免伤'})[r.损益]);
        const [verb,x]=r.受者所涉功能, absent=r.功能判语==='无对象';
        return clause(absent?'形式':'能力',typed(r.受者),verb,absent?'缺:'+x:position(s,x),r.功能判语);
    }
    case '73.routes':
        if (p==='介入') return clause('作用',typed(r.A),r.干预,typed(r.B),state(r.前项));
        return clause('作用',typed(r.B),undefined,typed(r.C),r.后项==='不受克'?'免克':state(r.后项));
    case '74.routes':
        if (p==='介入') return clause('关系',typed(r.前端),r.介入,typed(r.中间端),r.介入==='合'?'成立':undefined);
        if (p==='下段') return clause('作用',typed(r.中间端),r.下游判语.slice(2),typed(r.下游对象),
            r.下游判语.startsWith('不能')?'受阻':undefined);
        return {};
    case '75.paths':
        if (p==='前段') return {...frame(r.早段),...clause('作用',typed(r.早源),undefined,undefined,undefined)};
        return frame(r.后段);
    case '76.routes': {
        const [a,verb]=r.原作用,from=typed(a)??position(s,a);
        if (p==='原路') return clause(verb==='冲'?'关系':'作用',from,verb,typed(r.受者),
            verb==='冲'&&r.原路==='明行'?'成立':state(r.原路));
        if (p==='损益') return clause('损益',from,undefined,typed(r.受者),({免:'免伤',同职损:'受损'})[r.损益]);
        return {};
    }
    case '77.blocked':
        if (p==='受阻') return clause('作用',typed(r.施),r.录文[2],typed(r.援端),r.录文.startsWith('不能')?'受阻':undefined);
        return {};
    case '77.routes':
        if (p==='援助') return clause('作用',typed(r.援者),undefined,typed(r.援端)??position(s,r.援端),state(r.援判));
        if (p==='下段') return clause('作用',typed(r.下段[0]),r.下段[1],typed(r.下段[2])??position(s,r.下段[2]),state(r.下判));
        return {};
    case '78.returning':
        if (p==='同字') return clause('形式',r.原干+r.运字,'同字','运:'+r.运字,'成立');
        return clause('关系','运:'+r.运字,r.对读,undefined,undefined);
    case '78.roles': {
        if (p==='分工一'||p==='分工二') {
            const [verb,x]=r.新路.split('及')[p==='分工一'?0:1];
            return clause('作用',typed(r.起点),verb,typed(x),state(r.新判));
        }
        if (['旧路','新路','旧评'].includes(p)) {
            const path=p==='新路'?r.新路:r.旧路,status=p==='新路'?r.新判:r.旧判;
            return clause(p==='旧评'?'取用':'作用',typed(r.起点),path[0],typed(path.slice(1))??position(s,path.slice(1)),
                status==='为忌'?'忌':state(status));
        }
        return {};
    }
    case '78.readings': return {语境:'设式'};
    default: throw Error('Unsupported record '+tag);
    }
}

export function project(item,scope) {
    const [{node,row},second]=item.refs;
    const label=node?(node.stage??second?.node?.stage??'原局'):
        (row.阶段??row.时段??row.语境??(item.refs[0].ref.startsWith('78.roles.')?row.层次:undefined));
    return {...frame(label),...(node?old(item,scope):recent(item))};
}
