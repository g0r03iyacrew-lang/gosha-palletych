  // Eleven-position polybox sorting, authoritative Telegram server.
  function gpPolyboxCall(input){
    return new Promise((resolve,reject)=>{
      const web=window.Telegram?.WebApp;
      if(!web?.initData||!web.Serverless?.call)return reject(new Error('Откройте игру внутри Telegram'));
      let done=false;
      const timer=setTimeout(()=>{done=true;reject(new Error('Нет ответа. Синхронизируйте смену.'));},12000);
      try{web.Serverless.call('polyboxEngine',input,(err,data)=>{
        if(done)return;done=true;clearTimeout(timer);
        if(err)reject(new Error(err.message||err.type||'Ошибка сервера'));else resolve(data);
      });}catch(e){if(!done){done=true;clearTimeout(timer);reject(e);}}
    });
  }
  function gpServerPolybox(){
    if(game&&game.status!=='done')persistGame();
    clearTimers();game=null;
    app.innerHTML='<main class="screen game-screen" id="gp-polybox">'+pageHeader('Сортировка · полибоксы')+
      '<style>'+
      '#gp-polybox{--pb-yellow:#ffd04e;color:#eef6ff}#gp-polybox .pb-body{padding:0 6px 12px}'+
      '#gp-polybox .pb-hud{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin:6px 0 9px}#gp-polybox .pb-hud div{background:#0d1d2c;border:1px solid #416079;border-radius:10px;padding:7px 2px;text-align:center}#gp-polybox .pb-hud b{display:block;color:var(--pb-yellow);font-size:15px}#gp-polybox .pb-hud small{font-size:10px;color:#b1c6d9}'+
      '#gp-polybox .pb-source{display:grid;grid-template-columns:105px 1fr;gap:12px;align-items:center;padding:9px 10px;background:linear-gradient(145deg,#19374b,#0d1c2a);border:1px solid #55748b;border-radius:13px;margin-bottom:8px}#gp-polybox .pb-source h3{margin:0 0 4px;color:#fff;font-size:13px}#gp-polybox .pb-source small{color:#b4cad8;font-size:11px}#gp-polybox .pb-item{display:flex;align-items:center;gap:8px;margin-top:5px}#gp-polybox .pb-item img{width:44px!important;height:44px!important;object-fit:contain;border-radius:8px}#gp-polybox .pb-label{font-size:11px;color:#b5c8d8}#gp-polybox .pb-route{display:block;font-size:19px;line-height:1.04;color:var(--pb-yellow);overflow-wrap:anywhere;margin:2px 0}'+
      '#gp-polybox .pb-yard{padding:8px;border:1px solid #466a81;border-radius:13px;background:repeating-linear-gradient(90deg,transparent 0,transparent 24.7%,#c2af5325 24.7%,#c2af5325 25%),linear-gradient(160deg,#394954,#182630);box-shadow:inset 0 2px 16px #07121a}'+
      '#gp-polybox .pb-yard-head{display:flex;justify-content:space-between;font-size:11px;color:#dfebf1;align-items:center;margin-bottom:7px}#gp-polybox .pb-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}'+
      '#gp-polybox .pb-slot{position:relative;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:2px;background:#1a2932aa;border:1px dashed #d1b85580;border-radius:7px;padding:3px 2px 5px;color:#fff;min-height:98px;touch-action:manipulation;cursor:pointer}#gp-polybox .pb-slot:active{transform:scale(.97)}#gp-polybox .pb-slot:disabled{opacity:.68}#gp-polybox .pb-slot.pb-good{border:2px solid #81eca3}#gp-polybox .pb-slot.pb-bad{border:2px solid #ff7575}'+
      '#gp-polybox .pb-slot strong{font-family:inherit;font-size:clamp(9px,2.7vw,12px);line-height:1.05;max-width:100%;overflow-wrap:anywhere;text-align:center}#gp-polybox .pb-slot small{font-size:9px;white-space:nowrap;color:#c1d1db}#gp-polybox .pb-num{position:absolute;top:3px;left:4px;color:#d4e4ef;font-size:10px;font-weight:700}#gp-polybox .pb-sent{position:absolute;top:3px;right:4px;color:#88eda8;font-size:10px;font-weight:700}'+
      '#gp-polybox .pb-model,.pb-flight .pb-model{position:relative;width:min(100%,76px);height:53px;isolation:isolate;filter:drop-shadow(2px 3px 2px #0007)}#gp-polybox .pb-source .pb-model{width:96px;height:76px}'+
      '.pb-model .pb-back{position:absolute;inset:2% 5% 29% 5%;background:#69777e;clip-path:polygon(0 19%,66% 0,100% 20%,100% 100%,0 100%);border-top:1px solid #b4c3c6}'+
      '.pb-model .pb-hole{position:absolute;inset:8% 8% 45% 8%;background:linear-gradient(#26323a,#536168);clip-path:polygon(0 28%,67% 0,100% 27%,35% 100%)}'+
      '.pb-model .pb-goods{position:absolute;z-index:2;bottom:40%;left:10%;width:78%;height:44%;display:grid;grid-template-columns:repeat(4,1fr);gap:1px;align-content:end;overflow:hidden;transform:skewY(-7deg);pointer-events:none}'+
      '.pb-model .pb-goods i{display:block;height:12px;background:linear-gradient(130deg,#d9bc86 0%,#a47c42 65%,#684b2d 66%);border:1px solid #73532d;border-radius:1px;box-shadow:inset 0 1px #fff3}.pb-model .pb-goods i:nth-child(3n){background:linear-gradient(135deg,#83a6bf,#415b74)}'+
      '.pb-model .pb-front{position:absolute;z-index:3;inset:19% 34% 10% 5%;background:linear-gradient(145deg,#b9c3c9,#7a8992);clip-path:polygon(0 0,100% 22%,100% 100%,0 77%)}'+
      '.pb-model .pb-side{position:absolute;z-index:3;inset:19% 5% 10% 65%;background:linear-gradient(110deg,#8b9da7,#4d606c);clip-path:polygon(0 22%,100% 0,100% 77%,0 100%)}'+
      '.pb-model .pb-pallet{position:absolute;z-index:4;inset:78% 2% 0 2%;background:repeating-linear-gradient(90deg,#2c3c46 0 18%,#050e14 18% 29%,#667681 29% 35%);clip-path:polygon(0 0,66% 24%,100% 0,100% 68%,66% 100%,0 68%)}'+
      '#gp-polybox .pb-meter{height:4px;background:#06151e;width:90%;overflow:hidden;border-radius:3px;margin:1px 0}#gp-polybox .pb-meter i{display:block;height:100%;background:#ffc54b}'+
      '#gp-polybox .pb-empty-cell{display:grid;place-items:center;min-height:98px;border:1px solid #d5b95c70;border-radius:8px;text-align:center;color:#e3c66e;font-size:10px;background:repeating-linear-gradient(135deg,#d7b64312 0 6px,transparent 6px 12px)}'+
      '#gp-polybox .pb-lanes{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin:8px 0}#gp-polybox .pb-lane{border:1px solid #465d70;border-radius:8px;background:#11263b;text-align:center;padding:7px 2px;color:#c1d9e8;font-size:10px}#gp-polybox .pb-lane b{display:block;color:#ffce55;font-size:16px}'+
      '#gp-polybox .pb-feedback{padding:7px 9px;font-size:12px;border-radius:9px;background:#102534;min-height:30px;margin:6px 0}#gp-polybox .pb-feedback.good{color:#9ff0ae}#gp-polybox .pb-feedback.bad{color:#ffaaaa}#gp-polybox .pb-bottom{font-size:11px;padding:9px;background:#142b40;border-radius:10px;margin-top:8px}#gp-polybox .pb-bottom p{margin:4px 0}#gp-polybox .pb-bottom button{margin-top:5px}'+
      '.pb-flight{position:fixed;z-index:10000;pointer-events:none;display:grid;place-items:center;background:transparent;filter:drop-shadow(0 6px 8px #0009)}'+
      '</style><div class="pb-body" id="gp-poly-body"><section class="info-card" style="padding:14px">Подключение к Telegram…</section></div></main>';
    const root=app.querySelector('#gp-polybox'),body=root.querySelector('#gp-poly-body');
    const esc=x=>stockEscape(String(x??''));
    const product=id=>PRODUCTS.find(p=>p.id===id);
    const art=id=>product(id)?storageImage({...product(id),qty:1}):'📦';
    const model=(n=0)=>'<div class="pb-model" aria-hidden="true"><div class="pb-back"></div><div class="pb-hole"></div><div class="pb-goods">'+Array.from({length:Math.min(12,n)},()=>'<i></i>').join('')+'</div><div class="pb-front"></div><div class="pb-side"></div><div class="pb-pallet"></div></div>';
    let current=null,busy=false,needsSync=false,receivedAt=0,clockBase=0;
    const secs=()=>Math.max(0,Math.ceil(((current?.deadline||0)-clockBase-Math.max(0,performance.now()-receivedAt))/1000));
    const lanes=[['internal','↙','Блок 1 · предсорт'],['square','↑','Квадраты склада'],['city','↗','Городские рейсы']];
    function lock(){
      const active=!!current?.task&&!busy&&!needsSync&&secs()>0;
      root.querySelectorAll('[data-pb-choice]').forEach(b=>b.disabled=!active);
      root.querySelectorAll('[data-pb-start]').forEach(b=>b.disabled=busy||needsSync||!current||!!current.task);
      root.querySelectorAll('[data-pb-sync]').forEach(b=>b.disabled=busy);
      const time=root.querySelector('#pb-time');if(time)time.textContent=current?.task?secs()+' с':'—';
    }
    function render(v){
      current=v;clockBase=v.serverTime;receivedAt=performance.now();
      const f=v.feedback,r=v.result;
      const msg=v.code==='CONFLICT'?'Состояние изменилось: повтор не засчитан.':v.code==='ACTIVE'?'Смена уже идёт.':v.code==='TIMEOUT'?'Время истекло.':'Состояние получено из Telegram';
      let html='<div class="pb-hud"><div><b id="pb-time">—</b><small>Время</small></div><div><b>'+v.correct+'/'+v.totalItems+'</b><small>Товары</small></div><div><b>'+v.dispatches.length+'/11</b><small>Отправлено</small></div><div><b>'+v.score+'</b><small>Очки · ×'+v.combo+'</small></div></div>';
      if(v.task){
        const t=v.task;
        html+='<section class="pb-source"><div style="text-align:center">'+model(v.sourceVolume)+'<small>Входящий '+(v.sourceIndex+1)+'/'+v.sourceCount+' · '+v.sourceRemaining+' шт.</small></div><div><h3>Товар из входящего полибокса</h3><div class="pb-item">'+art(t.productId)+'<div><b>'+esc(product(t.productId)?.name||t.productId)+'</b><div class="pb-label">'+esc(product(t.productId)?skuFor(product(t.productId)):t.productId)+' · объём '+t.volume+'/'+v.capacity+'</div></div></div><div class="pb-label">МАРКИРОВКА</div><strong class="pb-route">'+esc(t.routeLabel)+'</strong><small>'+esc(t.destination)+'</small></div></section>';
      }else{
        html+='<section class="info-card" style="padding:14px;text-align:center"><h2>'+(r?(r.win?'Квадрат закрыт':'Смена не завершена'):'Готов к сортировке')+'</h2><p>'+(r?'Отправлено '+r.dispatched+' из 11 · ошибок '+r.wrong:'11 направлений · входящие полибоксы с товарами разного объёма')+'</p><button class="cta" data-pb-start>'+(r?'Следующая смена':'Начать смену')+'</button></section>';
      }
      html+='<section class="pb-yard"><div class="pb-yard-head"><b>КВАДРАТ СОРТИРОВКИ</b><span>11 мест · '+v.wrong+' ошибок</span></div><div class="pb-grid">'+v.routes.map((route,i)=>{
        const b=v.bins[i];return '<button class="pb-slot '+(f?.type==='correct'&&f.route===i?'pb-good':f?.type==='wrong'&&f.choice===i?'pb-bad':'')+'" data-pb-choice="'+i+'" aria-label="Полибокс '+(i+1)+' '+esc(route.destination)+'" disabled><span class="pb-num">'+(i+1)+'</span>'+(b.sent?'<span class="pb-sent">✓'+b.sent+'</span>':'')+model(b.volume)+'<strong>'+esc(route.label)+'</strong><div class="pb-meter"><i style="width:'+(b.volume/v.capacity*100)+'%"></i></div><small>'+b.items+' шт. · '+Math.round(b.volume/v.capacity*100)+'%</small></button>';
      }).join('')+'<div class="pb-empty-cell">ЗОНА<br>ВЫЕЗДА<br>↗</div></div><div class="pb-lanes">'+lanes.map(l=>'<div class="pb-lane" data-pb-lane="'+l[0]+'"><b>'+l[1]+'</b>'+l[2]+'</div>').join('')+'</div></section>';
      let feedback='Сверь маркировку товара и нажми нужный полибокс.';
      if(f?.type==='wrong')feedback='✕ Пересорт · товар остался во входящем боксе · −3 с';
      if(f?.type==='correct')feedback=f.dispatched?'✓ Полибокс '+v.routes[f.route].label+' отвязан → '+v.routes[f.route].destination+'; поставлен пустой.':'✓ Товар переложен · +'+f.points+' очков';
      if(f?.replaced)feedback+=' · Новый входящий полибокс';
      html+='<div class="pb-feedback '+(f?.type==='wrong'?'bad':f?.type==='correct'?'good':'')+'">'+esc(feedback)+'</div><div class="pb-bottom"><p><b>Отправлено полибоксов: '+v.dispatches.length+'</b> · объём '+v.sortedVolume+'/'+v.totalVolume+'</p><p id="pb-msg" role="status">'+esc(msg)+'</p><button class="steel" data-pb-sync>Синхронизировать</button><small style="display:block;margin-top:5px">Объём условный. Очки серверной сортировки отдельно от локальной экономики.</small></div>';
      body.innerHTML=html;lock();
    }
    async function animateDispatch(d,route){
      const from=root.querySelector('[data-pb-choice="'+d.route+'"] .pb-model'),to=root.querySelector('[data-pb-lane="'+route.lane+'"]');
      if(!from||!to||motionOff()||!Element.prototype.animate)return;
      const a=from.getBoundingClientRect(),b=to.getBoundingClientRect(),ghost=document.createElement('div');
      ghost.className='pb-flight';ghost.style.cssText='left:'+a.left+'px;top:'+a.top+'px;width:'+a.width+'px;height:'+a.height+'px';ghost.innerHTML=model(d.volume);document.body.appendChild(ghost);
      from.style.opacity='0';const dx=b.left+b.width/2-a.left-a.width/2,dy=b.top+b.height/2-a.top-a.height/2;
      try{await Promise.race([ghost.animate([{transform:'translate(0,0)',opacity:1},{transform:'translate(0,12px)',opacity:1,offset:.24},{transform:'translate('+dx+'px,'+dy+'px) scale(.5)',opacity:1,offset:.86},{transform:'translate('+dx+'px,'+dy+'px) scale(.25)',opacity:0}],{duration:680,easing:'ease-in-out',fill:'forwards'}).finished,new Promise(resolve=>setTimeout(resolve,760))]);}catch{}finally{ghost.remove();from.style.opacity='';}
    }
    async function run(input){
      if(busy||!root.isConnected)return;busy=true;lock();
      const msg=root.querySelector('#pb-msg');if(msg)msg.textContent='Запрос к серверу…';
      try{
        const v=await gpPolyboxCall(input);if(!root.isConnected)return;
        if(!v?.ok||v.version!=='0.50.4'||v.mode!=='server'||v.routes?.length!==11||!Number.isSafeInteger(v.revision))throw new Error('Включите актуальную версию сервера');
        needsSync=false;
        if(input.op==='move'&&v.code==='OK'){const f=v.feedback;beep(f?.type==='wrong'?'wrong':'correct');haptic(f?.type==='wrong'?'error':'success');if(f?.dispatched){await animateDispatch(f.dispatched,v.routes[f.route]);if(!root.isConnected)return;}}
        render(v);
      }catch(e){if(root.isConnected){needsSync=true;let el=root.querySelector('#pb-msg');if(!el){body.innerHTML='<section class="info-card" style="padding:14px"><p id="pb-msg"></p><button class="steel" data-pb-sync>Повторить подключение</button></section>';el=root.querySelector('#pb-msg');}el.textContent=e.message||'Ошибка подключения';}}
      finally{busy=false;if(root.isConnected)lock();}
    }
    const move=i=>{if(!busy&&!needsSync&&current?.task&&secs()>0)run({op:'move',revision:current.revision,session:current.session,step:current.step,itemId:current.task.id,choice:i})};
    root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;if(b.hasAttribute('data-pb-choice'))move(Number(b.dataset.pbChoice));else if(b.hasAttribute('data-pb-start'))run({op:'start',revision:current.revision});else if(b.hasAttribute('data-pb-sync'))run({op:'state'});});
    const tick=setInterval(()=>{if(!root.isConnected){clearInterval(tick);return}lock();if(!busy&&!needsSync&&current?.task&&secs()===0)run({op:'state'})},200);
    run({op:'state'});
  }
