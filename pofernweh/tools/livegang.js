#!/usr/bin/env node
// Schaltet die Vorschau auf Livebetrieb. Aufruf im Projektordner:
//   node tools/livegang.js https://www.deine-domain.de
// Bricht ab, solange Platzhalter im Impressum stehen oder kein Händler mit Bestelllink eingetragen ist.
const fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');
const domain=(process.argv[2]||'').replace(/\/+$/,'');
if(!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)){console.error('Bitte die Domain angeben, zum Beispiel: node tools/livegang.js https://www.pofernweh.de');process.exit(1)}
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const offen=[];
for(const f of ['impressum/index.html','datenschutz/index.html','so-bestellst-du/index.html','nutzungsbedingungen/index.html'])if(read(f).includes('class="todo"'))offen.push(f+': Platzhalter in gelben Klammern ausfüllen');
const w={};
try{new Function('window',read('partner.js'))(w)}catch(e){offen.push('partner.js: Syntaxfehler, bitte prüfen ('+e.message+')')}
const https=u=>{try{return new URL(u).protocol==='https:'}catch{return false}};
const mitLink=Object.entries(w.PF_PARTNER||{}).filter(([,p])=>https(p?.url));
if(!offen.some(o=>o.startsWith('partner.js'))&&!mitLink.length)offen.push('partner.js: noch kein Händler mit Bestelllink eingetragen');
for(const [id,p] of mitLink){const fehlt=['haendler','preis','versand','lieferzeit'].filter(k=>!p[k]);if(fehlt.length)offen.push('partner.js: bei '+id+' fehlt '+fehlt.join(', '))}
// Ein bestellbares Modell darf nirgends mehr als Entwurf beschrieben sein.
const alle=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>['.git','tools','assets','reisevorschau'].includes(e.name)?[]:e.isDirectory()?alle(path.join(d,e.name)):e.name==='index.html'?[path.join(d,e.name)]:[]);
const zusatz={tropenstrahl:/Aufhängung[^.<]{0,40}Entwurf|Den Entwurf im Bad|haben wir ihn noch nicht getestet/,reisewelle:/Fürs Handgepäck gedacht, Maße noch offen|Modelle sind noch in Planung|Reisebidets plant PoFernweh/,handwelle:/Im Gepäck, Maße noch offen|Modelle sind noch in Planung|Reisebidets plant PoFernweh|Handwelle ist als [^.<]*gedacht/};
const kurz=(x,i,j=i)=>{if(Math.abs(j-i)>160)j=i;const a=Math.max(0,Math.min(i,j)-80),b=Math.min(x.length,Math.max(i,j)+60);let s=x.slice(a,b);if(a>0)s='… '+s.replace(/^\S*\s+/,'');if(b<x.length)s=s.replace(/\s+\S*$/,'')+' …';return s.trim()};
const umfeld=(t,m)=>{const a=Math.max(t.lastIndexOf('>',m.index),t.lastIndexOf('"',m.index))+1,e=t.slice(m.index+m[0].length).search(/[<"]/),b=e<0?t.length:m.index+m[0].length+e;
 const wo=/alt="$/.test(t.slice(0,a))?'Bildbeschreibung: ':/content="$/.test(t.slice(0,a))?'Seitenbeschreibung im Kopf: ':'';
 return wo+kurz(t.slice(a,b).replace(/\s+/g,' '),m.index-a)};
for(const [id] of mitLink){
 if(!fs.existsSync(path.join(root,'produkte',id,'index.html'))){offen.push("partner.js: unbekanntes Modell '"+id+"'");continue}
 const name=id[0].toUpperCase()+id.slice(1);
 const re=new RegExp('Entwurf (des|der|für die|für den) '+name+'|'+name+'s?(?:(?!Tropenstrahl|Reisewelle|Handwelle)[^.<"]){0,60}(ist|als) (unser |ein |der )?Entwurf');
 const eigene=read('produkte/'+id+'/index.html').split('<section class="wrap subrows"')[0].replace(/alt="[^"]*"/g,m=>m.includes(name)?m:'');
 const me=/Entwurf|noch offen|noch erprobt|noch nicht festgelegt/.exec(eigene);
 if(me)offen.push('produkte/'+id+'/: Seite nennt das Modell noch Entwurf, obwohl es bestellbar ist („'+umfeld(eigene,me)+'“)');
 const reise=id!=='tropenstrahl';
 for(const f of alle(root)){
  const t=fs.readFileSync(f,'utf8');
  // Jeder Textblock (Karte, Frage, Listenpunkt, Zeile), der das Modell nennt und noch von Entwurf oder offenen Daten spricht.
  const stellen=[];
  t.slice(t.indexOf('<main')).split(/<(?=a |article|li|details|tr|section|p[ >])/).forEach(c=>{
   if(/class="[^"]*b-read/.test(c.slice(0,80)))return;
   const x=c.replace(/^[^<>]*>/,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
   const w=[...x.matchAll(/Entw[uü]rf|in Planung|noch offen|noch nicht fest|Noch nicht bestellbar|schon zu kaufen/g)];
   if((x.includes(name)||(reise&&/[Bb]eide|Reisebidets plant/.test(x)))&&w.length){const n=x.indexOf(name),i=n<0?w[0].index:w.map(m=>m.index).sort((p,q)=>Math.abs(p-n)-Math.abs(q-n))[0];stellen.push(kurz(x,i,n<0?i:n))}
  });
  for(const r of [re,zusatz[id]]){const m=r?.exec(t);if(m&&!stellen.some(s=>s.includes(m[0])))stellen.push(umfeld(t,m))}
  for(const st of new Set(stellen))offen.push(path.relative(root,f)+': beschreibt '+name+' noch als Entwurf („'+st+'“)');
 }
}
if(mitLink.length)for(const f of alle(root)){const t=fs.readFileSync(f,'utf8'),m=/drei (PoFernweh-E|Produkte)ntwürfe|(drei|[Aa]lle|[Bb]eide)[^.<"]{0,25}Modelle sind (noch )?Entwürfe/.exec(t);if(m)offen.push(path.relative(root,f)+': nennt alle Modelle noch Entwürfe („'+umfeld(t,m)+'“)')}
if(mitLink.length>=3)for(const f of alle(root))if(/[Ee]ntw[uü]rf/.test(fs.readFileSync(f,'utf8')))offen.push(path.relative(root,f)+': spricht noch von Entwürfen, obwohl alle Modelle verlinkt sind');
if(mitLink.length)for(const f of alle(root))if(/<main[\s\S]*(?:Bestellen noch nicht möglich|kein Händler dabei)/.test(fs.readFileSync(f,'utf8')))offen.push(path.relative(root,f)+': sagt noch, Bestellen sei nicht möglich');
if(offen.length){console.error('Noch nicht bereit für den Livegang:\n- '+offen.join('\n- '));process.exit(1)}
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>['.git','tools','assets'].includes(e.name)?[]:e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
const urls=[];
for(const f of walk(root).filter(f=>f.endsWith('index.html'))){
 const rel='/'+path.relative(root,f).split(path.sep).join('/').replace(/index\.html$/,'');
 if(rel.startsWith('/reisevorschau'))continue; // bleibt Entwurf und gesperrt
 let s=fs.readFileSync(f,'utf8');const url=domain+rel;
 s=s.replace(/<title>Vorschau · /,'<title>').replace('content="noindex,nofollow,noarchive"','content="index,follow"');
 s=s.replace(/<div class="pf-banner">/,'<div class="pf-banner" hidden>');
 s=s.replace(/content="[^"]*\/assets\/teilen\.jpg"/,'content="'+domain+'/assets/teilen.jpg"');
 s=s.replace(/<link rel="canonical"[^>]*><meta property="og:url"[^>]*>/,'').replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\n?/,'');
 s=s.replace('<link rel="icon"','<link rel="canonical" href="'+url+'"><meta property="og:url" content="'+url+'"><link rel="icon"');
 {
  const crumb=s.match(/<nav class="wrap crumb"[^>]*>([\s\S]*?)<\/nav>/);
  const ld=[];
  if(crumb){const items=[...crumb[1].matchAll(/<a href="([^"]*)">([^<]*)<\/a>|<span aria-current="page">([^<]*)<\/span>/g)].map((m,i)=>({'@type':'ListItem',position:i+1,name:m[2]||m[3],item:domain+(m[1]||rel)}));ld.push({'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:items})}
  if(/^\/ratgeber\/.+/.test(rel)){const h=(s.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)||[])[1]?.replace(/<[^>]+>/g,'');ld.push({'@context':'https://schema.org','@type':'Article',headline:h,inLanguage:'de',mainEntityOfPage:url,publisher:{'@type':'Organization',name:'PoFernweh'}})}
  if(rel==='/')ld.push({'@context':'https://schema.org','@type':'WebSite',name:'PoFernweh',url:domain+'/',inLanguage:'de'});
  if(ld.length)s=s.replace('</head>','<script type="application/ld+json">'+JSON.stringify(ld)+'</script>\n</head>');
 }
 fs.writeFileSync(f,s);if(!['/impressum/','/datenschutz/','/nutzungsbedingungen/'].includes(rel))urls.push(url);
}
fs.writeFileSync(path.join(root,'sitemap.xml'),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.sort().map(u=>' <url><loc>'+u+'</loc></url>').join('\n')+'\n</urlset>\n');
fs.writeFileSync(path.join(root,'robots.txt'),'User-agent: *\nAllow: /\n\nSitemap: '+domain+'/sitemap.xml\n');
const v=JSON.parse(read('vercel.json'));v.headers[0].headers=v.headers[0].headers.filter(h=>h.key!=='X-Robots-Tag');
if(!v.headers.some(h=>h.source==='/reisevorschau/(.*)'))v.headers.push({source:'/reisevorschau/(.*)',headers:[{key:'X-Robots-Tag',value:'noindex, nofollow'}]});
fs.writeFileSync(path.join(root,'vercel.json'),JSON.stringify(v,null,1)+'\n');
{const f=path.join(root,'404.html');fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace(/<div class="pf-banner">/,'<div class="pf-banner" hidden>'))}
console.log('Livebetrieb eingeschaltet für '+domain+': '+urls.length+' Seiten in der Sitemap.');
