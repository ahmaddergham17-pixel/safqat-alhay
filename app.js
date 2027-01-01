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
  $('lobbyList').innerHTML=lobby.map((p,i)=>'<li>'+(p.bot?'🤖 ':'🧑 ')+esc(p.name)+(i===myId&&mode!=='host'?' (انت)':'')+(i===0?' 👑':'')+'</li>').join('');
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
// ---------- rendering ----------
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function refresh(){ view=G.publicState(state,myId); render(); }
function cardTitle(c){
  if(c.type==='property')return G.COLORS[c.color].name;
  if(c.type==='wild')return 'عقار حر';
  if(c.type==='money')return 'فلوس';
  if(c.type==='rent')return 'إيجار';
  if(c.type==='rentWild')return 'إيجار حر';
  return G.ACTIONS[c.action].icon+' '+c.name;
}
function cardColor(c){
  if(c.type==='property')return G.COLORS[c.color].hex;
  if(c.type==='wild')return 'linear-gradient(90deg,'+c.colors.map(x=>G.COLORS[x].hex).join(',')+')';
  if(c.type==='money')return '#2e7d4f';
  if(c.type==='rent')return 'linear-gradient(90deg,'+c.colors.map(x=>G.COLORS[x].hex).join(',')+')';
  if(c.type==='rentWild')return '#7a4d9e';
  return '#b8542e';
}
function cardDesc(c){
  if(c.type==='property')return 'مجموعة من '+G.COLORS[c.color].size;
  if(c.type==='wild')return c.colors.map(x=>G.COLORS[x].name).join(' / ');
  if(c.type==='rent')return c.colors.map(x=>G.COLORS[x].name).join(' / ')+' — الكل يدفع';
  if(c.type==='rentWild')return 'أي لون — لاعب واحد يدفع';
  if(c.type==='action')return G.ACTIONS[c.action].desc;
  return '';
}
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
    ?'<div><button onclick="window._sayNo()">✋ ممنوع!</button><button onclick="window._passNo()">سيبه يعدي</button></div>':'')
    +(view.pending&&view.pending.awaiting==='pay'&&view.pending.responder===myId
    ?'<div><button onclick="window._payUI()">💸 ادفع دلوقتي</button></div>':'');
  $('players').innerHTML=view.players.map(p=>{
    const by={}; p.table.forEach(c=>{(by[c.color]=by[c.color]||[]).push(c);});
    const sets=Object.entries(by).map(([col,cards])=>{
      const complete=cards.length>=G.COLORS[col].size;
      return '<span class="set'+(complete?' complete':'')+'" style="background:'+G.COLORS[col].hex+'">'+G.COLORS[col].name+' '+cards.length+'/'+G.COLORS[col].size
        +(p.houses[col]?' 🏠':'')+(p.hotels[col]?' 🏨':'')+'</span>';
    }).join('')||'<span class="bank">لسه مفيش عقارات</span>';
    return '<div class="player'+(view.turn===p.id&&view.phase==='playing'?' turn':'')+(p.id===myId?' me':'')+'">'
      +'<h4>'+(p.bot?'🤖':'🧑')+' '+esc(p.name)+(p.id===myId?' (انت)':'')+(p.connected===false?' 📴':'')
      +' — 🃏 '+p.handCount+' | 🏦 '+p.bankTotal+' | ⭐ مجموعات كاملة: '+p.completeSets.length+'/3</h4>'
      +'<div class="sets">'+sets+'</div></div>';
  }).join('');
  $('log').innerHTML=view.log.slice(-8).map(esc).join('<br>');
  $('log').scrollTop=1e6;
  $('myInfo').innerHTML='<b>إيدك</b> ('+(me.hand?me.hand.length:0)+' كارت) — دوس على كارت عشان تلعبه';
  $('hand').innerHTML=(me.hand||[]).map(c=>
    '<div class="card" data-id="'+c.id+'"><div class="top" style="background:'+cardColor(c)+'">'+esc(cardTitle(c))+'</div>'
    +'<div class="nm">'+esc(c.name)+'</div><div class="ds">'+esc(cardDesc(c))+'</div>'
    +'<div class="val">'+c.value+'</div></div>').join('');
  document.querySelectorAll('#hand .card').forEach(el=>el.onclick=()=>cardSheet(el.dataset.id));
  $('btnEndTurn').disabled=!(view.phase==='playing'&&view.turn===myId&&!view.pending);
}
window._sayNo=()=>sendIntent({t:'sayNo'});
window._passNo=()=>sendIntent({t:'passNo'});
window._payUI=()=>paySheet();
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
