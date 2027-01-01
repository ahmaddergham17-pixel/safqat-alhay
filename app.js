'use strict';
const $=id=>document.getElementById(id);
const G=window.Safqa;
let mode=null; // 'host' | 'guest' | 'solo'
let peer=null, hostConn=null, roomCode=null;
let myId=0, myName='';
let state=null;           // host/solo: full engine state
let view=null;            // public state for me
let lobby=[];             // [{name,bot,token,conn}]
let conns=new Map();      // token -> conn (host)
let myToken=localStorage.getItem('safqa-token')||Math.random().toString(36).slice(2)+Date.now().toString(36);
localStorage.setItem('safqa-token',myToken);
$('myName').value=localStorage.getItem('safqa-name')||'';
const qs=new URLSearchParams(location.search);
if(qs.get('room')) $('joinCode').value=qs.get('room').toUpperCase();

function setStatus(t){$('status').textContent=t;}
function show(id){['home','lobby','game'].forEach(x=>$(x).hidden=x!==id);}
function name(){ myName=($('myName').value.trim()||'لاعب'); localStorage.setItem('safqa-name',myName); return myName; }
function makeCode(){ const ch='ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s=''; for(let i=0;i<6;i++)s+=ch[Math.floor(Math.random()*ch.length)]; return s; }
const peerId=code=>'safqat-alhay-'+code.toLowerCase();

// ---------- solo ----------
$('btnSolo').onclick=()=>{
  mode='solo'; name();
  const bots=+$('botCount').value;
  const players=[{name:myName,bot:false}];
  for(let i=0;i<bots;i++)players.push({name:'بوت '+(i+1),bot:true});
  state=G.createGame(players); myId=0; show('game'); refresh(); runBots();
};
// ---------- host ----------
$('btnCreate').onclick=()=>{
  name(); mode='host'; roomCode=makeCode();
  lobby=[{name:myName,bot:false,token:myToken}]; myId=0;
  setStatus('بنعمل الأوضة…');
  peer=new Peer(peerId(roomCode));
  peer.on('open',()=>{ setStatus('الأوضة جاهزة ✅'); showLobby(); });
  peer.on('error',e=>{ setStatus('حصلت مشكلة في الاتصال: '+e.type); if(e.type==='unavailable-id'){roomCode=makeCode();peer.destroy();$('btnCreate').onclick();} });
  peer.on('connection',conn=>{
    conn.on('data',msg=>hostOnMessage(conn,msg));
    conn.on('close',()=>{ const l=lobby.find(x=>x.conn===conn); if(l&&state){state.players[lobby.indexOf(l)].connected=false;broadcast();} });
  });
};
function showLobby(){
  show('lobby'); $('roomCode').textContent=roomCode;
  const link=location.origin+location.pathname+'?room='+roomCode;
  $('shareHint').textContent='ابعت اللينك ده لصحابك أو قولهم الكود: '+roomCode;
  $('btnCopy').onclick=()=>{navigator.clipboard&&navigator.clipboard.writeText(link);$('btnCopy').textContent='✅ اتنسخ! ابعته لصحابك';};
  $('hostControls').hidden=mode!=='host'; $('waitHost').hidden=mode==='host';
  renderLobby();
}
function renderLobby(){
  $('lobbyCount').textContent=lobby.length;
  let html=lobby.map((p,i)=>'<li><span class="ava" style="background:'+AVA[i%AVA.length]+';width:34px;height:34px;border-radius:50%;display:grid;place-items:center;border:2px solid #fff;flex:none">'+esc((p.name||'؟').trim().charAt(0))+'</span>'
    +esc(p.name)+(p.bot?' 🤖':'')+(i===myId&&mode!=='host'?' (انت)':'')+(i===0?' 👑':'')+'</li>').join('');
  for(let i=lobby.length;i<8;i++)html+='<li class="empty">🪑 مكان فاضي</li>';
  $('lobbyList').innerHTML=html;
}
$('btnAddBot').onclick=()=>{ if(lobby.length<8){lobby.push({name:'بوت '+(lobby.filter(p=>p.bot).length+1),bot:true,token:'bot'+Math.random()});syncLobby();} };
$('btnRemoveBot').onclick=()=>{ const i=lobby.map(p=>p.bot).lastIndexOf(true); if(i>0){lobby.splice(i,1);syncLobby();} };
function syncLobby(){ renderLobby(); conns.forEach(c=>c.open&&c.send({t:'lobby',lobby:lobby.map(p=>({name:p.name,bot:p.bot}))})); }
$('btnStart').onclick=()=>{
  if(lobby.length<2){alert('محتاج لاعب تاني على الأقل — ادعي صاحبك أو زوّد بوت');return;}
  state=G.createGame(lobby.map(p=>({name:p.name,bot:p.bot})));
  show('game'); broadcast(); refresh(); runBots();
};
function hostOnMessage(conn,msg){
  if(msg.t==='join'){
    let idx=lobby.findIndex(p=>p.token===msg.token);
    if(idx<0){
      if(state){conn.send({t:'error',msg:'اللعبة بدأت خلاص'});return;}
      if(lobby.length>=8){conn.send({t:'error',msg:'الأوضة كملت 8 لعيبة'});return;}
      lobby.push({name:msg.name||'لاعب',bot:false,token:msg.token,conn}); idx=lobby.length-1;
    } else { lobby[idx].conn=conn; if(state)state.players[idx].connected=true; }
    conns.set(msg.token,conn);
    conn.send({t:'joined',id:idx,room:roomCode});
    if(state){ conn.send({t:'state',view:G.publicState(state,idx)}); broadcast(); }
    else syncLobby();
    renderLobby(); return;
  }
  const idx=lobby.findIndex(p=>p.conn===conn); if(idx<0||!state)return;
  applyIntent(idx,msg);
}
function applyIntent(pid,msg){
  let r={ok:true};
  if(msg.t==='play')r=G.playCard(state,pid,msg.cardId,msg.opts||{});
  else if(msg.t==='endTurn')r=G.endTurn(state,pid,msg.discardIds||[]);
  else if(msg.t==='sayNo')r=G.sayNo(state,pid);
  else if(msg.t==='passNo')r=G.passNo(state,pid);
  else if(msg.t==='pay')r=G.pay(state,pid,msg.cardIds||[]);
  else if(msg.t==='moveWild')r=G.moveWild(state,pid,msg.cardId,msg.color);
  if(!r.ok){ if(pid===myId)alert(r.error); else {const c=lobby[pid]&&lobby[pid].conn;c&&c.open&&c.send({t:'error',msg:r.error});} }
  broadcast(); refresh(); runBots();
}
function broadcast(){
  if(!state)return;
  lobby.forEach((p,i)=>{ if(p.conn&&p.conn.open)p.conn.send({t:'state',view:G.publicState(state,i)}); });
}
let botTimer=null;
function runBots(){
  if(mode==='guest'||!state)return;
  clearTimeout(botTimer);
  botTimer=setTimeout(()=>{
    if(G.botStep(state)){ broadcast(); refresh(); runBots(); }
  },900);
}
// ---------- guest ----------
$('btnJoin').onclick=()=>{
  name(); mode='guest';
  roomCode=($('joinCode').value.trim()||'').toUpperCase();
  if(roomCode.length<4){alert('اكتب كود الأوضة');return;}
  setStatus('بنتصل بالأوضة…');
  peer=new Peer();
  peer.on('open',()=>{
    hostConn=peer.connect(peerId(roomCode),{reliable:true});
    hostConn.on('open',()=>hostConn.send({t:'join',name:myName,token:myToken}));
    hostConn.on('data',msg=>{
      if(msg.t==='joined'){myId=msg.id;setStatus('دخلت الأوضة ✅');showLobby();}
      else if(msg.t==='lobby'){lobby=msg.lobby;renderLobby();}
      else if(msg.t==='state'){view=msg.view;show('game');render();}
      else if(msg.t==='error')alert(msg.msg);
    });
    hostConn.on('close',()=>setStatus('الاتصال بصاحب الأوضة اتقطع ⚠️'));
  });
  peer.on('error',e=>setStatus('مش قادر أوصل للأوضة ('+e.type+') — اتأكد من الكود وإن صاحبك فاتح الأوضة'));
};
function sendIntent(msg){
  if(mode==='guest'){ if(hostConn&&hostConn.open)hostConn.send(msg); }
  else applyIntent(myId,msg);
}
// ---------- rendering (approved design) ----------
const AVA=['#2e9e5b','#e26aa5','#4d9de0','#8e5bd6','#f08c2e','#d63a2f','#1abc9c','#e8c832'];
const ACTION_COLOR={stealSet:'#8e5bd6',no:'#7a3fd1',stealOne:'#d63a2f',swap:'#2b8a9e',debt:'#f08c2e',birthday:'#e26aa5',passGo:'#2e9e5b',house:'#3d9e4d',hotel:'#b8860b',doubleRent:'#444a52'};
const MONEY_COLOR={1:'#8a9a5b',2:'#4d9de0',3:'#e26aa5',4:'#2e9e5b',5:'#8e5bd6',10:'#d63a2f'};
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function refresh(){ view=G.publicState(state,myId); render(); }
function cardTitle(c){
  if(c.type==='property')return G.COLORS[c.color].name;
  if(c.type==='wild')return c.value===0?'عقار حر ذهبي':'عقار حر';
  if(c.type==='money')return 'فلوس';
  if(c.type==='rent')return 'إيجار';
  if(c.type==='rentWild')return 'إيجار حر';
  return c.name;
}
function coin(c){return '<div class="coin">'+c.value+'</div>';}
function squares(colors){return '<div class="squares">'+colors.map(x=>'<i style="background:'+G.COLORS[x].hex+'"></i>').join('')+'</div>';}
function rentRows(color){
  const col=G.COLORS[color];const words=['عقار واحد','عقارين','3 عقارات','4 عقارات'];
  return '<div class="rents"><b>الإيجار</b>'+col.rents.map((r,i)=>{
    const full=i===col.rents.length-1;
    const dots=Array.from({length:col.size},(_,k)=>k<=i?'●':'○').join('');
    return '<div class="'+(full?'full':'')+'">'+(full?'المجموعة كاملة':words[i])+' '+dots+' — '+r+' مليون</div>';
  }).join('')+'</div>';
}
function cardHTML(c,cls){
  cls=cls||'';
  if(c.type==='property'){
    const col=G.COLORS[c.color];
    return '<div class="pcard '+cls+'" style="--c:'+col.hex+'">'+coin(c)
      +'<div class="band">'+esc(c.name)+'<small>مجموعة '+col.name+'</small></div>'
      +'<div class="scene">🏘️🌳</div>'+rentRows(c.color)+'<div class="foot">صفقة الحي</div></div>';
  }
  if(c.type==='wild'){
    const gold=c.value===0;
    return '<div class="pcard wildc '+cls+'">'+coin(c)
      +'<div class="band">'+(gold?'عقار حر ذهبي':'عقار حر')+'<small>'+(gold?'يتحسب مع أي لون':'يتحسب مع لون من اتنين')+'</small></div>'
      +'<div class="medal">⭐🏠</div>'+squares(gold?Object.keys(G.COLORS):c.colors)
      +'<div class="desc">'+(gold?'حطه مع أي مجموعة وكمّلها بيه':c.colors.map(x=>G.COLORS[x].name).join(' أو '))+'</div>'
      +'<div class="foot">صفقة الحي</div></div>';
  }
  if(c.type==='money'){
    const col=MONEY_COLOR[c.value]||'#2e9e5b';
    return '<div class="pcard moneyc '+cls+'" style="--c:'+col+'">'
      +'<span class="corner" style="top:4px;inset-inline-start:7px">'+c.value+'</span>'
      +'<span class="corner" style="bottom:4px;inset-inline-end:7px">'+c.value+'</span>'
      +'<div class="note"><div class="big">'+c.value+'</div><div class="lbl">مليون 💵</div></div>'
      +'<div class="foot">صفقة الحي</div></div>';
  }
  if(c.type==='rent'||c.type==='rentWild'){
    const cols=c.type==='rent'?c.colors:Object.keys(G.COLORS);
    return '<div class="pcard rentc '+cls+'">'+coin(c)
      +'<div class="band" style="--c:#7a3fd1">'+(c.type==='rent'?'كارت إيجار':'إيجار حر')+'<small>'+(c.type==='rent'?'كل اللعيبة يدفعوا':'لاعب واحد يدفع')+'</small></div>'
      +'<div class="split">'+cols.map(x=>'<i style="background:'+G.COLORS[x].hex+'"></i>').join('')+'</div>'
      +'<div class="desc">'+(c.type==='rent'?c.colors.map(x=>G.COLORS[x].name).join(' أو '):'أي لون عندك')+'</div>'
      +'<div class="foot">صفقة الحي</div></div>';
  }
  const a=G.ACTIONS[c.action],col=ACTION_COLOR[c.action]||'#b8542e';
  return '<div class="pcard '+cls+'" style="--c:'+col+'">'+coin(c)
    +'<div class="band">'+a.icon+' '+esc(c.name)+'</div>'
    +'<div class="medal">'+a.icon+'</div><div class="desc">'+a.desc+'</div>'
    +'<div class="foot">صفقة الحي</div></div>';
}
function backHTML(cls){return '<div class="pcard backc '+(cls||'')+'"><div class="logo">صفقة<br>الحي</div></div>';}
function minisHTML(p){
  const by={}; p.table.forEach(c=>{(by[c.color]=by[c.color]||[]).push(c);});
  let html=Object.entries(by).map(([col,cards])=>{
    const complete=cards.length>=G.COLORS[col].size;
    return '<span class="mini'+(complete?' complete':'')+'" style="--c:'+G.COLORS[col].hex+'" title="'+G.COLORS[col].name+'">'
      +(complete?'<span class="star">⭐</span>':'')+cards.length+'/'+G.COLORS[col].size
      +(p.houses[col]?'🏠':'')+(p.hotels[col]?'🏨':'')+'</span>';
  }).join('');
  if(p.bankTotal)html+='<span class="mini bankm" title="البنك">🏦'+p.bankTotal+'</span>';
  return html||'<span class="sub">لسه مفيش عقارات</span>';
}
function seatHTML(p){
  return '<div class="seat'+(view.turn===p.id&&view.phase==='playing'?' turn':'')+'" data-seat="'+p.id+'">'
    +'<div class="ava" style="background:'+AVA[p.id%AVA.length]+'">'+esc((p.name||'؟').trim().charAt(0))+'</div>'
    +'<div class="plate">'+(p.bot?'🤖 ':'')+esc(p.name)+(p.connected===false?' 📴':'')+'</div>'
    +'<div class="sub">🃏 '+p.handCount+' | 🏦 '+p.bankTotal+' | ⭐ '+p.completeSets.length+'/3</div>'
    +'<div class="minis">'+minisHTML(p)+'</div></div>';
}
let winShown=false;
function render(){
  if(!view)return;
  const me=view.players[myId];
  let banner='';
  if(view.phase==='finished')banner='🏆 '+esc(view.players[view.winner].name)+' كسب اللعبة! '+(view.winner===myId?'مبروك يا بطل 🎉':'');
  else if(view.pending){
    const r=view.pending.responder;
    if(view.pending.awaiting==='no')banner=r===myId?'⚠️ أكشن ضدك! تلعب «ممنوع!» ✋ ولا تسيبه يعدي؟':'مستني رد '+esc(view.players[r].name)+'…';
    else banner=r===myId?'💸 لازم تدفع '+view.pending.amount+' لـ'+esc(view.players[view.pending.from].name):'مستني '+esc(view.players[r].name)+' يدفع…';
  }
  else banner=view.turn===myId?'▶️ دورك! فاضل لك '+view.playsLeft+' لعبة':'دور '+esc(view.players[view.turn].name)+'…';
  $('banner').innerHTML=banner+(view.pending&&view.pending.awaiting==='no'&&view.pending.responder===myId
    ?'<div><button onclick="window._sayNo()">✋ ممنوع!</button><button class="red" onclick="window._passNo()">سيبه يعدي</button></div>':'')
    +(view.pending&&view.pending.awaiting==='pay'&&view.pending.responder===myId
    ?'<div><button onclick="window._payUI()">💸 ادفع دلوقتي</button></div>':'');
  // seats around the table: others in turn order starting after me
  const others=[];for(let i=1;i<view.players.length;i++)others.push(view.players[(myId+i)%view.players.length]);
  $('seats').innerHTML=others.map(seatHTML).join('');
  $('deckPile').innerHTML=backHTML();
  $('deckCount').textContent=view.deckCount;
  $('discardPile').innerHTML=view.discardTop?cardHTML(view.discardTop):backHTML();
  $('discardLbl').textContent=view.discardTop?'آخر كارت اتلعب':'لسه مفيش كروت اتلعبت';
  $('mySeat').className=view.turn===myId&&view.phase==='playing'?'turn':'';
  $('mySeat').innerHTML='<div class="row"><div class="ava" style="background:'+AVA[myId%AVA.length]+'">'+esc((me.name||'؟').trim().charAt(0))+'</div>'
    +'<div><div class="plate">أنت — '+esc(me.name)+'</div>'
    +'<div class="sub">🏦 بنك '+me.bankTotal+' | ⭐ مجموعات كاملة '+me.completeSets.length+'/3</div></div></div>'
    +'<div class="minis">'+minisHTML(me)+'</div>';
  $('mySeat').onclick=()=>zoomPlayer(myId);
  document.querySelectorAll('[data-seat]').forEach(el=>el.onclick=()=>zoomPlayer(+el.dataset.seat));
  $('log').innerHTML=view.log.slice(-8).map(esc).join('<br>');
  $('log').scrollTop=1e6;
  $('myInfo').textContent='إيدك ('+(me.hand?me.hand.length:0)+' كارت) — دوس على كارت عشان تلعبه';
  const hand=me.hand||[],mid=(hand.length-1)/2;
  $('hand').innerHTML=hand.map((c,i)=>
    '<div data-id="'+c.id+'" style="transform:rotate('+((i-mid)*5)+'deg) translateY('+(Math.abs(i-mid)*5)+'px);z-index:'+i+'">'
    +cardHTML(c)+'</div>').join('');
  document.querySelectorAll('#hand > div').forEach(el=>{
    el.querySelector('.pcard').style.width='96px';el.querySelector('.pcard').style.height='136px';
    el.onclick=()=>{document.querySelectorAll('#hand .pcard').forEach(x=>x.classList.remove('sel'));
      el.querySelector('.pcard').classList.add('sel');cardSheet(el.dataset.id);};
  });
  $('btnEndTurn').disabled=!(view.phase==='playing'&&view.turn===myId&&!view.pending);
  if(view.phase==='finished'&&!winShown){winShown=true;showWin();}
  if(view.phase!=='finished'){winShown=false;$('win').hidden=true;}
}
function zoomPlayer(pid){
  const p=view.players[pid];if(!p)return;
  const by={};p.table.forEach(c=>{(by[c.color]=by[c.color]||[]).push(c);});
  let html='<h3>'+(p.bot?'🤖 ':'')+esc(p.name)+(pid===myId?' (أنت)':'')+'</h3>'
    +'<div class="zsub">⭐ '+p.completeSets.length+' مجموعة كاملة من 3 | 🏦 بنك '+p.bankTotal+' | 🃏 في إيده '+p.handCount+' كارت</div>'
    +'<h4>🏘️ أملاكه على الترابيزة</h4>';
  const groups=Object.entries(by);
  if(!groups.length)html+='<p class="tag">لسه مفيش عقارات</p>';
  html+=groups.map(([col,cards])=>{
    const complete=cards.length>=G.COLORS[col].size;
    return '<div class="zgroup"><h4><span style="background:'+G.COLORS[col].hex+';border-radius:6px;padding:2px 9px">'+G.COLORS[col].name+'</span> '
      +cards.length+'/'+G.COLORS[col].size+(complete?' ⭐ كاملة':'')+(p.houses[col]?' 🏠':'')+(p.hotels[col]?' 🏨':'')
      +' — إيجارها دلوقتي '+rentNow(p,col)+'</h4><div class="zcards">'
      +cards.map(c=>cardHTML(c,'mini-card')).join('')+'</div></div>';
  }).join('');
  html+='<h4>🏦 بنكه ('+p.bankTotal+')</h4><div class="zcards">'
    +(p.bank.length?p.bank.map(c=>cardHTML(c,'mini-card')).join(''):'<span class="tag">البنك فاضي</span>')+'</div>';
  $('zoomBody').innerHTML=html;
  $('zoom').hidden=false;
}
function rentNow(p,col){
  const n=p.table.filter(c=>c.color===col).length;if(!n)return 0;
  const rents=G.COLORS[col].rents;let r=rents[Math.min(n,rents.length)-1];
  if(n>=G.COLORS[col].size){if(p.houses[col])r+=3;if(p.hotels[col])r+=4;}
  return r;
}
$('zoomClose').onclick=()=>$('zoom').hidden=true;
$('zoom').onclick=e=>{if(e.target===$('zoom'))$('zoom').hidden=true;};
function showWin(){
  const w=view.players[view.winner];
  $('winTitle').textContent=view.winner===myId?'مبروك يا '+w.name+'! 🎉':w.name+' كسب اللعبة!';
  $('winSub').textContent='جمّع 3 مجموعات كاملة وكسب صفقة الحي 🏆';
  $('winSets').innerHTML=w.completeSets.map(col=>{
    const c=w.table.find(x=>x.color===col);
    return c?cardHTML(c,'mini-card'):'';
  }).join('');
  const box=$('winBox');box.querySelectorAll('.confetti').forEach(x=>x.remove());
  const cols=['#e8b93d','#e26aa5','#4d9de0','#2e9e5b','#d63a2f','#f08c2e'];
  for(let i=0;i<36;i++){const s=document.createElement('span');s.className='confetti';
    s.style.insetInlineStart=(Math.random()*100)+'%';s.style.background=cols[i%cols.length];
    s.style.animationDuration=(2.2+Math.random()*2)+'s';s.style.animationDelay=(Math.random()*1.5)+'s';box.appendChild(s);}
  $('win').hidden=false;
}
$('btnAgain').onclick=()=>{ $('win').hidden=true; location.href=location.pathname; };
window._sayNo=()=>sendIntent({t:'sayNo'});
window._passNo=()=>sendIntent({t:'passNo'});
window._payUI=()=>paySheet();
// home decoration fan
$('homeFan').innerHTML=[
  {type:'property',color:'sky',name:'برج المنارة',value:1},
  {type:'action',action:'birthday',name:'عيد ميلادي',value:2},
  {type:'wild',colors:['red','yellow'],name:'عقار حر',value:2,color:'red'},
  {type:'money',name:'5 مليون',value:5},
  {type:'property',color:'green',name:'حديقة الليمون',value:4},
].map(c=>cardHTML(c)).join('');
// ---------- sheets ----------
function sheet(title,buttons){
  $('sheetTitle').textContent=title;
  $('sheetBody').innerHTML='';
  buttons.forEach(b=>{const btn=document.createElement('button');btn.textContent=b.label;btn.onclick=()=>{closeSheet();b.fn();};$('sheetBody').appendChild(btn);});
  $('sheet').hidden=false;
}
function closeSheet(){$('sheet').hidden=true;}
$('sheetCancel').onclick=closeSheet;
function pickPlayer(title,fn){
  sheet(title,view.players.filter(p=>p.id!==myId).map(p=>({label:(p.bot?'🤖 ':'🧑 ')+p.name,fn:()=>fn(p)})));
}
function cardSheet(cardId){
  const me=view.players[myId]; const c=(me.hand||[]).find(x=>x.id===cardId); if(!c)return;
  if(view.turn!==myId||view.pending){alert('مش دورك دلوقتي');return;}
  const btns=[];
  const play=opts=>sendIntent({t:'play',cardId,opts});
  if(c.type==='money')btns.push({label:'🏦 حطها في البنك',fn:()=>play({})});
  if(c.type==='property')btns.push({label:'🏘️ نزّل العقار قدامك',fn:()=>play({})});
  if(c.type==='wild')c.colors.forEach(col=>btns.push({label:'🏘️ نزّله كـ'+G.COLORS[col].name,fn:()=>play({color:col})}));
  if(c.type==='rent')c.colors.forEach(col=>btns.push({label:'🧾 إيجار '+G.COLORS[col].name+' (الكل يدفع)',fn:()=>play({color:col})}));
  if(c.type==='rentWild')Object.keys(G.COLORS).forEach(col=>{
    if(me.table.some(x=>x.color===col))btns.push({label:'🧾 إيجار حر: '+G.COLORS[col].name,fn:()=>pickPlayer('مين يدفع؟',p=>play({color:col,target:p.id}))});
  });
  if(c.type==='action'){
    const a=c.action;
    if(a==='passGo'||a==='doubleRent'||a==='birthday')btns.push({label:G.ACTIONS[a].icon+' العبها',fn:()=>play({})});
    if(a==='debt')btns.push({label:'🧾 اختار لاعب يدفع 5',fn:()=>pickPlayer('مين يدفع 5؟',p=>play({target:p.id}))});
    if(a==='house'||a==='hotel')me.completeSets.forEach(col=>btns.push({label:G.ACTIONS[a].icon+' على '+G.COLORS[col].name,fn:()=>play({color:col})}));
    if(a==='stealSet')btns.push({label:'🦅 اختار مجموعة تسرقها',fn:()=>{
      const opts=[];view.players.filter(p=>p.id!==myId).forEach(p=>p.completeSets.forEach(col=>opts.push({label:p.name+': '+G.COLORS[col].name,fn:()=>play({target:p.id,color:col})})));
      if(opts.length)sheet('تسرق مجموعة مين؟',opts);else alert('مفيش حد عنده مجموعة كاملة لسه');
    }});
    if(a==='stealOne')btns.push({label:'🫳 اختار عقار تنشله',fn:()=>{
      const opts=[];view.players.filter(p=>p.id!==myId).forEach(p=>p.table.filter(x=>!p.completeSets.includes(x.color))
        .forEach(x=>opts.push({label:p.name+': '+x.name+' ('+G.COLORS[x.color].name+')',fn:()=>play({target:p.id,cardId:x.id})})));
      if(opts.length)sheet('تنشل إيه؟',opts);else alert('مفيش عقارات قابلة للنشل');
    }});
    if(a==='swap')btns.push({label:'🔁 بدّل عقار',fn:()=>{
      const mine=me.table.filter(x=>!me.completeSets.includes(x.color));
      if(!mine.length){alert('معندكش عقار برا مجموعة كاملة تبدّله');return;}
      sheet('هتبدّل إيه من عندك؟',mine.map(m=>({label:m.name+' ('+G.COLORS[m.color].name+')',fn:()=>{
        const opts=[];view.players.filter(p=>p.id!==myId).forEach(p=>p.table.filter(x=>!p.completeSets.includes(x.color))
          .forEach(x=>opts.push({label:p.name+': '+x.name+' ('+G.COLORS[x.color].name+')',fn:()=>play({target:p.id,cardId:x.id,myCardId:m.id})})));
        if(opts.length)sheet('تاخد إيه بداله؟',opts);else alert('مفيش عقارات عند غيرك قابلة للتبديل');
      }})));
    }});
    if(a==='no')btns.push({label:'✋ دي بتتلعب كرد بس لما حد يهاجمك',fn:()=>{}});
  }
  if(c.type!=='property'&&c.type!=='wild'&&c.type!=='money')
    btns.push({label:'🏦 حطها في البنك ('+c.value+') بدل ما تلعبها',fn:()=>play({asMoney:true})});
  sheet(cardTitle(c)+' — '+c.name,btns);
}
function paySheet(){
  const me=view.players[myId]; const amount=view.pending.amount;
  const items=[];
  me.bank.forEach(c=>items.push({id:c.id,label:'🏦 '+c.name+' ('+c.value+')',value:c.value}));
  Object.keys(me.houses).forEach(col=>items.push({id:'house:'+col,label:'🏠 بيت '+G.COLORS[col].name+' (3)',value:3}));
  Object.keys(me.hotels).forEach(col=>items.push({id:'hotel:'+col,label:'🏨 فندق '+G.COLORS[col].name+' (4)',value:4}));
  me.table.forEach(c=>items.push({id:c.id,label:'🏘️ '+c.name+' ('+G.COLORS[c.color].name+') ('+c.value+')',value:c.value}));
  $('sheetTitle').textContent='ادفع '+amount+' — اختار من البنك/العقارات (مفيش باقي)';
  $('sheetBody').innerHTML=items.map((it,i)=>'<label><input type="checkbox" data-i="'+i+'"> '+esc(it.label)+'</label>').join('')
    +'<button id="payAuto">🤖 ادفع تلقائيًا بأقل خسارة</button><button id="payGo">💸 ادفع اللي اخترته</button>';
  $('sheet').hidden=false;
  $('payAuto').onclick=()=>{closeSheet();
    const sorted=items.slice().sort((a,b)=>a.value-b.value);const chosen=[];let sum=0;
    for(const it of sorted){if(sum>=amount)break;chosen.push(it.id);sum+=it.value;}
    sendIntent({t:'pay',cardIds:chosen});};
  $('payGo').onclick=()=>{
    const chosen=[...document.querySelectorAll('#sheetBody input:checked')].map(el=>items[+el.dataset.i].id);
    closeSheet();sendIntent({t:'pay',cardIds:chosen});};
}
$('btnEndTurn').onclick=()=>{
  const me=view.players[myId];
  if(me.hand.length<=7){sendIntent({t:'endTurn',discardIds:[]});return;}
  const need=me.hand.length-7;
  $('sheetTitle').textContent='إيدك فيها '+me.hand.length+' — ارمي '+need+' كارت';
  $('sheetBody').innerHTML=me.hand.map((c,i)=>'<label><input type="checkbox" data-i="'+i+'"> '+esc(cardTitle(c)+' — '+c.name)+'</label>').join('')
    +'<button id="discGo">ارمي وانهي الدور</button>';
  $('sheet').hidden=false;
  $('discGo').onclick=()=>{
    const chosen=[...document.querySelectorAll('#sheetBody input:checked')].map(el=>me.hand[+el.dataset.i].id);
    if(chosen.length<need){alert('لازم ترمي '+need+' على الأقل');return;}
    closeSheet();sendIntent({t:'endTurn',discardIds:chosen});};
};
