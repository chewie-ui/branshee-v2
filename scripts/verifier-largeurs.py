# Règle : toutes les pages de l'app ont la même largeur. Mesure les blocs visibles de chaque page (copie locale sur 3111, compte de démo).
# Liste des pages : find src/app/app -name page.tsx | sed 's,src/app/app,,;s,/page.tsx,,' | grep -v "\[" > /tmp/pages-app.txt
import re,sys
from playwright.sync_api import sync_playwright
pw=re.search(r'DEMO_PASSWORD\s*=\s*(?:process\.env\.\w+\s*\?\?\s*)?["\']([^"\']+)',open('/home/claude/branshee-v2/scripts/seed.ts').read()).group(1); B='http://pro.skydev.localhost:3111'
JS="""()=>{const m=document.querySelector('main'); if(!m) return ['pas de main'];
const cs=getComputedStyle(m), R=m.getBoundingClientRect().right-parseFloat(cs.paddingRight), L=m.getBoundingClientRect().left+parseFloat(cs.paddingLeft);
const bg=getComputedStyle(document.body).backgroundColor, out=[], bl=[];
const walk=e=>{for(const c of e.children){const r=c.getBoundingClientRect(),s=getComputedStyle(c); if(s.display==='none'||s.visibility==='hidden'||s.position==='fixed') continue; if(r.width>260&&r.height>40&&(s.backgroundColor!=='rgba(0, 0, 0, 0)'&&s.backgroundColor!==bg||parseFloat(s.borderTopWidth)>0&&parseFloat(s.borderLeftWidth)>0)) bl.push([r,c]); else walk(c);}}; walk(m);
for(const [r,c] of bl){ if(R-r.right>24 && r.height>64 && !bl.some(([q])=>q.left>=r.right-1&&q.top<r.bottom&&q.bottom>r.top)) {const row=bl.filter(([q])=>q.top<r.bottom&&q.bottom>r.top); const v=[...m.querySelectorAll('*')].some(x=>{const q=x.getBoundingClientRect(); return q.width>0&&q.left>=r.right-1&&q.top<r.bottom&&q.bottom>r.top&&!x.children.length&&getComputedStyle(x).position!=='fixed'}); if(!v) out.push(`${Math.round(r.left-L)}→${Math.round(r.right-L)} sur ${Math.round(R-L)} « ${(c.innerText||'').trim().replace(/\\s+/g,' ').slice(0,45)} »`)}}
return [Math.round(L)+'-'+Math.round(R),...out.slice(0,4)]}"""
with sync_playwright() as p:
    b=p.chromium.launch(args=["--host-resolver-rules=MAP *.localhost 127.0.0.1"]); g=b.new_context(viewport=dict(width=1500,height=1000),locale='fr-BE').new_page()
    g.goto(B+'/connexion'); g.wait_for_timeout(1200); g.fill('input[type=email]','claire@cabinet-horizon.example'); g.fill('input[type=password]',pw); g.keyboard.press('Enter'); g.wait_for_url(lambda u:'connexion' not in u); g.wait_for_timeout(800)
    P=[l.strip() for l in open('/tmp/pages-app.txt') if l.strip()] if len(sys.argv)<2 else sys.argv[1:]
    seen=set(P); extra=[]
    def one(u):
        try: g.goto(B+u,wait_until='load',timeout=20000); g.wait_for_timeout(450)
        except Exception as e: print('ERR',u); return
        r=g.evaluate(JS); fin=g.url.replace(B,'')
        if len(r)>1: print(u, '' if fin==u else '→'+fin, r[0]); [print('     ',x) for x in r[1:]]
        W.setdefault(r[0],[]).append(u)
        for h in g.evaluate("[...document.querySelectorAll('main a[href],aside a[href],nav a[href]')].map(a=>a.getAttribute('href'))"):
            h=h.replace('/app/','/',1) if h.startswith('/app/') else h
            k=re.sub(r'[0-9a-f]{8}-[0-9a-f-]{27}','ID',h)
            if 'ID' in k and h.startswith('/') and k not in seen and not re.search('export|download|pdf|media|api',h): seen.add(k); extra.append(h)
    W={}
    for u in P: one(u)
    if len(sys.argv)<2:
        i=0
        while i<len(extra) and i<90: one(extra[i]); i+=1
    print({k:len(v) for k,v in W.items()}, 'pages', len(seen)); print({k:v[:6] for k,v in W.items() if len(v)<15})
