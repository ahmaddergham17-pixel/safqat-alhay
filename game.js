// صفقة الحي — original card game engine (no third-party branding/assets)
// Works in browser (window.Safqa) and Node (module.exports) for tests.
(function (root) {
'use strict';
const COLORS = {
  brown:{name:'الحي القديم',hex:'#8d5a2b',size:2,rents:[1,2]},
  sky:{name:'الكورنيش',hex:'#4db6e2',size:3,rents:[1,2,3]},
  pink:{name:'حي الورد',hex:'#e26aa5',size:3,rents:[1,2,4]},
  orange:{name:'السوق',hex:'#f08c2e',size:3,rents:[1,3,5]},
  red:{name:'حي النار',hex:'#d63a2f',size:3,rents:[2,3,6]},
  yellow:{name:'حي الشمس',hex:'#e8c832',size:3,rents:[2,4,6]},
  green:{name:'الحدائق',hex:'#3d9e4d',size:3,rents:[2,4,7]},
  navy:{name:'حي القلعة',hex:'#2b4c9e',size:2,rents:[3,8]},
  rail:{name:'المحطات',hex:'#444a52',size:4,rents:[1,2,3,4]},
  util:{name:'المرافق',hex:'#7a9e43',size:2,rents:[1,2]},
};
const PROP_NAMES = {
  brown:['زقاق الحدادين','بيت العمدة'], sky:['كشك الكورنيش','مقهى البحر','برج المنارة'],
  pink:['محل الورد','صالون الياسمين','بوتيك الورد'], orange:['دكان العطار','سوق الخضار','فرن الحارة'],
  red:['مطعم المشويات','سينما الحمراء','نادي الحي'], yellow:['مخبز الشمس','مدرسة النور','مكتبة الحي'],
  green:['حديقة الليمون','مشتل الورد','نادي الحدائق'], navy:['برج القلعة','قصر الأمير'],
  rail:['محطة الشمال','محطة الجنوب','محطة الشرق','محطة الغرب'], util:['شركة المياه','شركة الكهرباء'],
};
const PROP_VALUE = {brown:1,sky:1,pink:2,orange:2,red:3,yellow:3,green:4,navy:4,rail:2,util:2};
const ACTIONS = {
  stealSet:{name:'خطف الصفقة',icon:'🦅',value:5,desc:'اسرق مجموعة كاملة من لاعب'},
  no:{name:'ممنوع!',icon:'✋',value:4,desc:'الغي أي أكشن ضدك (وتتلعب على ممنوع تانية)'},
  stealOne:{name:'نشل سريع',icon:'🫳',value:3,desc:'اسرق عقار واحد مش من مجموعة كاملة'},
  swap:{name:'مقايضة إجبارية',icon:'🔁',value:3,desc:'بدّل عقار من عندك بعقار من عند لاعب'},
  debt:{name:'محصّل الديون',icon:'🧾',value:3,desc:'لاعب واحد يدفع لك 5'},
  birthday:{name:'عيد ميلادي',icon:'🎂',value:2,desc:'كل اللعيبة يدفعوا لك 2'},
  passGo:{name:'عدّي واكسب',icon:'🎁',value:1,desc:'اسحب كارتين زيادة'},
  house:{name:'بيت',icon:'🏠',value:3,desc:'+3 إيجار على مجموعة كاملة'},
  hotel:{name:'فندق',icon:'🏨',value:4,desc:'+4 إيجار فوق البيت على مجموعة كاملة'},
  doubleRent:{name:'إيجار مضاعف',icon:'✖️2',value:1,desc:'العبها مع كارت إيجار فيضاعف'},
};
let uid = 1;
function card(type, extra){ return Object.assign({id:'c'+(uid++), type}, extra||{}); }
function buildDeck(playerCount){
  uid = 1;
  const copies = playerCount > 5 ? 2 : 1; // ≤5 standard single deck; 6–8 expanded double deck
  const deck = [];
  for (let k=0;k<copies;k++){
    for (const [color, names] of Object.entries(PROP_NAMES))
      names.forEach(n => deck.push(card('property',{color,name:n,value:PROP_VALUE[color]})));
    // wild properties: 2-color wilds + full wilds
    const pairs = [['sky','rail'],['pink','orange'],['red','yellow'],['green','navy'],['brown','sky'],['rail','util'],['green','rail'],['orange','pink'],['navy','rail']];
    pairs.forEach(p => deck.push(card('wild',{colors:p,name:'عقار حر',value:2,color:p[0]})));
    deck.push(card('wild',{colors:Object.keys(COLORS),name:'عقار حر ذهبي',value:0,color:'sky'}));
    deck.push(card('wild',{colors:Object.keys(COLORS),name:'عقار حر ذهبي',value:0,color:'sky'}));
    // rent cards: 5 two-color (all pay) x2, 3 wild rent (one pays)
    const rentPairs = [['brown','sky'],['pink','orange'],['red','yellow'],['green','navy'],['rail','util']];
    rentPairs.forEach(p => { deck.push(card('rent',{colors:p,name:'إيجار',value:1})); deck.push(card('rent',{colors:p,name:'إيجار',value:1})); });
    for (let i=0;i<3;i++) deck.push(card('rentWild',{name:'إيجار حر',value:3}));
    // actions
    const counts = {stealSet:2,no:3,stealOne:3,swap:3,debt:3,birthday:3,passGo:10,house:3,hotel:2,doubleRent:2};
    for (const [a,n] of Object.entries(counts))
      for (let i=0;i<n;i++) deck.push(card('action',{action:a,name:ACTIONS[a].name,value:ACTIONS[a].value}));
    // money: 1x6,2x5,3x3,4x3,5x2,10x1 = 20
    [[1,6],[2,5],[3,3],[4,3],[5,2],[10,1]].forEach(([v,n])=>{
      for (let i=0;i<n;i++) deck.push(card('money',{name:v+' مليون',value:v}));
    });
  }
  return deck;
}
function shuffle(a, rng){ rng = rng||Math.random; for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; }

function createGame(players, rng){ // players: [{name, bot}]
  const deck = shuffle(buildDeck(players.length), rng);
  const st = {
    players: players.map((p,i)=>({id:i,name:p.name,bot:!!p.bot,hand:[],bank:[],table:[],houses:{},hotels:{},connected:true})),
    deck, discard:[], turn:0, playsLeft:3, phase:'playing', pending:null, winner:null,
    log:[], doubleRent:false, startedWith:players.length,
  };
  for (let r=0;r<5;r++) st.players.forEach(p=>p.hand.push(st.deck.pop()));
  log(st, 'بدأت اللعبة! أول واحد يجمّع 3 مجموعات كاملة بألوان مختلفة يكسب.');
  drawForTurn(st, st.players[0]);
  return st;
}
function log(st,msg){ st.log.push(msg); if(st.log.length>80) st.log.shift(); }
function drawCards(st,p,n){
  for(let i=0;i<n;i++){
    if(!st.deck.length){ if(!st.discard.length) break; st.deck = shuffle(st.discard.splice(0)); log(st,'خلص الدك، اتخلطت الكروت المرمية.'); }
    p.hand.push(st.deck.pop());
  }
}
function drawForTurn(st,p){ drawCards(st,p, p.hand.length===0?5:2); }
function setsOf(p){
  const by={}; p.table.forEach(c=>{ (by[c.color]=by[c.color]||[]).push(c); });
  return by;
}
function completeSets(p){
  const by=setsOf(p); return Object.keys(by).filter(c=>by[c].length>=COLORS[c].size);
}
function checkWin(st){
  for(const p of st.players){ if(completeSets(p).length>=3){ st.winner=p.id; st.phase='finished'; log(st,'🏆 '+p.name+' كسب اللعبة!'); return true; } }
  return false;
}
function rentFor(p,color){
  const n=(setsOf(p)[color]||[]).length; if(!n) return 0;
  const rents=COLORS[color].rents; let r=rents[Math.min(n,rents.length)-1];
  if(n>=COLORS[color].size){ if(p.houses[color]) r+=3; if(p.hotels[color]) r+=4; }
  return r;
}
function assetsValue(p){ return p.bank.reduce((s,c)=>s+c.value,0)+p.table.reduce((s,c)=>s+c.value,0)
  +Object.keys(p.houses).length*3+Object.keys(p.hotels).length*4; }
function findInHand(p,id){ return p.hand.findIndex(c=>c.id===id); }
function removeFromHand(p,id){ const i=findInHand(p,id); return i<0?null:p.hand.splice(i,1)[0]; }

// ---- pending action resolution (No-card window, then effect/payments) ----
// pending: {kind, from, targets:[ids], amount|color|cardId|myCardId, noChain:0, awaiting:'no'|'pay', currentTarget}
function startPending(st, pend){
  st.pending = Object.assign({noChain:0, awaiting:'no'}, pend);
  advancePending(st);
}
function currentResponder(st){
  const pd=st.pending; if(!pd) return null;
  if(pd.awaiting==='no'){
    // responder alternates: target first, then attacker if target said No, etc.
    const target = pd.targets[0];
    return pd.noChain%2===0 ? target : pd.from;
  }
  return pd.targets[0];
}
function advancePending(st){
  const pd=st.pending; if(!pd) return;
  if(!pd.targets.length){ st.pending=null; afterAction(st); return; }
  const responder = st.players[currentResponder(st)];
  const hasNo = responder.hand.some(c=>c.type==='action'&&c.action==='no');
  if(pd.awaiting==='no' && !hasNo){
    // cannot say no -> resolve against this target
    resolveAgainstTarget(st);
  }
}
function sayNo(st, playerId){
  const pd=st.pending; if(!pd||pd.awaiting!=='no') return err('مفيش أكشن مستني رد');
  if(currentResponder(st)!==playerId) return err('مش دورك ترد');
  const p=st.players[playerId];
  const c=p.hand.find(c=>c.type==='action'&&c.action==='no');
  if(!c) return err('معندكش كارت ممنوع');
  removeFromHand(p,c.id); st.discard.push(c);
  pd.noChain++; log(st,'✋ '+p.name+' لعب «ممنوع!»');
  advancePending(st); return ok();
}
function passNo(st, playerId){
  const pd=st.pending; if(!pd||pd.awaiting!=='no') return err('مفيش أكشن مستني رد');
  if(currentResponder(st)!==playerId) return err('مش دورك ترد');
  resolveAgainstTarget(st); return ok();
}
function resolveAgainstTarget(st){
  const pd=st.pending; const targetId=pd.targets[0];
  const cancelled = pd.noChain%2===1; // odd number of No cards -> action cancelled for this target
  pd.noChain=0;
  if(cancelled){
    log(st,'الأكشن اتلغى ضد '+st.players[targetId].name+'.');
    pd.targets.shift(); advancePending(st); return;
  }
  if(pd.kind==='pay'){
    pd.awaiting='pay'; pd.currentTarget=targetId;
    if(assetsValue(st.players[targetId])===0){ log(st,st.players[targetId].name+' معندوش حاجة يدفع بيها.'); pd.targets.shift(); pd.awaiting='no'; advancePending(st); }
    return;
  }
  applySteal(st,pd,targetId);
  pd.targets.shift(); advancePending(st);
}
function applySteal(st,pd,targetId){
  const from=st.players[pd.from], target=st.players[targetId];
  if(pd.kind==='stealSet'){
    const moving=target.table.filter(c=>c.color===pd.color);
    target.table=target.table.filter(c=>c.color!==pd.color);
    moving.forEach(c=>from.table.push(c));
    if(target.houses[pd.color]){ from.houses[pd.color]=true; delete target.houses[pd.color]; }
    if(target.hotels[pd.color]){ from.hotels[pd.color]=true; delete target.hotels[pd.color]; }
    log(st,'🦅 '+from.name+' سرق مجموعة '+COLORS[pd.color].name+' كاملة من '+target.name+'!');
  } else if(pd.kind==='stealOne'){
    const i=target.table.findIndex(c=>c.id===pd.cardId);
    if(i>=0){ const [c]=target.table.splice(i,1); from.table.push(c); log(st,'🫳 '+from.name+' نشل «'+c.name+'» من '+target.name+'.'); }
  } else if(pd.kind==='swap'){
    const i=target.table.findIndex(c=>c.id===pd.cardId);
    const j=from.table.findIndex(c=>c.id===pd.myCardId);
    if(i>=0&&j>=0){ const [c]=target.table.splice(i,1); const [d]=from.table.splice(j,1);
      from.table.push(c); target.table.push(d);
      log(st,'🔁 '+from.name+' بدّل «'+d.name+'» بـ«'+c.name+'» مع '+target.name+'.'); }
  }
  checkWin(st);
}
function pay(st, playerId, cardIds){ // cardIds from bank/table; houses/hotels as 'house:color'
  const pd=st.pending; if(!pd||pd.awaiting!=='pay') return err('مفيش دفع مطلوب');
  if(pd.targets[0]!==playerId) return err('مش انت اللي هتدفع');
  const payer=st.players[playerId], creditor=st.players[pd.from];
  const totalAssets=assetsValue(payer);
  let sum=0; const chosen=[];
  for(const id of cardIds){
    if(id.startsWith('house:')){ const col=id.slice(6); if(payer.houses[col]){sum+=3;chosen.push({house:col});} }
    else if(id.startsWith('hotel:')){ const col=id.slice(6); if(payer.hotels[col]){sum+=4;chosen.push({hotel:col});} }
    else { const c=payer.bank.find(c=>c.id===id)||payer.table.find(c=>c.id===id); if(c){sum+=c.value;chosen.push({card:c});} }
  }
  if(sum<pd.amount && sum<totalAssets) return err('لازم تدفع '+pd.amount+' على الأقل (أو كل اللي معاك لو أقل)');
  for(const ch of chosen){
    if(ch.house){ delete payer.houses[ch.house]; creditor.bank.push(card('action',{action:'house',name:'بيت',value:3})); }
    else if(ch.hotel){ delete payer.hotels[ch.hotel]; creditor.bank.push(card('action',{action:'hotel',name:'فندق',value:4})); }
    else {
      const c=ch.card;
      payer.bank=payer.bank.filter(x=>x.id!==c.id); payer.table=payer.table.filter(x=>x.id!==c.id);
      if(c.type==='property'||c.type==='wild') creditor.table.push(c); else creditor.bank.push(c);
    }
  }
  log(st,'💸 '+payer.name+' دفع '+sum+' لـ'+creditor.name+'.');
  pd.targets.shift(); pd.awaiting='no';
  if(checkWin(st)) { st.pending=null; return ok(); }
  advancePending(st); return ok();
}
function afterAction(st){ checkWin(st); }

// ---- main moves ----
function ok(){return{ok:true};} function err(m){return{ok:false,error:m};}
function playCard(st, playerId, cardId, opts){
  opts=opts||{};
  if(st.phase!=='playing') return err('اللعبة خلصت');
  if(st.pending) return err('استنى الأكشن الحالي يخلص');
  if(st.turn!==playerId) return err('مش دورك');
  if(st.playsLeft<=0) return err('خلصت لعباتك، انهي الدور');
  const p=st.players[playerId];
  const c=p.hand.find(c=>c.id===cardId); if(!c) return err('الكارت مش في إيدك');
  const others=st.players.filter(x=>x.id!==playerId).map(x=>x.id);

  if(opts.asMoney){
    if(c.type==='property'||c.type==='wild') return err('العقار مينفعش يبقى فلوس');
    removeFromHand(p,cardId); p.bank.push(c); st.playsLeft--;
    log(st,'🏦 '+p.name+' حط '+c.value+' في البنك.'); return ok();
  }
  if(c.type==='money'){ removeFromHand(p,cardId); p.bank.push(c); st.playsLeft--; log(st,'🏦 '+p.name+' حط '+c.value+' في البنك.'); return ok(); }
  if(c.type==='property'||c.type==='wild'){
    if(c.type==='wild'){ if(!opts.color||!c.colors.includes(opts.color)) return err('اختار لون العقار الحر'); c.color=opts.color; }
    removeFromHand(p,cardId); p.table.push(c); st.playsLeft--;
    log(st,'🏘️ '+p.name+' نزل «'+c.name+'» ('+COLORS[c.color].name+').');
    checkWin(st); return ok();
  }
  if(c.type==='rent'||c.type==='rentWild'){
    let color=opts.color;
    if(c.type==='rent'){ if(!color||!c.colors.includes(color)) return err('اختار لون الإيجار'); }
    else if(!color||!COLORS[color]) return err('اختار لون الإيجار');
    const amount=rentFor(p,color); if(!amount) return err('معندكش عقارات من اللون ده');
    let targets=others;
    if(c.type==='rentWild'){ if(opts.target==null||opts.target===playerId) return err('اختار لاعب يدفع'); targets=[opts.target]; }
    removeFromHand(p,cardId); st.discard.push(c); st.playsLeft--;
    const total=amount*(st.doubleRent?2:1); st.doubleRent=false;
    log(st,'🧾 '+p.name+' طلب إيجار '+COLORS[color].name+': '+total+' من '+(c.type==='rentWild'?st.players[targets[0]].name:'كل اللعيبة')+'.');
    startPending(st,{kind:'pay',from:playerId,targets:targets.slice(),amount:total});
    return ok();
  }
  if(c.type==='action'){
    const a=c.action;
    if(a==='no') return err('كارت ممنوع بيتلعب كرد بس');
    if(a==='passGo'){ removeFromHand(p,cardId); st.discard.push(c); st.playsLeft--; drawCards(st,p,2); log(st,'🎁 '+p.name+' سحب كارتين زيادة.'); return ok(); }
    if(a==='doubleRent'){ removeFromHand(p,cardId); st.discard.push(c); st.playsLeft--; st.doubleRent=true; log(st,'✖️2 '+p.name+' هيضاعف الإيجار الجاي.'); return ok(); }
    if(a==='house'||a==='hotel'){
      const color=opts.color;
      if(!color||!completeSets(p).includes(color)) return err('اختار مجموعة كاملة عندك');
      if(a==='house'&&p.houses[color]) return err('المجموعة دي عليها بيت خلاص');
      if(a==='hotel'&&!p.houses[color]) return err('لازم بيت الأول قبل الفندق');
      if(a==='hotel'&&p.hotels[color]) return err('المجموعة دي عليها فندق خلاص');
      removeFromHand(p,cardId); st.discard.push(c); st.playsLeft--;
      if(a==='house')p.houses[color]=true; else p.hotels[color]=true;
      log(st,(a==='house'?'🏠':'🏨')+' '+p.name+' حط '+(a==='house'?'بيت':'فندق')+' على '+COLORS[color].name+'.');
      return ok();
    }
    if(a==='birthday'){ removeFromHand(p,cardId); st.discard.push(c); st.playsLeft--;
      log(st,'🎂 عيد ميلاد '+p.name+'! كل واحد يدفع 2.');
      startPending(st,{kind:'pay',from:playerId,targets:others.slice(),amount:2}); return ok(); }
    if(a==='debt'){ if(opts.target==null||opts.target===playerId) return err('اختار لاعب يدفع');
      removeFromHand(p,cardId); st.discard.push(c); st.playsLeft--;
      log(st,'🧾 '+p.name+' طالب '+st.players[opts.target].name+' بـ5.');
      startPending(st,{kind:'pay',from:playerId,targets:[opts.target],amount:5}); return ok(); }
    if(a==='stealSet'){ const t=st.players[opts.target];
      if(!t||opts.target===playerId) return err('اختار لاعب');
      if(!opts.color||!completeSets(t).includes(opts.color)) return err('اختار مجموعة كاملة عند اللاعب');
      removeFromHand(p,cardId); st.discard.push(c); st.playsLeft--;
      log(st,'🦅 '+p.name+' بيحاول يخطف مجموعة '+COLORS[opts.color].name+' من '+t.name+'!');
      startPending(st,{kind:'stealSet',from:playerId,targets:[opts.target],color:opts.color}); return ok(); }
    if(a==='stealOne'){ const t=st.players[opts.target];
      if(!t||opts.target===playerId) return err('اختار لاعب');
      const tc=t.table.find(x=>x.id===opts.cardId); if(!tc) return err('اختار عقار');
      if(completeSets(t).includes(tc.color)) return err('مينفعش تسرق من مجموعة كاملة');
      removeFromHand(p,cardId); st.discard.push(c); st.playsLeft--;
      log(st,'🫳 '+p.name+' بيحاول ينشل «'+tc.name+'» من '+t.name+'.');
      startPending(st,{kind:'stealOne',from:playerId,targets:[opts.target],cardId:opts.cardId}); return ok(); }
    if(a==='swap'){ const t=st.players[opts.target];
      if(!t||opts.target===playerId) return err('اختار لاعب');
      const tc=t.table.find(x=>x.id===opts.cardId); if(!tc) return err('اختار عقار من عنده');
      const mc=p.table.find(x=>x.id===opts.myCardId); if(!mc) return err('اختار عقار من عندك');
      if(completeSets(t).includes(tc.color)||completeSets(p).includes(mc.color)) return err('مينفعش تبديل من مجموعة كاملة');
      removeFromHand(p,cardId); st.discard.push(c); st.playsLeft--;
      log(st,'🔁 '+p.name+' بيحاول يبدّل «'+mc.name+'» بـ«'+tc.name+'» مع '+t.name+'.');
      startPending(st,{kind:'swap',from:playerId,targets:[opts.target],cardId:opts.cardId,myCardId:opts.myCardId}); return ok(); }
  }
  return err('حركة غير معروفة');
}
function moveWild(st, playerId, cardId, color){ // free recolor of own wild on table, own turn
  if(st.turn!==playerId||st.pending) return err('مش دورك');
  const p=st.players[playerId]; const c=p.table.find(x=>x.id===cardId);
  if(!c||c.type!=='wild'||!c.colors.includes(color)) return err('مينفعش');
  c.color=color; checkWin(st); return ok();
}
function endTurn(st, playerId, discardIds){
  if(st.phase!=='playing') return err('اللعبة خلصت');
  if(st.pending) return err('استنى الأكشن الحالي يخلص');
  if(st.turn!==playerId) return err('مش دورك');
  const p=st.players[playerId];
  discardIds=discardIds||[];
  if(p.hand.length-discardIds.length>7) return err('لازم ترمي لحد ما إيدك تبقى 7');
  for(const id of discardIds){ const c=removeFromHand(p,id); if(c) st.discard.push(c); }
  st.doubleRent=false;
  st.turn=(st.turn+1)%st.players.length; st.playsLeft=3;
  const np=st.players[st.turn];
  drawForTurn(st,np);
  log(st,'▶️ دور '+np.name+'.');
  return ok();
}

// ---- bot brain ----
function botPayChoice(p, amount){
  const items=[];
  p.bank.slice().sort((a,b)=>a.value-b.value).forEach(c=>items.push({id:c.id,value:c.value,score:c.value}));
  Object.keys(p.houses).forEach(col=>items.push({id:'house:'+col,value:3,score:30}));
  Object.keys(p.hotels).forEach(col=>items.push({id:'hotel:'+col,value:4,score:40}));
  p.table.slice().sort((a,b)=>a.value-b.value).forEach(c=>{
    const complete=completeSets(p).includes(c.color);
    items.push({id:c.id,value:c.value,score:c.value+(complete?50:10)});
  });
  items.sort((a,b)=>a.score-b.score);
  const chosen=[]; let sum=0;
  for(const it of items){ if(sum>=amount) break; chosen.push(it.id); sum+=it.value; }
  return chosen;
}
function botStep(st, rng){
  rng=rng||Math.random;
  if(st.phase!=='playing') return false;
  if(st.pending){
    const pd=st.pending;
    if(pd.awaiting==='no'){
      const rid=currentResponder(st); const r=st.players[rid];
      if(!r.bot) return false;
      const big = pd.kind==='stealSet'||(pd.kind==='pay'&&pd.amount>=5);
      if(big||rng()<0.35) sayNo(st,rid); else passNo(st,rid);
      return true;
    }
    const pid=pd.targets[0]; const payer=st.players[pid];
    if(!payer.bot) return false;
    pay(st,pid,botPayChoice(payer,pd.amount));
    return true;
  }
  const p=st.players[st.turn];
  if(!p.bot) return false;
  if(st.playsLeft>0){
    const mv=botChooseMove(st,p,rng);
    if(mv){ const r=playCard(st,p.id,mv.cardId,mv.opts); if(r.ok) return true; }
  }
  const excess=p.hand.length-7;
  const discards=excess>0?p.hand.slice().sort((a,b)=>a.value-b.value).slice(0,excess).map(c=>c.id):[];
  endTurn(st,p.id,discards);
  return true;
}
function botChooseMove(st,p,rng){
  const others=st.players.filter(x=>x.id!==p.id);
  const richest=others.slice().sort((a,b)=>assetsValue(b)-assetsValue(a))[0];
  const hand=p.hand;
  // 1) steal a complete set
  let c=hand.find(c=>c.type==='action'&&c.action==='stealSet');
  if(c){ for(const o of others){ const cs=completeSets(o); if(cs.length) return{cardId:c.id,opts:{target:o.id,color:cs[0]}}; } }
  // 2) play properties (wild -> color closest to complete)
  c=hand.find(c=>c.type==='property');
  if(c) return{cardId:c.id,opts:{}};
  c=hand.find(c=>c.type==='wild');
  if(c){ const by=setsOf(p); let best=c.colors[0],bestScore=-1;
    for(const col of c.colors){ const n=(by[col]||[]).length; const s=n/COLORS[col].size; if(s>bestScore){bestScore=s;best=col;} }
    return{cardId:c.id,opts:{color:best}}; }
  // 3) house/hotel
  c=hand.find(c=>c.type==='action'&&c.action==='house');
  if(c){ const cs=completeSets(p).filter(col=>!p.houses[col]); if(cs.length) return{cardId:c.id,opts:{color:cs[0]}}; }
  c=hand.find(c=>c.type==='action'&&c.action==='hotel');
  if(c){ const cs=completeSets(p).filter(col=>p.houses[col]&&!p.hotels[col]); if(cs.length) return{cardId:c.id,opts:{color:cs[0]}}; }
  // 4) rent (with double if available and rent decent)
  const rentCard=hand.find(c=>c.type==='rent'||c.type==='rentWild');
  if(rentCard){
    const colors=rentCard.type==='rent'?rentCard.colors:Object.keys(COLORS);
    let best=null,bestAmt=0;
    for(const col of colors){ const a=rentFor(p,col); if(a>bestAmt){bestAmt=a;best=col;} }
    if(best&&bestAmt>=2){
      const dbl=hand.find(c=>c.type==='action'&&c.action==='doubleRent');
      if(dbl&&!st.doubleRent&&st.playsLeft>=2) return{cardId:dbl.id,opts:{}};
      return{cardId:rentCard.id,opts:{color:best,target:richest.id}};
    }
  }
  // 5) money actions
  c=hand.find(c=>c.type==='action'&&c.action==='debt');
  if(c&&assetsValue(richest)>=3) return{cardId:c.id,opts:{target:richest.id}};
  c=hand.find(c=>c.type==='action'&&c.action==='birthday');
  if(c) return{cardId:c.id,opts:{}};
  c=hand.find(c=>c.type==='action'&&c.action==='passGo');
  if(c) return{cardId:c.id,opts:{}};
  // 6) steal one / swap to complete a set
  const by=setsOf(p);
  c=hand.find(c=>c.type==='action'&&c.action==='stealOne');
  if(c){ for(const o of others){ const cs=completeSets(o);
    const t=o.table.find(x=>!cs.includes(x.color)&&by[x.color]&&(by[x.color].length===COLORS[x.color].size-1));
    if(t) return{cardId:c.id,opts:{target:o.id,cardId:t.id}}; } }
  // 7) bank money / bank a spare action
  c=hand.find(c=>c.type==='money');
  if(c) return{cardId:c.id,opts:{}};
  c=hand.find(c=>c.type==='action'&&!['no','stealSet'].includes(c.action));
  if(c&&rng()<0.5) return{cardId:c.id,opts:{asMoney:true}};
  c=hand.find(c=>c.type==='rent'||c.type==='rentWild');
  if(c&&rng()<0.5) return{cardId:c.id,opts:{asMoney:true}};
  return null;
}
function publicState(st, viewerId){
  return {
    phase:st.phase, turn:st.turn, playsLeft:st.playsLeft, winner:st.winner,
    deckCount:st.deck.length, discardCount:st.discard.length, log:st.log.slice(-30),
    discardTop:st.discard.length?st.discard[st.discard.length-1]:null,
    doubleRent:st.doubleRent,
    pending: st.pending?{kind:st.pending.kind,from:st.pending.from,targets:st.pending.targets.slice(),
      amount:st.pending.amount||null,awaiting:st.pending.awaiting,
      responder:st.pending.awaiting==='no'?currentResponder(st):st.pending.targets[0]}:null,
    players: st.players.map(p=>({
      id:p.id,name:p.name,bot:p.bot,connected:p.connected,
      handCount:p.hand.length, hand:p.id===viewerId?p.hand:null,
      bank:p.bank, table:p.table, houses:p.houses, hotels:p.hotels,
      bankTotal:p.bank.reduce((s,c)=>s+c.value,0),
      completeSets:completeSets(p),
    })),
  };
}
const api={COLORS,ACTIONS,buildDeck,createGame,playCard,endTurn,sayNo,passNo,pay,moveWild,botStep,publicState,completeSets,rentFor,assetsValue,setsOf,currentResponder};
if(typeof module!=='undefined'&&module.exports) module.exports=api;
root.Safqa=api;
})(typeof window!=='undefined'?window:globalThis);
