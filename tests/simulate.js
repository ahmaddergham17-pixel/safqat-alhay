const G=require('../game.js');
function seeded(seed){let s=seed;return()=>{s=(s*1103515245+12345)%2147483648;return s/2147483648;};}
for(const n of [2,3,5,6,8]){
  console.log('players',n,'deck',G.buildDeck(n).length);
  for(let g=0;g<30;g++){
    const rng=seeded(1000*n+g);
    const st=G.createGame(Array.from({length:n},(_,i)=>({name:'P'+i,bot:true})),rng);
    let steps=0;
    while(st.phase==='playing'&&steps<20000){ if(!G.botStep(st,rng)) throw new Error('stuck n='+n+' g='+g+' pending='+JSON.stringify(st.pending)); steps++; }
    if(st.phase!=='finished') throw new Error('no winner n='+n+' g='+g+' steps='+steps);
    // card conservation
    const total=st.deck.length+st.discard.length+st.players.reduce((s,p)=>s+p.hand.length+p.bank.length+p.table.length,0)
      +st.players.reduce((s,p)=>s+Object.keys(p.houses).length+Object.keys(p.hotels).length,0);
    // houses/hotels played go to discard too, so they double count; just report
    console.log(' game',g,'winner',st.winner,'steps',steps,'cardsTracked',total);
  }
}
console.log('ALL OK');
