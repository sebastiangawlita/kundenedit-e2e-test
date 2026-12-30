'use strict';
const $ = s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const icon=name=>'<svg class="icon" aria-hidden="true"><use href="#'+name+'"/></svg>';
const panel=$('#panel'), pane=$('#pane'), galleryVideo=$('#gallery-video'), photo=$('#photo');
const models=JSON.parse($('#catalog').textContent);
let selected=0,mediaIndex=0,answers=[],step=0,clip=false;
const pictures=[
 ['schraeg','Schrägansicht','Tropenstrahl mit Wassertank und einem locker gebogenen Spiralschlauch','tropenstrahl-schraeg-loop'],
 ['front','Frontansicht','Frontansicht mit Brausekopf in der Halterung','tropenstrahl-loop'],
 ['brausekopf','Brausekopf','Nahaufnahme der Düsen und des petrolfarbenen Hebels','tropenstrahl-brausekopf-loop'],
 ['hand','Wasserstrahl','Die Handbrause sprüht einen feinen Wasserstrahl ins Leere','tropenstrahl-hand-loop'],
 ['laden','USB-C laden','Tropenstrahl von der Seite mit USB-C-Kabel an der Ladebuchse','tropenstrahl-laden-loop'],
 ['teile','Lieferumfang','Tropenstrahl als Set mit Wassertank, Akkupumpe, Spiralschlauch, Handbrause, Wandhaken und USB-C-Ladekabel','tropenstrahl-teile-loop'],
 ['bad-befuellen','Wasser einfüllen','Zwei Hände halten den offenen Tropenstrahl-Tank unter den Wasserhahn am Waschbecken','bad-befuellen-loop'],
 ['bad-haengt','Am Haken','Tropenstrahl am Haken neben dem WC, ohne Anschluss an die Wasserleitung','bad-haengt-loop']
];
const pictureIndex=key=>pictures.findIndex(picture=>picture[0]===key);
const captions={
 teile:['Teile entdecken','/produkte/tropenstrahl/#lieferumfang'],
 'bad-befuellen':['Zur Anleitung','#befuellen']
};
const upright=i=>pictures[i][0]==='bad-haengt';
const wide=i=>Boolean(captions[pictures[i][0]]);
const assets='/assets/product/';
const poster=i=>assets+pictures[i][0]+'.webp';
const movie=i=>assets+pictures[i][3]+((galleryVideo||document.createElement('video')).canPlayType('video/mp4; codecs="avc1.640028"')?'.mp4':'.webm');
const wrapIdx=n=>(n+pictures.length)%pictures.length;
const partner=window.PF_PARTNER||{};
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const link=id=>{const p=partner[id];try{const u=new URL(p?.url);return u.protocol==='https:'?u.href:''}catch{return ''}};
function offerPrice(id){
 const p=partner[id]||{};
 return p.preis&&link(id)?'<strong>'+esc(p.preis)+'</strong><span>beim Anbieter'+(p.stand?', Stand '+esc(p.stand):'')+'. Der Preis kann abweichen.</span>':'';
}
function offerButton(id,small=false){
 const p=partner[id]||{},url=link(id);
 if(!url)return '';
 return '<a class="'+(small?'text-btn':'button coral')+' partner-link" href="'+esc(url)+'" target="_blank" rel="'+(p.provision===false?'':'sponsored ')+'nofollow noopener">'+(p.anbieter?'Bei '+esc(p.anbieter)+' ansehen':'Zum Anbieter')+'<span class="sr"> (öffnet in neuem Tab)</span></a>';
}
function offer(id){
 const p=partner[id]||{},btn=offerButton(id);
 if(!btn)return '<p class="offer-wait">Der Link zum Anbieter folgt.</p>';
 const price=offerPrice(id);
 return (price?'<div class="price">'+price+'</div>':'')+(p.provision===false?'':'<span class="ad-tag">Anzeige</span>')+btn+'<p class="small ad-note">'+(p.provision===false?'Direktlink zum Anbieter. Du kaufst dort, nicht bei PoFernweh.':'Kaufst du über diesen Link, erhalten wir eine Provision. Der Preis bleibt für dich gleich. <a href="/partnerlinks/">Mehr dazu</a>')+'</p>';
}
$$('[data-offer]').forEach(el=>{el.innerHTML=offer(el.dataset.offer)});
$$('[data-offer-price]').forEach(el=>{const id=el.dataset.offerPrice,p=partner[id]||{};if(!link(id))return;el.textContent=p.preis?p.preis+(p.stand?' (Stand '+p.stand+')':''):'beim Anbieter'});
$$('[data-offer-cta]').forEach(el=>{const b=offerButton(el.dataset.offerCta,true);if(b)el.innerHTML=((partner[el.dataset.offerCta]||{}).provision===false?'':'<span class="ad-tag">Anzeige</span>')+b;el.innerHTML='<span class="cta-cell">'+el.innerHTML+'</span>'});
try{localStorage.removeItem('pofernweh-demo-2');localStorage.removeItem('pofernweh-demo-1')}catch{}
function note(text){$('#announce').textContent=text}
function close(){if(panel.open)panel.close()}
function dialog(title,html,kind='',focus='.close'){
 galleryVideo?.pause();
 $('#fill-loop')?.pause();
 $('#hang-loop')?.pause();
 const old=$('#player');if(old)old.pause();
 panel.className=kind;
 pane.innerHTML='<div class="panel-head"><h2 id="paneltitle">'+title+'</h2><button class="round close" aria-label="Schließen" data-act="close">'+icon('cross')+'</button></div><div class="panel-main">'+html+'</div>';
 if(!panel.open)panel.showModal();
 panel.scrollTop=0;
 (pane.querySelector(focus)||pane.querySelector('.close')).focus({preventScroll:true});
}
panel.addEventListener('close',()=>{if(!panel.open){$('#player')?.pause();pane.replaceChildren()}});
panel.addEventListener('click',e=>{
 if(e.target!==panel)return;
 const b=panel.getBoundingClientRect();
 if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close();
});
const reads=[['po-dusche-kaufen','Kaufberatung'],['po-dusche-benutzen','Erste Schritte'],['po-dusche-mietwohnung','Im Mietbad'],['reisebidet','Reisebidets']];
function menu(){
 if(!$('[data-mm]')){dialog('Menü','<nav class="menu-items" aria-label="Mobiles Menü">'+$('.desktop').innerHTML+'</nav>','drawer');return}
 const rows=['<p class="mnav-h">Produkte</p>',
  ...models.map(m=>'<a class="mnav-p '+m.id+'" href="/produkte/'+m.id+'/"><img src="'+m.image+'" alt="" width="58" height="58"><span>'+m.name+'<small>'+m.type+'</small></span></a>'),
  '<a href="/produkte/">Alle Modelle</a>','<a href="/vergleich/">Vergleich</a>',
  '<p class="mnav-h">Entdecken</p>','<a href="/#anwendung">So funktioniert’s</a>','<a href="/fragen/">Häufige Fragen</a>',
  '<p class="mnav-h">Ratgeber</p>',...reads.map(r=>'<a href="/ratgeber/'+r[0]+'/">'+r[1]+'</a>'),'<a href="/ratgeber/">Alle Beiträge</a>'];
 dialog('Menü','<nav class="menu-items mnav" aria-label="Mobiles Menü">'+rows.map((r,i)=>r.replace(/^<(\w+)/,'<$1 style="--i:'+i+'"')).join('')+'</nav><button class="button coral" data-act="finder">Produktfinder starten</button><div class="mnav-foot"><a href="/partnerlinks/">Partnerlinks</a><a href="/impressum/">Impressum</a><a href="/datenschutz/">Datenschutz</a></div>','drawer');
}
const quiz=[
 ['Wo willst du die <span class="nb">Po-Dusche</span> nutzen?',['Meistens zu Hause','Meistens auf Reisen','Zu Hause und unterwegs','Im Camper oder auf dem Zeltplatz','Beim Wandern mit Rucksack']],
 ['Wie viel Platz hast du dafür?',['Neben dem WC ist Platz für einen Tank.','Sie muss in meinen Kulturbeutel passen.']],
 ['Wie möchtest du den Strahl auslösen?',['Mit einer Akkupumpe','Von Hand, ganz ohne Aufladen','Beides ist für mich okay.']],
 ['Was ist dir besonders wichtig?',['Viel Wasser auf Vorrat','Wenig Gewicht im Gepäck','Nur die Brause in der Hand, kein Tank']]
];
function suggest(picks){
 const [place,space,pump,priority]=picks;
 if(pump===1)return place===0&&space===0&&priority===0?0:2;
 if(place===3)return pump===0||priority===0&&pump===2?1:2;
 if(place===4)return pump===0?1:2;
 if(space===1||place===1)return priority===1&&pump===2?2:1;
 if(priority===1&&place===2)return pump===2?2:1;
 if(priority===1&&place===0&&pump===2)return 2;
 return 0;
}
const travelEntry = location.pathname.replace(/[/]+$/, '')==='/reisevorschau';
let pfDemo=travelEntry;
try {
 if(travelEntry)sessionStorage.setItem('pf-reise','ja');
 pfDemo=pfDemo || sessionStorage.getItem('pf-reise')==='ja';
} catch {}
if(pfDemo){
 document.querySelectorAll('a[href="/ratgeber/reisebidet/"]').forEach(a=>a.href='/reisevorschau/');
 if(!travelEntry)document.querySelector('#pf-target').hidden=false;
 const pfCard='<aside class="pf-note"><div><div class="pf-kicker">Platzierungsvorschlag für Reisen</div><h3>Mit Handdruck im Gepäck</h3><p>Die manuelle Po-Dusche von Bidetlity wiegt 140 g und fasst rund 450 ml. Die drei PoFernweh-Modelle sind Entwürfe.</p></div><a class="button coral" href="/reisevorschau/#bidetlity">Bidetlity ansehen</a></aside>';
 const slot = document.querySelector('.compare-table') || document.querySelector('section.product.handwelle') || document.querySelector('.travel-section .model-grid') || document.querySelector('.collection .model-grid');
 if(slot)slot.insertAdjacentHTML('afterend',pfCard);
}
function finder(){
 if(step===4){
  const k=suggest(answers);
  const options=[
   ['Tropenstrahl','Du hast Platz für einen separaten Tank. So bleiben die 2,3 Liter neben dem WC und du hältst nur die Brause in der Hand.'+(answers[0]===2?' Für kurze Reisen lohnt sich zusätzlich der Blick auf ein Reisebidet.':'')+(answers[2]===1?' Ganz ohne Aufladen kommt nur die Quetschflasche aus. Sie fasst aber deutlich weniger Wasser.':'')],
   ['Akku-Reisebidet','Ein kompakter Tank direkt am Griff spart Platz unterwegs. Die Pumpe übernimmt den Druck. Dafür hältst du das Wasser mit in der Hand und füllst öfter nach.'],
   ['Quetschflasche','Ein Modell zum Zusammendrücken ist leicht und kommt ohne Strom aus. Die Flasche hältst du dabei selbst in der Hand. Den Druck dosierst du selbst. Dafür ist der Vorrat kleiner als bei einem separaten Tank.']
  ];
  const model=models[k];
  const outside=answers[0]>=3;
  const extra=answers[0]===3?[
   ' Prüfe vorab, ob dein Camping-WC zusätzliches Wasser aufnehmen darf.',
   ' Teste zu Hause, ob die befüllte Flasche den Weg zur Kabine dicht übersteht.',
   ' Nutze im Zweifel die sanitären Anlagen am Platz.'
  ][answers[1]]:answers[0]===4?[
   ' Prüfe vor der Tour, wie viel Platz die Düse im Gepäck braucht.',
   ' Plane den Wasservorrat bis zum nächsten Waschbecken mit ein.'
  ][answers[1]]:'';
  if(k===2&&pfDemo){
    return dialog('Deine Empfehlung','<div class="result"><img alt="" src="/assets/finder.svg"><p class="eyebrow">Reisebeispiel · Handdruck</p><h3>Bidetlity für unterwegs</h3><p>Du brauchst kein Ladekabel. Die Flasche wiegt 140 g und fasst rund 450 ml. Mit der Hand steuerst du den Druck.'+extra+'</p></div><a class="button coral" data-pf-demo-link href="/reisevorschau/#bidetlity">Bidetlity im Ratgeber</a><a class="text-btn under" href="/vergleich/">Alle Bauarten vergleichen</a><button class="text-btn under" data-act="prevQ">Zurück</button><button class="text-btn under" data-act="finder">Noch einmal starten</button>','quiz');
  }
  return dialog('Deine Empfehlung' ,'<div class="result"><img alt="" src="'+model.image+'"><p class="eyebrow">'+model.type+'</p><h3>'+model.name+'</h3><p>'+options[k][1]+extra+'</p></div>'+(offerButton(model.id)?'<div class="offer">'+offer(model.id)+'</div><a class="text-btn under" href="/produkte/'+model.id+'/">Alle Details: '+model.name+'</a>':'<a class="button coral" href="/produkte/'+model.id+'/">'+model.name+' ansehen</a>')+(outside?'<a class="text-btn under" href="/ratgeber/po-dusche-camping/">Zum Camping-Guide</a>':'')+'<button class="text-btn under" data-act="prevQ">Zurück</button><button class="text-btn under" data-act="finder">Noch einmal starten</button>','quiz');
 }
 const question=step===1&&answers[0]===3?['Wo ist dein WC?',['Im eigenen Camper','Im Sanitärhaus am Platz','Das weiß ich noch nicht.']]:
  step===1&&answers[0]===4?['Wie sieht deine Tour aus?',['Tagestour mit Hüttenstopp','Mehrtägig mit dem Rucksack']]:
  step===3&&answers[0]>=3?['Worauf kommt es dir unterwegs an?',['Ein gleichmäßiger Strahl','Möglichst wenig Gewicht','So wenig Zubehör wie möglich']]:quiz[step];
 const list=question[1].map((s,i)=>'<button class="answer" data-act="answer" data-i="'+i+'" aria-pressed="'+(answers[step]===i)+'">'+s+'</button>').join('');
 dialog('Produktfinder','<div class="progress-txt">Frage '+(step+1)+' von 4</div><div class="progress" aria-hidden="true">'+quiz.map((q,i)=>'<span class="'+(i<=step?'done':'')+'"></span>').join('')+'</div><h3 tabindex="-1" id="question">'+question[0]+'</h3><div class="answers">'+list+'</div>'+(step>0?'<button class="text-btn under" data-act="prevQ">Zurück</button>':''),'quiz','#question');
}
function loopLabel(){
 const on=!galleryVideo.paused&&!galleryVideo.hidden;
 $('.media-btn').innerHTML=icon(on?'pause':'play')+'<span>'+(on?'Pausieren':galleryVideo.hidden?'Video ansehen':'Weiter abspielen')+'</span>';
}
function gallerySelect(index,announce=true){
 selected=wrapIdx(index);galleryVideo.pause();galleryVideo.hidden=true;galleryVideo.removeAttribute('src');galleryVideo.load();
 $('#viewer').classList.toggle('wide',wide(selected));
 $('#viewer').classList.toggle('upright',upright(selected));
 if(wide(selected)){
  const [label,href]=captions[pictures[selected][0]];
  $('.wide-caption span').textContent=pictures[selected][1];
  $('.wide-caption a').textContent=label;
  $('.wide-caption a').setAttribute('href',href);
 }
 photo.src=poster(selected);photo.alt=pictures[selected][2];
 galleryVideo.setAttribute('aria-label',photo.alt);
 $$('#thumbs button').forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i===selected)));
 loopLabel();if(announce)note(pictures[selected][1]+' ausgewählt');
}
if(galleryVideo){
$('#thumbs').innerHTML=pictures.map((p,i)=>'<button data-act="thumb" class="'+(wide(i)?'landscape-thumb':upright(i)?'portrait-thumb':'square-thumb')+'" data-i="'+i+'" aria-label="'+p[1]+'"><img alt="" width="'+(wide(i)?324:upright(i)?216:200)+'" height="'+(wide(i)?216:upright(i)?324:200)+'" src="'+assets+p[0]+'-thumb.webp" loading="lazy"></button>').join('');
gallerySelect(0,false);
}
function galleryPlay(){
 if(!galleryVideo.paused)return galleryVideo.pause();
 if(galleryVideo.hidden){galleryVideo.poster=poster(selected);galleryVideo.src=movie(selected);galleryVideo.hidden=false}
 galleryVideo.play().catch(e=>{if(e.name!=='AbortError'){galleryVideo.hidden=true;loopLabel();note('Film konnte nicht geladen werden.')}});
}
['play','pause'].forEach(s=>galleryVideo?.addEventListener(s,loopLabel));
const circle=(action,label,name,extra='')=>'<button class="round '+extra+'" data-act="'+action+'" aria-label="'+label+'">'+icon(name)+'</button>';
let singleLoop=false;
function playPart(key){
 media(true,pictureIndex(key),true);
}
function media(film,index,individual=false,focus='.close'){
 singleLoop=individual;
 mediaIndex=wrapIdx(index);clip=film;
 const i=mediaIndex;
 const content=film?'<video id="player" src="'+movie(i)+'" playsinline muted preload="metadata" poster="'+poster(i)+'" aria-label="'+pictures[i][2]+'"></video>':'<img src="'+poster(i)+'" alt="'+pictures[i][2]+'">';
 const jumps=pictures.map((p,n)=>'<button data-act="jump" data-i="'+n+'" aria-label="'+p[1]+'" aria-current="'+(i===n)+'" style="--progress:'+(n<i&&film||i===n&&!film?100:0)+'%"></button>').join('');
 dialog(pictures[i][1],'<div class="stage">'+content+'</div><div class="film-tools">'+circle('prev','Vorherige Ansicht','chev','back')+(individual&&film?'<div class="movie-jump single"><button data-act="jump" data-i="'+i+'" aria-label="'+pictures[i][1]+'" aria-current="true" style="--progress:0%"></button></div>':'<div class="movie-jump">'+jumps+'</div><span class="counter">'+(i+1)+' / '+pictures.length+'</span>')+circle('next','Nächste Ansicht','chev')+circle('play',film?'Pausieren':'Video abspielen',film?'pause':'play','player-toggle')+'</div>',wide(i)?'media panorama':upright(i)?'media portrait':'media',focus);
 if(focus!=='.close')note(pictures[i][1]);
 const player=$('#player');
 if(player){
  player.loop=singleLoop;
  const setControl=()=>{if($('#player')!==player)return;const paused=player.paused;$('.player-toggle').innerHTML=icon(paused?'play':'pause');$('.player-toggle').setAttribute('aria-label',paused?'Abspielen':'Pausieren')};
  player.addEventListener('timeupdate',()=>{if(player===$('#player')&&player.duration)$('.movie-jump [aria-current="true"]').style.setProperty('--progress',player.currentTime/player.duration*100+'%')});
  player.onplay=setControl;player.onpause=setControl;
  player.onended=()=>{if($('#player')===player&&panel.open){if(individual){player.currentTime=0;player.play().catch(setControl)}else if(i===pictures.length-1){setControl()}else media(true,i+1,false,'.player-toggle')}};
  player.onerror=()=>{if($('#player')===player){$('.stage').insertAdjacentHTML('beforeend','<p class="video-err">Video nicht verfügbar. <button data-act="showPhoto" class="text-btn">Foto anzeigen</button></p>');setControl()}};
  player.play().catch(setControl);
 }
}
function mediaPlay(){
 const v=$('#player');
 if(!v)return media(true,mediaIndex,true,'.player-toggle');
 if(v.ended)return media(true,0,false,'.player-toggle');
 if(!v.paused)v.pause();else v.play().catch(()=>{});
}
let activePart=-1;
function identify(i){
 activePart=activePart===i?-1:i;
 $$('.kit-item').forEach((btn,n)=>btn.setAttribute('aria-pressed',String(n===activePart)));
 $$('.kit-target').forEach((btn,n)=>btn.classList.toggle('picked',n===activePart));
 $$('#kit-note p').forEach(label=>{label.hidden=Number(label.dataset.part)!==activePart});
}
const actions={
 identify,kitZoom:()=>media(false,pictureIndex('teile'),true),
 close,menu,share,top:()=>scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}),
 charging:()=>playPart('laden'),parts:()=>playPart('teile'),fill:()=>playPart('bad-befuellen'),hang:()=>playPart('bad-haengt'),
 placement:i=>{
  $$('[data-act="placement"]').forEach((el,n)=>el.setAttribute('aria-pressed',String(n===i)));
  $$('#place-note p').forEach((el,n)=>{el.hidden=n!==i});
 },
 finder:()=>{answers=[];step=0;finder()},answer:i=>{if(answers[step]!==i)answers.length=step;answers[step++]=i;finder()},prevQ:()=>{step=Math.max(step-1,0);finder()},
 thumb:i=>gallerySelect(i),'toggle-video':galleryPlay,zoom:()=>media(false,selected,true),film:()=>media(true,0),
 prev:()=>media(clip,mediaIndex-1,singleLoop,'[data-act="prev"]'),next:()=>media(clip,mediaIndex+1,singleLoop,'[data-act="next"]'),jump:i=>media(clip,i,singleLoop,'.movie-jump [aria-current="true"]'),play:mediaPlay,showPhoto:()=>media(false,mediaIndex)
};
document.addEventListener('click',e=>{
 if(panel.open&&e.target.closest('a[href^="/"]'))close();
 const a=e.target.closest('a[href^="#"]');
 if(a&&panel.open){e.preventDefault();const href=a.getAttribute('href');close();requestAnimationFrame(()=>{if(location.hash===href)$(href)?.scrollIntoView();else location.hash=href});return}
 const btn=e.target.closest('[data-act]');if(btn&&!btn.disabled)actions[btn.dataset.act]?.(Number(btn.dataset.i));
});
document.addEventListener('keydown',e=>{
 if(panel.open&&panel.classList.contains('media')){
 if(e.key==='ArrowRight')actions.next();if(e.key==='ArrowLeft')actions.prev();
 }
});
let start;
$('#viewer')?.addEventListener('touchstart',e=>{start=e.touches[0]},{passive:true});
$('#viewer')?.addEventListener('touchend',e=>{if(!start)return;const end=e.changedTouches[0],x=end.clientX-start.clientX,y=end.clientY-start.clientY;if(Math.abs(x)>46&&Math.abs(x)>Math.abs(y)*1.6){if(e.cancelable)e.preventDefault();gallerySelect(selected+(x<0?1:-1))}start=null},{passive:false});
document.addEventListener('visibilitychange',()=>{if(document.hidden){galleryVideo?.pause();$('#player')?.pause()}});
if('IntersectionObserver' in window){
 const enter=new IntersectionObserver(events=>events.forEach(e=>{if(e.isIntersecting){e.target.classList.add('reveal');enter.unobserve(e.target)}}),{threshold:.06});
 $$('.info,.step-grid li,.center,.finder-core>div,.guide>div,.model-grid>*,.read-grid>*,.subhead,.f-cta>*,.f-grid>*,.f-cols>div,.f-word,.toc,.cta-box,.story-body>section,.compare-table,.legal>*,[data-reveal]').forEach(el=>{if(el.getBoundingClientRect().top<innerHeight)return;const i=[...el.parentNode.children].indexOf(el);if(el.matches('.model-grid>*,.read-grid>*,.f-cols>div,.f-grid>*,[data-reveal]'))el.style.animationDelay=(i%4*70)+'ms';enter.observe(el)});
 const stop=new IntersectionObserver(events=>{if(!events[0].isIntersecting)galleryVideo.pause()});if(galleryVideo)stop.observe($('#viewer'));
}

if(location.pathname==='/'&&location.hash==='#vergleich')location.replace('/vergleich/');

// Keep the inline film quiet off screen, and remember a deliberate pause.
function setupFilling(video,control,label='Befüllen'){
 const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)');
 let enabled=!reduced?.matches&&!window.navigator?.connection?.saveData;
 let visible=false;
 const paint=()=>{
  control.innerHTML=icon(video.paused?'play':'pause');
  control.setAttribute('aria-label',label+(video.paused?' abspielen':' pausieren'));
 };
 const update=()=>{
  if(!enabled||!visible||panel.open||document.hidden){video.pause();return}
  video.muted=true;
  video.play().catch(err=>{if(err.name!=='AbortError')paint()});
 };
 for(const event of ['play','pause'])video.addEventListener(event,paint);
 control.addEventListener('click',()=>{
  enabled=video.paused;
  visible=true;
  update();
 });
 if('IntersectionObserver' in window){
  const observer=new IntersectionObserver(([entry])=>{
   visible=entry.isIntersecting&&entry.intersectionRatio>=.25;
   update();
  },{threshold:[0,.25]});
  observer.observe(video);
 }
 document.addEventListener('visibilitychange',update);
 panel.addEventListener('close',update);
 reduced?.addEventListener?.('change',e=>{if(e.matches){enabled=false;update()}});
}
if($('#fill-loop'))setupFilling($('#fill-loop'),$('#fill-control'));
if($('#hang-loop')){
 setupFilling($('#hang-loop'),$('#hang-control'),'Badansicht');
 actions.placement(0);
}

document.addEventListener('click',e=>{if(e.target.closest('[data-pf-demo-link]')&&panel.open)panel.close();});

// Mega-Menü: öffnet per Klick, Maus oder Tastatur und schließt mit Escape.
const megaTops=$$('[data-mm]'),megaHead=$('#kopf');
if(megaTops.length){
 const shade=document.body.appendChild(Object.assign(document.createElement('div'),{className:'mm-shade'}));
 let timer,hoverAt=0;
 const paneOf=b=>document.getElementById(b.getAttribute('aria-controls'));
 const megaSet=btn=>{clearTimeout(timer);megaTops.forEach(b=>{const on=b===btn;b.setAttribute('aria-expanded',String(on));paneOf(b).classList.toggle('open',on)});shade.classList.toggle('on',!!btn)};
 const current=()=>megaTops.find(b=>b.getAttribute('aria-expanded')==='true');
 megaTops.forEach(b=>{
  b.addEventListener('click',e=>{if(current()===b&&e.detail&&performance.now()-hoverAt<600)return;megaSet(current()===b?null:b)});
  b.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){clearTimeout(timer);timer=setTimeout(()=>{megaSet(b);hoverAt=performance.now()},90)}});
 });
 megaHead.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'){clearTimeout(timer);timer=setTimeout(()=>megaSet(null),220)}});
 megaHead.addEventListener('pointerenter',()=>{if(current())clearTimeout(timer)});
 megaHead.addEventListener('focusout',e=>{if(current()&&e.relatedTarget&&!megaHead.contains(e.relatedTarget))megaSet(null)});
 document.addEventListener('keydown',e=>{const b=current();if(e.key==='Escape'&&b&&!panel.open){megaSet(null);b.focus()}});
 document.addEventListener('click',e=>{if(current()&&(!megaHead.contains(e.target)||e.target.closest('.mega a,.mega [data-act]')))megaSet(null)});
 megaHead.addEventListener('keydown',e=>{
  const b=current();if(e.key!=='Tab'||!b)return;
  const items=[...paneOf(b).querySelectorAll('a,button')],first=items[0],last=items[items.length-1],a=document.activeElement;
  if(!e.shiftKey&&a===b){e.preventDefault();first.focus()}
  else if(e.shiftKey&&a===first){e.preventDefault();b.focus()}
  else if(!e.shiftKey&&a===last){const next=[...megaHead.querySelectorAll('.desktop a,.desktop button')];const n=next[next.indexOf(b)+1];megaSet(null);if(n){e.preventDefault();n.focus()}}
 });
 matchMedia('(max-width:990px)').addEventListener('change',()=>megaSet(null));
}
// Teilen, Lesefortschritt, Kaufleiste, Nach-oben.
function share(){
 const data={title:document.title.replace(/^Vorschau · /,''),url:location.href},btn=$('[data-act="share"]');
 const done=()=>{note('Link kopiert');if(btn){btn.textContent='Link kopiert';setTimeout(()=>{btn.textContent='Link teilen'},2400)}};
 if(navigator.share)navigator.share(data).catch(()=>{});
 else if(navigator.clipboard)navigator.clipboard.writeText(data.url).then(done,()=>note('Der Link ließ sich nicht kopieren'));
 else{note('Kopiere den Link aus der Adresszeile');if(btn)btn.textContent='Link aus der Adresszeile kopieren'}
}
(()=>{
 const story=$('.story-body'),bar=story&&document.body.appendChild(Object.assign(document.createElement('div'),{className:'readbar'}));
 if(bar)bar.setAttribute('aria-hidden','true');
 const up=document.body.appendChild(document.createElement('button'));
 const product=$('main .product [data-offer]'),id=product?.dataset.offer,model=models.find(m=>m.id===id);
 let stick;
 if(model){
  const cta=offerButton(id),p=partner[id]||{},price=p.preis&&link(id)?esc(p.preis)+' beim Anbieter':model.type;
  stick=document.createElement('aside');stick.className='stick';stick.setAttribute('aria-label',model.name+': zum Angebot');stick.inert=true;
  stick.innerHTML='<div class="wrap stick-in"><img src="'+model.image+'" alt="" width="52" height="52"><span class="stick-name"><b>'+model.name+'</b><small>'+price+'</small></span>'+(cta?(p.provision===false?'':'<span class="ad-tag">Anzeige</span>')+cta:'<a class="text-btn sec" href="/vergleich/">Vergleichen</a><button class="button coral" data-act="finder">Passt das zu mir?</button>')+'</div>';
  document.body.insertBefore(stick,up);
 }
 up.className='totop';up.dataset.act='top';up.setAttribute('aria-label','Nach oben');up.innerHTML='<svg viewBox="0 0 12 16" aria-hidden="true"><path d="M6 15V2M1 7l5-5 5 5"/></svg>';
 const foot=$('footer');let busy=false;
 const paint=()=>{
  busy=false;const y=scrollY,h=innerHeight;
  megaHead?.classList.toggle('scrolled',y>8);
  const nearEnd=foot.getBoundingClientRect().top<h-40;
  up.classList.toggle('on',y>h*1.4&&!nearEnd);
  if(bar){const r=story.getBoundingClientRect();bar.style.setProperty('--read',Math.min(1,Math.max(0,(h*.6-r.top)/r.height)).toFixed(3))}
  if(stick){const on=product.getBoundingClientRect().bottom<0&&!nearEnd;if(on!==stick.classList.contains('on')){stick.classList.toggle('on',on);stick.inert=!on}if(stick.offsetHeight)document.documentElement.style.setProperty('--stick-h',stick.offsetHeight+'px')}
 };
 addEventListener('scroll',()=>{if(!busy){busy=true;requestAnimationFrame(paint)}},{passive:true});
 addEventListener('resize',paint);paint();
})();
// Filter-Chips: <button class="chip" data-filter="wert"> blendet [data-cat~="wert"] ein, "alle" zeigt alles.
document.addEventListener('click',e=>{
 const chip=e.target.closest('[data-filter]');if(!chip)return;
 const scope=chip.closest('section')||document,value=chip.dataset.filter;let shown=0;
 scope.querySelectorAll('[data-filter]').forEach(c=>c.setAttribute('aria-pressed',String(c===chip)));
 scope.querySelectorAll('[data-cat]').forEach(el=>{const on=value==='alle'||el.dataset.cat.split(' ').includes(value);el.hidden=!on;if(on){shown++;el.classList.remove('reveal');void el.offsetWidth;el.classList.add('reveal')}});
 const q=[...scope.querySelectorAll('[data-cat]:not([hidden]) details')].length;
 note(q?q+(q===1?' Frage':' Fragen')+' angezeigt':shown+(shown===1?' Eintrag':' Einträge')+' angezeigt');
});
// Ein Anker auf eine Frage klappt sie auf.
function openHash(){let el;try{el=location.hash.length>1&&document.querySelector(location.hash)}catch{}const d=el&&(el.matches('details')?el:el.closest('details'));if(d)d.open=true}
addEventListener('hashchange',openHash);openHash();
// Hinweise, die nur ohne Partnerlink stimmen: data-ohne-link="id id" oder "alle".
$$('[data-ohne-link]').forEach(el=>{const v=el.dataset.ohneLink,ids=v==='alle'?models.map(m=>m.id):v.split(' ');if(ids.some(id=>link(id)))el.hidden=true});
