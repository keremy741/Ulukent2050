"""Sürdürülebilir Şehirler/Ulukent | Dengeli dönüşüm, 10 turluk kontrollü deney.
Python 3.12. Kaynak: keremy741/Ulukent2050, ba2b1b5de45c75ee3b2d304e210564fbab13c6a9, public/index.html.
Tek dosyadır. Başka bir paket, ağ bağlantısı veya oyuncu verisi gerekmez.
Çalıştırma: python deney.py [çıktı-klasörü]
"""
from pathlib import Path
import sys, random, csv, statistics, math
KEYS = ["water","power","farm","nature","access","housing"]
LINKS = {"water":["nature","farm","housing","access"],"power":["housing","water","nature","access"],"farm":["nature","water","housing","access"],"nature":["water","farm","access","housing"],"access":["housing","nature","farm","power"],"housing":["farm","access","water","power","nature"]}
# Her satırdaki altı sayı KEYS sırasındadır. Şok, ardından [kart, maliyet, etki].
EVENTS = {
    "flood": [[-8,0,0,-2,-6,-3],[["XF1",6,[8,0,0,0,4,2]],["XF2",11,[10,1,0,0,5,0]],["XF3",13,[7,0,0,6,2,1]],["XF4",8,[5,0,0,0,2,3]],["XF5",0,[0,0,0,0,2,1]]]],
    "power": [[-1,-10,0,0,-3,-4],[["XP1",5,[0,7,0,0,2,4]],["XP2",11,[0,11,0,0,3,2]],["XP3",13,[0,9,0,2,1,3]],["XP4",3,[0,5,0,0,1,2]],["XP5",0,[0,0,0,0,1,2]]]],
    "slope": [[-4,0,0,-2,-3,-8],[["XL1",4,[2,0,0,0,2,5]],["XL2",12,[5,0,0,0,2,10]],["XL3",9,[4,0,2,6,0,4]],["XL4",7,[2,0,0,1,0,6]],["XL5",0,[0,0,0,0,1,2]]]],
    "leak": [[-9,-1,-3,0,0,-3],[["XW1",6,[9,2,0,0,1,0]],["XW2",9,[8,0,0,2,0,2]],["XW3",11,[10,0,0,0,2,4]],["XW4",4,[6,1,0,0,0,2]],["XW5",0,[2,0,0,0,0,1]]]],
}
CONDITIONS = {"temel": (-1,13,6), "dusuk_baski": (0,13,6), "yuksek_baski": (-2,13,6),
              "dusuk_etki": (-1,10,5), "yuksek_etki": (-1,16,7)}
WEIGHTS = [(0.65,0.35,0.15),(0.80,0.20,0.10),(0.50,0.50,0.20),(0.65,0.35,0)]
SEEDS = range(202601,202631)
def limit(n):
    return min(100,max(0,n))

def raw(v, w=WEIGHTS[0]):
    a,b,c=w
    return limit(a*(sum(v)/6)+b*min(v)-c*(max(v)-min(v)))

def rounded(x):
    return math.floor(x+0.5)

def scenario(seed):
    """Her koşul ve strateji için aynı engel dizisini kur."""
    rng=random.Random(seed)
    forced=rng.randrange(10)
    events={}
    deck=[]
    for turn in range(10):
        if turn==forced or rng.random()<0.1:
            if not deck:
                deck=list(EVENTS)
                rng.shuffle(deck)
            events[turn]=deck.pop()
    return events

def investments(v,budget,primary,secondary):
    cost,scale=(8,1) if budget>=8 else (5,.75) if budget>=5 else (0,.3)
    for i in sorted(range(6),key=v.__getitem__):
        if v[i]>min(v)+15:
            continue
        j=min((KEYS.index(k) for k in LINKS[KEYS[i]]),key=v.__getitem__)
        delta=[0]*6
        delta[i]=max(1,rounded(primary*scale))
        delta[j]=max(1,rounded(secondary*scale))
        yield 'B_'+KEYS[i]+'_'+KEYS[j],cost,delta

def value(v,n,t,budget,cost):
    weakest=0.0
    for a,b in zip(v,n):
        weakest+=(b-a)*(1+(max(v)-a)/20)
    weakest/=6
    reserve=max(0,(9-t)*4-(budget-cost+5))
    return raw(n)-raw(v)+.55*weakest+.35*(min(n)-min(v))-.18*cost-.12*reserve

def play(seed,policy,condition):
    pressure,main,side=CONDITIONS[condition]
    events=scenario(seed)
    rng=random.Random(seed+100000)
    v=[50]*6
    budget=100
    turns=[]
    for t in range(10):
        ev=events.get(t,'')
        if ev:
            shock,cards=EVENTS[ev]
            v=[limit(a+b) for a,b in zip(v,shock)]
        else:
            cards=investments(v,budget,main,side)
        moves=[]
        for card,cost,delta in cards:
            if cost>budget:
                continue
            n=[limit(a+b+pressure) for a,b in zip(v,delta)]
            worth=value(v,n,t,budget,cost)
            metric={'A':(n[2],),'B':(n[0]+n[1],),'C':(),
                    'D':(min(n),min(n)-max(n),sum(n))}[policy]
            moves.append((metric+(worth,-cost),card,cost,n))
        if ev:
            moves.sort(key=lambda m:m[0][-2:],reverse=True)
        _,card,cost,v=rng.choice(moves) if policy=='C' else max(moves,key=lambda m:m[0])
        budget+=5-cost
        assert budget>=0 and all(0<=a<=100 for a in v)
        turns.append([condition,seed,policy,t+1,ev,card,cost,budget,*v,rounded(raw(v))])
    return [condition,seed,policy,len(events),budget,*v,min(v),max(v)-min(v),*[rounded(raw(v,w)) for w in WEIGHTS]],turns

def write(path,header,rows):
    with path.open('w',newline='',encoding='utf-8') as f:
        out=csv.writer(f,lineterminator='\n')
        out.writerow(header)
        out.writerows(rows)

def main(out):
    out.mkdir(exist_ok=True,parents=True)
    finals,turns=[],[]
    for condition in CONDITIONS:
        for seed in SEEDS:
            for p in 'ABCD':
                row,hist=play(seed,p,condition)
                finals.append(row)
                if condition=='temel':
                    turns.extend(hist)
    assert len(finals)==600 and len(turns)==1200
    write(out/'sonuclar.csv',['kosul','tohum','strateji','engel','butce',*KEYS,'en_dusuk','fark','puan','agirlik2','agirlik3','cezasiz'],finals)
    write(out/'turlar.csv',['kosul','tohum','strateji','tur','engel','kart','maliyet','butce',*KEYS,'puan'],turns)
    for condition in CONDITIONS:
        for p in 'ABCD':
            rows=[r for r in finals if r[0]==condition and r[2]==p]
            assert len(rows)==30
            nums=[statistics.mean(r[i] for r in rows) for i in [13,7,11,12,4,14,15,16,3]]
            print(condition,p,*[round(x,3) for x in nums],round(statistics.stdev(r[13] for r in rows),3))
if __name__=='__main__':
    main(Path(sys.argv[1] if len(sys.argv)>1 else 'tekrar'))
