"""Build and validate controlled and independently phrased panels. No encoder imports."""
import csv
import gzip
import hashlib
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from legacy import ROOT, near, norm

HERE=Path(__file__).resolve().parent
TOPICS='自己 出行 感情 外部 学业 子女 失物 钱财 工作 同辈'.split()
PEOPLE=['我 小裴 小满 小景','小燕 小沙 阿华 小麦','阿遥 阿松 小何 小星','东镇 西镇 南镇 北镇',
        '小晨 小瑜 阿珍 小玮','小柏 小月 小满 小舟','小汪 阿羽 小陆 阿铮','小安 小曹 老潘 阿惠',
        '小夏 阿杰 小范 老金','阿彦 阿英 小杜 小薛']
SPLITS=['train','dev','cal','test']
QUOTAS=[[15,3,5,8],[10,2,3,5],[5,1,2,2]]

def blocks(file):
    parts=[b.split() for b in (HERE/file).read_text().strip().split('\n\n')]
    assert [r[0] for r in parts]==TOPICS
    return parts

def hash_order(s):
    return hashlib.sha256(s.encode()).hexdigest()

def assign():
    cases=defaultdict(list)
    for i,(topic,*items) in enumerate(blocks('scenarios.txt')):
        assert len(items)==61
        for k,key in enumerate('/=+'):
            bank=sorted((x for x in items if key in x),key=hash_order)
            for split,n in zip(SPLITS,QUOTAS[k],strict=True):
                for j,case in enumerate(bank[:n]):
                    cases[split].append(dict(topic=topic,i=i,kind=k,case=case,j=j))
                bank=bank[n:]
            assert not bank
    return cases

# Auxiliary outcomes are exclusive to each M04 family, assigned before encoding.
EXTRA={
    'train': '领回押金 考到驾照 订到船舱 保住全勤 补办护照 搬进公寓 抢到包厢 拼成车队 留住客源 听到回音 拿到分红 找到房东 见到远亲 当上主编 赶上开学 领到补助 登上雪峰 通过初审 当上领队 约到牙医 租到仓库 借到礼服 拿下订单 得到举荐 赶到会场 追回尾款 约上教练 当选代表 拿回相机 凑够学分 找到车位 获准调休 接到父母 问到地址 认领行李 等到面签 找到新家'.split(),
    'dev': '约成饭局 转出户口 见到外婆 借到校服 进到内场 得到表彰 找回胸卡'.split(),
    'cal': '见到导师 租下铺子 收到请柬 找齐人手 买到商铺 领到工资 按时返岗 拿到退税 选上干部 接到通知 约好摄影师 赶到码头 出版画集'.split(),
    'test': '找到房客 当上班长 拿到样衣 买到机票 领到奖金 赶上首演 约到家教 留在乐团 拿到欠条 见到作者 拿到钥匙 约到工人 找回手表 领到证书 订到会所 当上店长 顺利毕业 分到宿舍 拿到津贴 收到行李'.split()
}

def render(split,item,extras):
    i,j,case,k=(item[key] for key in ('i','j','case','kind'))
    topic=TOPICS[i]
    style=SPLITS.index(split)
    n=i+j
    names=PEOPLE[i].split()
    a,b=names[n%4],names[(n+1)%4]
    family=topic+'-'+case.strip('+').split('/')[0].split('=')[0]
    sep=['，','','；','，','。'][(i+2*j+k)%5]
    end=['吗','不','么','吗'][n%4]
    rows=[]
    def add(label,text,*slots):
        assert (len(slots)>1)==(label[0]=='M')
        assert len(set(slots))==len(slots)
        assert len(rows)%2==int(len(slots)>1)
        rows.append(dict(topic=topic,family=family,id=f'{split}/{family}/{len(rows)}',variant=len(rows)//2,
                         panel=split,source='internal-controlled',review='single-author',case=case,
                         rel=label,slots=slots,count=len(slots),text=text,multi=len(slots)>1))
    if k==0:
        p,q=case.split('/')
        x,y=a+p,a+q
        first=[f'{a}能{p}{end}',f'{a}有没有可能{p}',f'{p}这事{a}办得到吗',f'看{a}有几成把握{p}'][style]
        last=[f'{a}能{q}{end}',f'{a}有希望{q}么',f'{a}能否{q}',f'{q}这件事{a}办得到不'][style]
        cond=[f'假如{a}能{p}',f'要是{a}可以{p}',f'算{a}已经{p}',f'就按{a}能{p}来算'][style]
        if n%2:
            add('S04',cond+sep+last,y)
            add('M06',first+sep+['能的话','如愿后','若成了','这事若成'][style]+last,x,y)
        else:
            add('S03',[f'{a}已经{p}',f'{a}说自己刚{p}',f'{a}确实{p}了',f'听说{a}已经顺利{p}'][style]+sep+last,y)
            add('M05',first+sep+last,x,y)
        if n%4==0:
            add('S01',first,x)
            extra=PEOPLE[(i+5)%10].split()[j%4]+'能不能'+next(extras)
            add('M04',first+sep+'还有'+extra,x,extra)
        elif n%4==1:
            add('S05',last+['这事先别看','这个先搁下','这件暂缓','这条不用回答'][style]+sep+first,x)
            add('M08',last+sep+first+sep+f'{b}能不能{p}',y,x,b+p)
        else:
            lead=[f'{a}能否{q}',f'{a}能不能{q}',f'{a}有没有机会{q}',f'{a}能不能{q}这件事'][style]
            add('S05',lead+['不问','先撇开','略过','放一边'][style]+sep+first,x)
            add('M01',lead+['也想问','也想算','请一并看','也占一下'][style]+sep+first,y,x)
    elif k==1:
        p,q=case.split('=')
        early,same,later=[('这一次','这回','下回'),('首轮','头一轮','第二轮'),
                          ('第一次','初次','第二次'),('头一回','首次','第二回')][style]
        start=[f'{a}{early}能{p}{end}',f'{early}{a}有希望{p}吗',
               f'{a}在{early}能否{p}',f'{early}轮到{a}时能不能{p}'][style]
        def tail(time):
            return [f'{time}能{q}么',f'{time}能不能{q}',f'{time}有望{q}吗',f'{q}在{time}有戏吗'][style]
        add('S02',start+sep+tail(same),a+early+p)
        add('M03',start+sep+tail(later),a+early+p,a+later+p)
        lead=[f'{a}能{q}吗',f'{a}有机会{q}么',f'{a}能否{q}',f'想知道{a}能不能{q}'][style]
        def again(who):
            return [f'{who}能{p}吗',f'{who}能否{p}',f'{who}有望{p}不',f'再问一句{who}有希望{p}吗'][style]
        add('S02',lead+sep+again(a),a+p)
        add('M02',lead+sep+again(b),a+p,b+p)
    else:
        p=case[1:]
        both=a+'和'+b
        joint=[f'{both}一起能{p}{end}',f'靠{both}联手能否{p}',f'{both}合作有望{p}么',f'让{both}合力去做能不能{p}'][style]
        several=[f'{both}各自能{p}{end}',f'{both}分开做各能否{p}',f'{both}各做各的有望{p}么',f'让{both}分头去做各能不能{p}'][style]
        add('S06',joint,both+'合力'+p)
        add('M07',several,a+p,b+p)
        if n%2:
            add('S07',[f'{both}谁更有希望{p}',f'要{p}选{a}还是{b}好',f'{p}这件事{both}谁更稳妥',f'只能挑一个去{p}该选{a}还是{b}'][style],both+'比较'+p)
        else:
            add('S08',[f'{a}能{p}吗{sep}指的是独自做',f'想问{a}能不能{p}{sep}限定一个人做',
                       f'只看单独做的情况{sep}{a}能否{p}',f'{a}有没有把握{p}{sep}我说的是没人搭手的情况'][style],a+'独自'+p)
        add('M02',[f'{a}能{p}吗{sep}{b}呢',f'{a}有望{p}吗{sep}换成{b}呢',
                   f'{a}可以{p}么{sep}{b}也行么',f'{p}的话{a}办得到不{sep}{b}又如何'][style],a+p,b+p)
    if split=='cal':
        # Alternate independently of relation parity, while balancing each pair of topics.
        return rows[:2]+[rows[2+((n+i//2)%2)]]
    return rows

def prose():
    result=[]
    for topic,block in zip(TOPICS,(HERE/'prose.txt').read_text().strip().split('\n\n'),strict=True):
        title,*lines=block.splitlines()
        assert title==topic and len(lines)==10
        for n,line in enumerate(lines):
            tag,body=line.split(' ',1)
            text,answer=body.split('|')
            slots=answer.split('/')
            assert (tag[0]=='M')==(len(slots)>1)
            key='prose/'+topic+'/'+str(n)
            result.append(dict(id=key,family=key,topic=topic,source='internal-prose',review='single-author',
                       panel='prose',rel=tag,text=text,slots=slots,count=len(slots),multi=len(slots)>1))
    return result

def main():
    data={}
    stats={}
    for split,items in assign().items():
        extras=iter(EXTRA[split])
        data[split]=[r for s in items for r in render(split,s,extras)]
    data['prose']=prose()
    rows=[r for rs in data.values() for r in rs]
    assert len(set(r['family'] for r in rows))==710
    for split,total in zip(['train','dev','cal','test','prose'],[1200,240,300,600,100],strict=True):
        rs=data[split]
        assert len(rs)==len(set(r['text'] for r in rs))==total
        assert len(set(r['topic'] for r in rs))==10 and sum(r['multi'] for r in rs)==total//2
        stats[split]=dict(n=total,families=len(set(r['family'] for r in rs)),labels=Counter(r['rel'] for r in rs))
        assert set(stats[split]['labels'])=={f'{type_}{i:02}' for type_ in 'SM' for i in range(1,9)}
        for y in (0,1):
            words=[r['text'] for r in rs if r['multi']==y]
            stats[split][str(y)]=[sum(x)/len(words) for x in [[len(t) for t in words],
              [len(re.findall('[，、；。]',t)) for t in words],[len(re.findall('吗|么|呢|能否|能不能|有望',t)) for t in words]]]
    with gzip.open(ROOT/'coverage.csv.gz','rt',encoding='utf8') as f:
        old=list(csv.DictReader(f))
    for r in old:
        r['old']=True
    conflicts=[]
    for a,b,d in near(old+rows):
        if b.get('old') or (not a.get('old') and a['family']==b['family']): continue
        conflicts.append((a['text'],b['text'],round(d,3)))
    assert not conflicts,conflicts[:10]
    assert len(set(norm(r['text']) for r in rows))==len(rows)
    data['old']=[dict(id=r['id'],family=r['family'],text=r['text'],multi=bool(int(r['multi']))) for r in old if r['split']=='train']
    previous=json.loads(gzip.decompress((ROOT/'decisions.json.gz').read_bytes()))
    data['hist']=[{k:r.get(k) for k in ('id','text','multi','topic','family','rel','panel')} for r in
                  previous['hist']+previous['fresh']+previous['three']]
    assert len(data['hist'])==3310 and len(data['old'])==1792
    for i,r in enumerate(data['hist']):
        if i>=3180:
            r['panel']='requestSet130'
        r['norm']=norm(r['text'])
    payload=json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()
    Path('out/panels.json.gz').write_bytes(gzip.compress(payload,mtime=0))
    stats['sha256']=hashlib.sha256(payload).hexdigest()
    Path('out/corpus.json').write_text(json.dumps(stats,ensure_ascii=False))
    with gzip.open('out/corpus.csv.gz','wt',encoding='utf-8-sig',newline='') as f:
        fields=['id','topic','family','panel','variant','rel','count','multi','slots','text','case','source','review']
        w=csv.DictWriter(f,fieldnames=fields)
        w.writeheader()
        for r in rows:
            w.writerow({**r,'slots':' / '.join(r['slots'])})

if __name__=='__main__':
    main()
