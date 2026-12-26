// Mini teleturniej: uruchom "node server.js"
const http = require('http'), fs = require('fs');
const Q = JSON.parse(fs.readFileSync(__dirname + '/questions.json', 'utf8'));
const HOST_PASS = process.env.HOST_PASS || 'dupa123'; // hasło do panelu prowadzącego
const PORT = process.env.PORT || 3000, TIME = 60000; // czas na odpowiedź (ms)
let solo = false, rules = false, playN = 0, epoch = Date.now(), seq = 0, players = {}, clients = [], idx = -1, phase = 'lobby', endsAt = 0, winner = null, timer = null;

const norm = s => String(s).toLowerCase().replace(/ł/g, 'l').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
function lev(a, b) { // liczba literówek
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  return d[a.length][b.length];
}
function correct(text) {
  const t = norm(text); if (!t) return false;
  return Q[idx].answers.some(a => { const n = norm(a); return t === n || (n.length > 5 && lev(t, n) <= 1); });
}
function state(role) {
  const vis = role === 'host' || phase === 'discuss' || phase === 'reveal' || phase === 'end';
  return { epoch, phase, q: idx >= 0 ? Q[idx].text : null, n: idx + 1, total: Q.length,
    ms: Math.max(0, endsAt - Date.now()), winner,
    media: phase === 'reveal' && (role === 'screen' || role === 'player') ? (Q[idx].media || null) : null,
    rules, solo, timeSec: TIME / 1000, play: playN, hasMedia: phase === 'reveal' && !!Q[idx].media,
    answer: phase === 'reveal' ? Q[idx].answers[0] : null,
    answered: Object.values(players).filter(p => p.last).map(p => p.pid),
    players: Object.values(players).map(p => ({ pid: p.pid, name: p.name, score: p.score, a: vis && p.last ? { text: p.last.text, ok: (phase === 'question' || phase === 'discuss') ? null : p.last.ok } : null })).sort((a, b) => b.score - a.score) };
}
function broadcast() { clients.forEach(c => c.r.write('data: ' + JSON.stringify(state(c.role)) + '\n\n')); }
function discuss() { if (phase !== 'question') return; clearTimeout(timer); phase = 'discuss'; broadcast(); }
function reveal() { if (phase !== 'discuss') return; clearTimeout(timer); phase = 'reveal'; winner = null; solo = false; const ok = Object.values(players).filter(p => p.last && p.last.ok).sort((a, b) => a.last.t - b.last.t); if (ok.length === 1) { ok[0].score += 3; solo = true; winner = ok[0].name; } else { ok.forEach(p => p.score++); if (ok[0]) { ok[0].score++; winner = ok[0].name; } } broadcast(); }
function next() {
  clearTimeout(timer); rules = false; Object.values(players).forEach(p => p.last = null);
  if (idx + 1 >= Q.length) { phase = 'end'; broadcast(); return; }
  idx++; phase = 'question'; winner = null; endsAt = Date.now() + TIME;
  timer = setTimeout(() => discuss(), TIME); broadcast();
}

const page = role => `<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Teleturniej</title><link href="https://fonts.googleapis.com/css2?family=Bangers&display=swap" rel="stylesheet"><style>
body{font:20px/1.4 "Segoe UI",system-ui,sans-serif;color:#f4f1ff;margin:0;padding:24px;text-align:center;min-height:100vh;background:#01030b}
.logo{font-family:Bangers,Impact,"Arial Black",sans-serif;font-weight:400;font-size:${role === 'screen' ? 96 : 58}px;line-height:1;letter-spacing:3px;text-transform:uppercase;margin:4px auto 22px;width:fit-content;max-width:100%;transform:rotate(-3deg);background:linear-gradient(90deg,#ffe14d,#ff5fb2,#7a5cff,#ffe14d);background-size:300% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(4px 4px 0 rgba(0,0,0,.45)) drop-shadow(0 0 18px rgba(255,95,178,.55));animation:shine 4s linear infinite,wob 2.4s ease-in-out infinite}
@keyframes shine{to{background-position:300% 0}}@keyframes wob{0%,100%{transform:rotate(-3deg) scale(1)}50%{transform:rotate(2deg) scale(1.06)}}
.card{max-width:${role === 'screen' ? 1100 : 640}px;margin:0 auto;padding:26px 30px;border-radius:24px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);backdrop-filter:blur(14px);box-shadow:0 20px 60px rgba(0,0,0,.4)}
.q{font-size:${role === 'screen' ? 44 : 28}px;margin:24px 0;font-weight:700;line-height:1.3}
.t{font-size:64px;font-weight:800;color:#ffd86b;text-shadow:0 0 24px rgba(255,216,107,.5)}.t.u{color:#ff6b6b;animation:p .6s infinite alternate}
@keyframes p{to{transform:scale(1.15)}}
input{width:min(100%,360px);box-sizing:border-box;background:rgba(255,255,255,.12);color:#fff;border:2px solid rgba(255,255,255,.25);outline:0;border-radius:14px;padding:12px 16px;font-size:20px;margin:6px}
input:focus{border-color:#ffd86b}input::placeholder{color:#c9c2e8}
button{background:linear-gradient(135deg,#8b5cff,#ff5fb2);color:#fff;border:0;border-radius:14px;padding:12px 22px;font-size:19px;font-weight:700;cursor:pointer;margin:6px;box-shadow:0 6px 18px rgba(139,92,255,.45);transition:transform .15s}
button:disabled{opacity:.4;cursor:not-allowed;transform:none}button:hover:not(:disabled){transform:translateY(-2px)}button:active{transform:scale(.97)}
table{margin:22px auto 0;width:100%;max-width:${role === 'screen' ? 900 : 560}px;border-collapse:separate;border-spacing:0 8px;text-align:left}
td{padding:10px 16px;background:rgba(255,255,255,.09)}td:first-child{border-radius:12px 0 0 12px;width:50px}td:last-child{border-radius:0 12px 12px 0;text-align:right;font-weight:800;color:#ffd86b}td.nk{font-weight:800;color:#ffd23f;text-shadow:0 0 10px rgba(255,210,63,.35)}td.an,td.ga,td.ba{font-weight:700;text-align:center}.al{font-weight:400;color:#bcd0ff;font-size:.85em}td.ga{color:#7dffa0}td.ba{color:#ff7a7a}
tr.r0 td{background:rgba(255,216,107,.22)}
.ok{color:#7dffa0;display:inline-block;animation:pop .5s}@keyframes pop{0%{transform:scale(.5);opacity:0}70%{transform:scale(1.12)}100%{transform:scale(1);opacity:1}}
.no{color:#ff9a9a}.hp button{padding:3px 12px;font-size:18px;margin:2px;box-shadow:none}h2{margin:0 0 8px}.studio{position:fixed;inset:0;z-index:-1;overflow:hidden;pointer-events:none;background:radial-gradient(ellipse 85% 65% at 50% 36%,#0f3380 0%,#08205a 38%,#030c26 72%,#01030b 100%)}
.studio::before{content:"";position:absolute;left:-5%;right:-5%;top:-8%;height:75%;background:conic-gradient(from 148deg at 12% 0%,transparent 0deg,rgba(125,175,255,.3) 7deg,transparent 11deg,transparent 18deg,rgba(125,175,255,.22) 20deg,transparent 24deg),conic-gradient(from 185deg at 88% 0%,transparent 0deg,rgba(125,175,255,.3) 7deg,transparent 11deg,transparent 18deg,rgba(125,175,255,.22) 20deg,transparent 24deg);-webkit-mask-image:linear-gradient(#000 30%,transparent);mask-image:linear-gradient(#000 30%,transparent);animation:glow 7s ease-in-out infinite alternate}
@keyframes glow{from{opacity:.5}to{opacity:1}}
.studio::after{content:"";position:absolute;left:50%;bottom:-36vh;width:150vw;height:60vh;transform:translateX(-50%);border-radius:50%;border:3px solid #3d93ff;background:radial-gradient(ellipse at 50% 12%,rgba(45,105,230,.5),rgba(3,10,34,.96) 68%);box-shadow:0 0 28px #2a7bff,0 0 90px rgba(42,123,255,.5),inset 0 0 60px rgba(60,140,255,.4)}
.studio i{position:absolute;left:50%;bottom:-43vh;width:122vw;height:56vh;transform:translateX(-50%);border-radius:50%;border:2px solid rgba(110,180,255,.85);box-shadow:0 0 18px #3d93ff}
.sub{font-size:24px;margin-top:10px}.win{animation:pop .6s}.wn{color:#ffd86b;text-shadow:0 0 18px rgba(255,216,107,.6)}.rules{text-align:left;line-height:1.4;font-size:18px}.rules .rt{text-align:center;font-size:26px;font-weight:700}.rules .rt span{color:#ffd86b}.rules h3{margin:.8em 0 .3em;color:#ffd86b;font-size:1.05em}.rules ol,.rules ul{margin:0;padding-left:1.3em}.rules li{margin:.3em 0}.rules .ri{text-align:center;margin:.6em 0}.rules .rf{text-align:center;margin:.8em 0 0;font-weight:700}.rules .cols{display:grid;gap:0 2vw}@media(min-width:900px){.rules .cols{grid-template-columns:1fr 1fr}}.vid{display:block;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,.4);max-width:min(100%,640px);max-height:40vh;margin:0 auto 14px}
${role !== 'host' ? `body{height:100vh;overflow:hidden;overflow-y:${role === 'screen' ? 'hidden' : 'auto'};box-sizing:border-box;padding:2vh 2vw;display:flex;flex-direction:column}.logo{flex:none;margin:0 auto 1.5vh;font-size:min(11vh,96px,6vw)}#main{position:relative;flex:0 1 auto;min-height:0;box-sizing:border-box;width:min(60vw,1000px);margin:auto;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:1.4vh;padding:1.4vh 1.6vw;border:3px solid #eef4ff;border-radius:8px;background:linear-gradient(115deg,rgba(255,255,255,.12),transparent 28%),radial-gradient(circle,rgba(255,255,255,.09) 0 1px,transparent 1.6px) 0 0/9px 9px,linear-gradient(160deg,#1a45b0 0%,#0d2a78 50%,#081a58 100%);box-shadow:0 0 0 2px rgba(70,140,255,.55),0 0 40px rgba(70,140,255,.6),0 30px 90px rgba(0,0,0,.65),inset 0 0 70px rgba(0,8,50,.55)}#main>.vid{margin:0;flex:0 1 auto;min-height:0;max-width:100%;max-height:30vh;object-fit:contain}#main>.card{flex:0 1 auto;min-height:0;width:100%;max-width:none;overflow:hidden;margin:0;padding:.4vh .6vw;box-sizing:border-box;background:none;border:0;border-radius:0;box-shadow:none;backdrop-filter:none}.q{font-size:min(5vh,44px);margin:1.5vh 0}.t{font-size:min(7.5vh,56px)}.sub{font-size:min(3vh,24px);margin-top:1vh}td{padding:.8vh 14px}table{margin:1vh auto 0;max-width:none;border-spacing:0 .6vh;font-size:min(3.2vh,22px)}.hasv #main{justify-content:flex-start}.hasv #main>.card{padding:.2vh .5vw}.hasv .q{font-size:min(3.6vh,30px);margin:.6vh 0}.hasv .sub{font-size:min(2.4vh,19px);margin-top:.3vh}.hasv td{padding:.4vh 12px}.hasv table{margin-top:.6vh;border-spacing:0 .4vh;font-size:min(2.6vh,19px)}.rl #main>.card{padding:.4vh .6vw}@media(max-width:900px){#main{width:96vw}}.rules{font-size:min(2.5vh,22px);line-height:1.3}.rules .rt{font-size:min(3.9vh,32px)}.rules .ri{margin:.4em 0}.rules h3{margin:.5em 0 .2em}.rules li{margin:.2em 0}.rules .rf{margin-top:.5em}` : ''}</style>
<body><div class="studio"><i></i></div><div class="logo">🎤 Kto to powiedział?!</div><div id="main"><div id="app" class="card"></div></div><script>
const ROLE='${role}',EP=${epoch};let S=null,me=JSON.parse(localStorage.getItem('me')||'null'),msg='',sentN=0,busy=false;
const $=document.getElementById('app');
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let PASS=sessionStorage.getItem('hp')||'';
const post=(u,b)=>fetch(u,{method:'POST',headers:{'Content-Type':'application/json','x-pass':PASS},body:JSON.stringify(b||{})}).then(r=>r.json());
let es=null,lastPlay=null,shownN=0,mel=null;
function needClick(){if(document.getElementById('hint'))return;const h=document.createElement('div');h.id='hint';h.textContent='🔇 Przeglądarka blokuje dźwięk. Kliknij raz w tę stronę, a potem puść nagranie ponownie z panelu hosta.';h.style.cssText='position:fixed;bottom:12px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,.75);padding:8px 16px;border-radius:10px;font-size:16px;z-index:9';document.body.appendChild(h);document.addEventListener('click',()=>h.remove(),{once:true})}
function stopMedia(){if(mel){mel.pause();mel.remove();mel=null}document.body.classList.remove('hasv');fit()}
function media(){if(ROLE==='host'||(ROLE==='player'&&!me))return;
if(lastPlay===null)lastPlay=S.play;
if(S.phase!=='reveal'){stopMedia();shownN=0;lastPlay=S.play;return}
if(S.media&&shownN!==S.n){shownN=S.n;stopMedia();
const v=/\\.(mp4|webm|mov)$/i.test(S.media);mel=document.createElement(v?'video':'audio');mel.preload='auto';mel.src='/media/'+encodeURIComponent(S.media)+'#t=0.001';
if(v){mel.className='vid';document.body.classList.add('hasv');$.parentNode.insertBefore(mel,$);mel.addEventListener('loadedmetadata',fit);fit()}}
if(S.play!==lastPlay){lastPlay=S.play;if(mel){const el=mel;el.currentTime=0;const go=()=>el.play().catch(needClick);if(el.readyState>=2)go();else el.addEventListener('canplay',go,{once:true})}}}
function connect(){es=new EventSource('/events?role='+ROLE+(ROLE==='host'?'&key='+encodeURIComponent(PASS):''));es.onmessage=e=>{S=JSON.parse(e.data);if(S.epoch!==EP){const t=+sessionStorage.getItem('rl')||0;if(Date.now()-t>5000){sessionStorage.setItem('rl',Date.now());location.reload()}return}S.at=Date.now();draw();media()}}
function showLogin(m){$.innerHTML='<div class="q">🔒 Panel prowadzącego</div><input id="pw" type="password" placeholder="Hasło" onkeydown="if(event.key===\\'Enter\\')login()"><button onclick="login()">Wejdź</button><div class="no">'+m+'</div>'}
async function login(){const el=document.getElementById('pw');if(el)PASS=el.value;let ok=false;try{ok=(await post('/host/ping')).err!=='auth'}catch(e){}if(ok){sessionStorage.setItem('hp',PASS);connect()}else{sessionStorage.removeItem('hp');showLogin(PASS?'Błędne hasło':'')}}
setInterval(()=>{if(S&&S.phase==='question')draw(true)},250);
async function join(){const n=document.getElementById('nick').value.trim();if(!n)return;me=await post('/join',{name:n});localStorage.setItem('me',JSON.stringify(me));draw()}
async function send(){if(busy)return;const i=document.getElementById('ans');if(!i||!i.value.trim())return;busy=true;const t=i.value;i.value='';sentN=S.n;draw();let r;try{r=await post('/answer',{id:me.id,text:t})}catch(e){r={err:'Błąd połączenia, spróbuj jeszcze raz'}}busy=false;msg='';if(r.err&&!/Już/.test(r.err)){sentN=0;msg=r.err;if(/Dołącz/.test(r.err)){me=null;localStorage.removeItem('me')}draw();const j=document.getElementById('ans');if(j)j.value=t;return}draw()}
const pts=(pid,d)=>post('/host/score',{pid,delta:d});
function setp(pid){const p=S.players.find(x=>x.pid===pid);if(!p)return;const v=prompt('Nowa liczba punktów dla '+p.name+':',p.score);if(v===null)return;const n=parseInt(v,10);if(!isNaN(n))post('/host/score',{pid,value:n})}
function rm(pid){const p=S.players.find(x=>x.pid===pid);if(p&&confirm('Usunąć gracza '+p.name+'?'))post('/host/remove',{pid})}
function goq(){const v=prompt('Przejdź do pytania numer (1-'+S.total+'). Pytanie wystartuje po kliknięciu „Następne pytanie”.','');if(v===null)return;const n=parseInt(v,10);if(n>=1&&n<=S.total)post('/host/goto',{n})}
function rulesHtml(){const t=S.timeSec===60?'minutę':S.timeSec+' sekund';
return '<div class="rules"><div class="rt">Witajcie w teleturnieju <span>„Kto to powiedział?!”</span></div>'+
'<p class="ri">Waszym zadaniem będzie odgadnąć, <b>kto jest autorem</b> wyświetlonych słów lub tekstu.</p>'+
'<div class="cols"><div><h3>🎮 Jak się gra</h3><ol>'+
'<li>Na ekranie pojawia się cytat. Macie <b>'+t+'</b> na odpowiedź.</li>'+
'<li>Wpisujecie autora i zatwierdzacie <b>Enterem</b>.</li>'+
'<li>Odpowiedzi udzielacie <b>tylko raz</b>. Nie można jej zmienić, więc pomyślcie dobrze!</li>'+
'<li>W trakcie rundy nie wiecie, czy odpowiedzieliście dobrze, ani co wpisali inni.</li>'+
'<li>Gdy <b>wszyscy odpowiedzą</b> albo upłynie czas, jest chwila na przemyślenia: pochwalcie się, dlaczego Wasza odpowiedź jest celna. Dopiero potem poznajecie wyniki.</li></ol></div>'+
'<div><h3>🏆 Punktacja</h3><ul>'+
'<li>✅ Poprawna odpowiedź: <b>+1 punkt</b></li>'+
'<li>⚡ Najszybsza poprawna odpowiedź: <b>+1 punkt extra</b> (razem 2)</li>'+
'<li>🎯 Tylko jedna osoba odpowiedziała poprawnie: <b>+3 punkty</b></li>'+
'<li>❌ Zła odpowiedź lub brak: <b>0 punktów</b></li></ul>'+
'<h3>💡 Wskazówki</h3><ul><li>Wielkość liter i polskie znaki nie mają znaczenia.</li><li>Drobna literówka nie przeszkadza.</li><li>Podawajcie samo nazwisko albo imię i nazwisko.</li></ul></div></div>'+
'<p class="rf">Pytań: '+S.total+' · Wygrywa osoba z największą liczbą punktów. Powodzenia! 🍀</p></div>'}
function endHtml(){const top=S.players.length?S.players[0].score:0;const w=S.players.filter(p=>p.score===top).map(p=>'<span class="wn">'+esc(p.name)+'</span>');
let t='';if(top>0&&w.length)t=w.length===1?'Gratulacje dla '+w[0]+'!':'Remis! Gratulacje dla '+w.slice(0,-1).join(', ')+' i '+w[w.length-1]+'!';
return '<div class="q">Koniec gry! 🎉</div>'+(t?'<div class="q win">🏆 '+t+' 🏆</div>':'')}
function hostPts(){return '<div><button onclick="goq()">⏭ Przejdź do pytania…</button></div><h3 style="margin:14px 0 0">Punkty (ręczna korekta)</h3><table class="hp">'+S.players.map(p=>'<tr><td>'+esc(p.name)+'</td><td><button onclick="pts('+p.pid+',-1)">−</button></td><td style="text-align:center;font-weight:800;color:#ffd86b">'+p.score+'</td><td><button onclick="pts('+p.pid+',1)">+</button><button onclick="setp('+p.pid+')">✎</button><button onclick="rm('+p.pid+')">🗑</button></td></tr>').join('')+'</table>'}
function board(){const any=S.players.some(p=>p.a);return '<table>'+S.players.map((p,i)=>{const a=p.a,c=a?(a.ok===null?'an':a.ok?'ga':'ba'):'an';return '<tr class="r'+i+'"><td>'+(['🥇','🥈','🥉'][i]||(i+1)+'.')+'</td><td class="nk">'+esc(p.name)+'</td>'+(any||S.phase==='reveal'||S.phase==='discuss'?'<td class="'+c+'">'+(a?'<span class="al">odpowiedź:</span> '+esc(a.text):(S.phase==='reveal'||S.phase==='discuss'?'—':''))+'</td>':'')+'<td>'+p.score+'</td></tr>'}).join('')+'</table>'}
function fit(){if(ROLE==='host')return;const w=document.getElementById('zw');if(!w)return;w.style.zoom=1;let z=1;for(let k=0;k<4&&$.scrollHeight>$.clientHeight+1;k++){z=Math.max(.45,z*$.clientHeight/$.scrollHeight*.985);w.style.zoom=z}}
addEventListener('resize',fit);
function draw(tick){
  if(!S)return;if(S.phase==='lobby')sentN=0;if(me&&(S.epoch!==me.epoch||me.pid==null)){me=null;localStorage.removeItem('me')}if(tick){const t=document.getElementById('tm');if(t){t.textContent=left();t.className='t'+(left()<=5?' u':'')}return}
  document.body.classList.toggle('rl',!!S.rules&&ROLE!=='host');if(S.rules&&ROLE!=='host'){$.innerHTML='<div id="zw">'+rulesHtml()+'</div>';fit();return}
  let h='';const done=me&&(S.answered.includes(me.pid)||sentN===S.n);
  if(ROLE==='host'){h='<h2>Panel prowadzącego</h2><button onclick="post(\\'/host/next\\')">▶ Następne pytanie</button><button onclick="post(\\'/host/reveal\\')"'+(S.phase==='discuss'?'':' disabled')+'>🔍 Poznaj odpowiedź</button><button onclick="post(\\'/host/play\\')"'+(S.hasMedia?'':' disabled')+'>🎬 Puść nagranie</button><button onclick="post(\\'/host/rules\\')">'+(S.rules?'✖ Ukryj zasady':'📜 Zasady gry')+'</button><button onclick="if(confirm(\\'Zresetować grę?\\'))post(\\'/host/reset\\')">⟲ Reset punktów</button><button onclick="if(confirm(\\'Usunąć wszystkich graczy i zacząć od zera?\\'))post(\\'/host/clear\\')">🗑 Usuń graczy</button><p>Pytanie '+S.n+'/'+S.total+' · '+({lobby:'oczekiwanie',question:'trwa pytanie',discuss:'czas na przemyślenia',reveal:'odpowiedź',end:'koniec'})[S.phase]+'</p>'+hostPts()}
  if(ROLE==='player'&&!me){h='<div class="q">Dołącz do gry</div><input id="nick" placeholder="Twój nick" maxlength="20"><button onclick="join()">Wchodzę</button>'}
  else{
    if(S.phase==='lobby')h+='<div class="q">Czekamy na start…</div>';
    if(S.phase==='question')h+='<div>Pytanie '+S.n+'/'+S.total+' · Kto jest autorem?</div><div class="q">„'+esc(S.q)+'”</div><div class="t'+(left()<=5?' u':'')+'" id="tm">'+left()+'</div>'+(ROLE==='player'&&!done?'<input id="ans" placeholder="Autor…" autocomplete="off" onkeydown="if(event.key===\\'Enter\\')send()"><button onclick="send()">Wyślij</button><div>'+esc(msg)+'</div>':(ROLE==='player'?'<div class="q">✅ Odpowiedź wysłana.<br>Wynik poznasz po upływie czasu…</div>':''))+'<div class="sub">Odpowiedziało: <b>'+S.answered.length+'/'+S.players.length+'</b></div>';
    if(S.phase==='discuss')h+='<div>Pytanie '+S.n+'/'+S.total+'</div><div class="q">„'+esc(S.q)+'”</div><div class="q win">💭 Czas na przemyślenia!</div><div class="sub">Odpowiedzi zostały zamknięte. Pochwalcie się, dlaczego uważacie swoją odpowiedź za celną!</div>';
    if(S.phase==='reveal'){msg='';h+='<div class="q">„'+esc(S.q)+'”</div><div class="q">'+(S.winner?'<span class="ok">🏆 '+esc(S.answer)+'</span>'+(S.solo?'<div class="sub">🎯 Jedyna poprawna odpowiedź: <b>'+esc(S.winner)+'</b> (+3 pkt)</div>':'<div class="sub">⚡ Najszybszy: <b>'+esc(S.winner)+'</b> (+2 pkt)<br>Pozostali poprawni: +1 pkt</div>'):'<span class="no">😶 Nikt nie trafił. Odpowiedź: '+esc(S.answer)+'</span>')+'</div>'}
    if(S.phase==='end')h+=endHtml();
    h+=board();
  }
  const old=document.getElementById('ans'),keep=old?old.value:'';$.innerHTML='<div id="zw">'+h+'</div>';fit();const i=document.getElementById('ans');if(i){i.value=keep;i.focus()}
}
function left(){return Math.ceil(Math.max(0,S.ms-(Date.now()-S.at))/1000)}
if(ROLE==='host')login();else connect();
</script></body></html>`;

const body = req => new Promise(ok => { let d = ''; req.on('data', c => d += c); req.on('end', () => { try { ok(JSON.parse(d || '{}')) } catch { ok({}) } }); });
const json = (res, o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };

http.createServer(async (req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/events') {
    const sp = new URL(req.url, 'http://x').searchParams, role = sp.get('role');
    if (role === 'host' && sp.get('key') !== HOST_PASS) { res.writeHead(401); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    clients.push({ r: res, role }); req.on('close', () => clients = clients.filter(c => c.r !== res));
    res.write('data: ' + JSON.stringify(state(role)) + '\n\n'); return;
  }
  if (u.startsWith('/media/')) { // nagrania: tylko po zakończeniu rundy i tylko to z bieżącego pytania
    let f = ''; try { f = require('path').basename(decodeURIComponent(u.slice(7))); } catch {}
    const p = __dirname + '/media/' + f;
    if (!f || phase !== 'reveal' || idx < 0 || f !== Q[idx].media || !fs.existsSync(p)) { res.writeHead(404); return res.end(); }
    const types = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm' };
    const size = fs.statSync(p).size, type = types[f.split('.').pop().toLowerCase()] || 'application/octet-stream';
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (m) {
      const a = m[1] ? +m[1] : 0, e = m[2] ? Math.min(+m[2], size - 1) : size - 1;
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${a}-${e}/${size}`, 'Content-Length': e - a + 1, 'Accept-Ranges': 'bytes' });
      fs.createReadStream(p, { start: a, end: e }).on('error', () => res.end()).pipe(res);
    } else {
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes' });
      fs.createReadStream(p).on('error', () => res.end()).pipe(res);
    }
    return;
  }
  if (req.method === 'POST') {
    const b = await body(req);
    if (u.startsWith('/host/') && req.headers['x-pass'] !== HOST_PASS) { res.writeHead(401, { 'Content-Type': 'application/json' }); return res.end('{"err":"auth"}'); }
    if (u === '/host/ping') return json(res, {});
    if (u === '/join') {
      const id = Math.random().toString(36).slice(2);
      players[id] = { pid: ++seq, name: String(b.name || 'Gracz').slice(0, 20), score: 0 };
      broadcast(); return json(res, { id, pid: players[id].pid, epoch, name: players[id].name });
    }
    if (u === '/answer') {
      const p = players[b.id];
      if (!p) return json(res, { err: 'Dołącz ponownie (odśwież stronę)' });
      if (phase !== 'question') return json(res, { err: 'Teraz nie ma pytania' });
      if (p.last) return json(res, { err: 'Już odpowiedziałeś w tej rundzie' });
      if (!String(b.text || '').trim()) return json(res, { err: 'Wpisz odpowiedź' });
      p.last = { text: String(b.text || '').slice(0, 60), ok: correct(b.text), t: Date.now() };
      if (Object.values(players).every(x => x.last)) discuss(); else broadcast();
      return json(res, { sent: true });
    }
    if (u === '/host/play') { if (phase === 'reveal' && Q[idx].media) { playN++; broadcast(); } return json(res, {}); }
    if (u === '/host/score') { const p = Object.values(players).find(x => x.pid === b.pid); if (p) p.score = b.value != null ? (Math.round(+b.value) || 0) : p.score + (Math.round(+b.delta) || 0); broadcast(); return json(res, {}); }
    if (u === '/host/remove') { const id = Object.keys(players).find(k => players[k].pid === b.pid); if (id) { delete players[id]; if (phase === 'question' && Object.keys(players).length && Object.values(players).every(x => x.last)) discuss(); else broadcast(); } return json(res, {}); }
    if (u === '/host/goto') { const n = Math.round(+b.n); if (n >= 1 && n <= Q.length) { clearTimeout(timer); rules = false; idx = n - 2; phase = 'lobby'; winner = null; Object.values(players).forEach(p => p.last = null); broadcast(); } return json(res, {}); }
    if (u === '/host/reveal') { reveal(); return json(res, {}); }
    if (u === '/host/rules') { rules = !rules; broadcast(); return json(res, {}); }
    if (u === '/host/next') { next(); return json(res, {}); }
    if (u === '/host/clear') { rules = false; players = {}; epoch++; idx = -1; phase = 'lobby'; winner = null; clearTimeout(timer); broadcast(); return json(res, {}); }
    if (u === '/host/reset') { rules = false; idx = -1; phase = 'lobby'; winner = null; Object.values(players).forEach(p => { p.score = 0; p.last = null; }); clearTimeout(timer); broadcast(); return json(res, {}); }
  }
  const role = { '/': 'player', '/screen': 'screen', '/host': 'host' }[u];
  if (role) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(page(role)); }
  res.writeHead(404); res.end();
}).listen(PORT, () => console.log('Działa! Gracze: http://localhost:' + PORT + '  Stream: /screen  Prowadzący: /host'));
