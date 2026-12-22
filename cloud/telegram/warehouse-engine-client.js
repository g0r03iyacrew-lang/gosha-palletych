  // Authoritative solo arrangement; inventory and points belong to Telegram, not local economy.
  function gpWarehouseCall(input){
    return new Promise((resolve,reject)=>{
      const web=window.Telegram?.WebApp;
      if(!web?.initData||!web.Serverless?.call)return reject(new Error('Откройте игру внутри Telegram'));
      let done=false;
      const timer=setTimeout(()=>{done=true;reject(new Error('Нет ответа. Синхронизируйте склад.'));},12000);
      try{web.Serverless.call('warehouseEngine',input,(err,data)=>{
        if(done)return;done=true;clearTimeout(timer);
        if(err)reject(new Error(err.message||err.type||'Ошибка сервера'));else resolve(data);
      });}catch(e){if(!done){done=true;clearTimeout(timer);reject(e);}}
    });
  }
  function gpServerWarehouse(){
    if(game&&game.status!=='done')persistGame();
    clearTimers();game=null;
    app.innerHTML='<main class="screen game-screen arrangement-v07 placement-v2" id="gp-warehouse">'+pageHeader('Раскладка · сервер')+
      '<div id="gp-wh-body"><div class="info-card" style="padding:14px">Подключение к Telegram…</div></div></main>';
    const root=app.querySelector('#gp-warehouse'),body=root.querySelector('#gp-wh-body');
    const stages=['mez','rack','shelf','bin'],prefix=['М','Р','П','Я'];
    const safeText=v=>stockEscape(String(v??''));
    const label=(i,n)=>prefix[i]+(i===0?n:pad2(n));
    const addr=a=>a.map((n,i)=>label(i,n)).join(' · ');
    const formatKey=a=>a.split('-').map((x,i)=>label(i,Number(x.slice(1)))).join(' · ');
    const getProduct=id=>PRODUCTS.find(p=>p.id===id);
    let current=null,busy=false,needsSync=false,receivedAt=0,clockBase=0;
    const now=()=>clockBase+Math.max(0,performance.now()-receivedAt);
    const secs=()=>Math.max(0,Math.ceil(((current?.deadline||0)-now())/1000));
    function lock(){
      const active=!!current?.task&&!busy&&!needsSync&&secs()>0;
      root.querySelectorAll('[data-gp-wh-choice]').forEach(b=>b.disabled=!active);
      root.querySelectorAll('[data-gp-wh-start]').forEach(b=>b.disabled=busy||needsSync||!current||!!current.task);
      root.querySelectorAll('[data-gp-wh-stock]').forEach(b=>b.disabled=busy||needsSync||!!current?.task);
      root.querySelectorAll('[data-gp-wh-sync]').forEach(b=>b.disabled=busy);
      const time=root.querySelector('#gp-wh-time');
      if(time)time.textContent=current?.task?secs()+' с':'—';
    }
    function render(v){
      current=v;clockBase=v.serverTime;receivedAt=performance.now();
      const f=v.feedback,r=v.result;
      let html='<div class="sorting-scorebar"><span>☁️ Сервер</span><span>Ур. '+v.level+'</span><span id="gp-wh-time">—</span></div>'+
        '<div class="sorting-scorebar"><span>📦 '+v.step+'/'+v.target+'</span><span>🎯 '+v.score+'</span><span>❌ '+v.wrong+'</span><span>×'+v.combo+'</span></div>';
      if(f?.type==='wrong')html+='<section class="address-feedback wrong"><span>!</span><div><b>'+stageErrorName(stages[f.stage])+'</b><small>Нужно: '+label(f.stage,f.need)+' · выбрано: '+label(f.stage,f.got)+'</small><strong>−3 сек · комбо сброшено</strong></div></section>';
      if(f?.type==='placed')html+='<section class="address-feedback correct"><span>✓</span><div><b>РАЗМЕЩЕНО ПО АДРЕСУ</b><small>'+addr(f.addr)+'</small><strong>+'+f.points+' очков</strong></div></section>';
      if(v.task){
        const t=v.task,k=stages[v.stage],p=getProduct(t.productId);
        const progress=t.addr.map((n,i)=>'<span class="address-step '+(i<v.stage?'done':i===v.stage?'active':'')+'">'+label(i,n)+(i<v.stage?' ✓':'')+'</span>').join('<i>›</i>');
        const values=Array.from({length:v.counts[v.stage]},(_,i)=>i+1);if(k==='shelf')values.reverse();
        html+='<section class="arr-product-card info-card"><div class="product-visual moving-product" data-gp-wh-source>'+(p?storageImage({...p,qty:1}):'📦')+'</div><div class="arr-product-copy"><b>'+safeText(p?.name||t.productId)+'</b><small>SKU '+safeText(p?skuFor(p):t.productId)+'</small><div class="arr-full-address">'+addr(t.addr)+'</div><div class="address-progress">'+progress+'</div></div></section>'+
          '<section class="arr-warehouse"><div class="arr-bg"></div><div class="arr-scene-head"><div><small>ТЕКУЩИЙ ЭТАП</small><b>'+arrangementStageLabel(k)+'</b></div><span>М-волна '+v.wave+' · осталось '+v.waveLeft+'</span></div>'+
          '<div class="arr-stage-caption">'+['Выбери нужный ряд на мезонине','Найди нужный стеллаж','Выбери полку','Выбери нужный короб'][v.stage]+'</div>'+
          '<div class="placement-grid placement-'+k+'">'+values.map(n=>'<button type="button" class="placement-choice '+(f?.type==='wrong'&&f.got===n?'wrong':'')+'" data-gp-wh-choice="'+n+'" disabled aria-label="'+arrangementStageLabel(k)+' '+label(v.stage,n)+'">'+placementArt(k,v.counts[3])+'<b>'+label(v.stage,n)+'</b></button>').join('')+'</div></section>';
      }else{
        html+='<section class="info-card" style="padding:18px;text-align:center"><h2>'+(r?(r.win?'Смена пройдена':'Время истекло'):'Готов к раскладке')+'</h2><p>'+(r?'Разложено '+r.placed+'/'+v.target+' · ошибки '+r.wrong:'15 товаров · М → Р → П → Я')+'</p>'+
          '<p>Зачётные смены: '+v.totals.completed+' · победы: '+v.totals.wins+' · очки: '+v.totals.score+'</p><button class="primary" data-gp-wh-start disabled style="width:100%;padding:14px;background:#ffc94f;color:#142030;border-radius:12px;font-weight:700">'+(r?'Следующая смена':'Начать смену')+'</button></section>';
      }
      html+='<section class="info-card" style="padding:12px"><b>Облачный склад</b><p>Товаров: '+v.stockCount+' · занято адресов: '+v.stockCells+'</p>';
      if(!v.task){
        html+='<button class="steel" data-gp-wh-stock="0">Посмотреть остатки</button>';
        if(v.inventory){
          const q=v.inventory;
          html+='<div style="margin-top:8px">'+(q.rows.length?q.rows.map(x=>'<div style="padding:8px 0;border-bottom:1px solid #53677d"><b>'+safeText(getProduct(x.productId)?.name||x.productId)+'</b><div>'+safeText(formatKey(x.address))+' · '+x.qty+' шт.</div></div>').join(''):'Склад пока пуст')+'</div>';
          if(q.offset>0)html+='<button class="steel" data-gp-wh-stock="'+Math.max(0,q.offset-24)+'">Назад</button>';
          if(q.offset+q.rows.length<q.total)html+='<button class="steel" data-gp-wh-stock="'+(q.offset+24)+'">Далее</button>';
        }
      }
      const msg=({CONFLICT:'Смена обновлена: повтор не засчитан.',ACTIVE:'Смена уже идёт.',TIMEOUT:'Время истекло.',INVALID_CHOICE:'Такого адреса нет.'})[v.code]||'Состояние получено из Telegram';
      html+='</section><div class="info-card" style="padding:12px"><p id="gp-wh-msg" role="status">'+safeText(msg)+'</p><button class="steel" data-gp-wh-sync>Синхронизировать</button><small style="display:block;margin-top:8px">Серверные остатки и очки отдельно от локального склада, монет и XP.</small></div>';
      body.innerHTML=html;lock();
    }
    function showError(msg){
      const el=root.querySelector('#gp-wh-msg');
      if(el){el.textContent=msg;return;}
      body.innerHTML='<div class="info-card" style="padding:14px"><p id="gp-wh-msg"></p><button class="primary" data-gp-wh-sync>Повторить подключение</button><p><button class="steel" data-gp-wh-practice>Локальная тренировка</button></p><small>Без серверного зачёта.</small></div>';
      root.querySelector('#gp-wh-msg').textContent=msg;
    }
    async function run(input){
      if(busy||!root.isConnected)return;
      busy=true;lock();
      const m=root.querySelector('#gp-wh-msg');if(m)m.textContent='Запрос к серверу…';
      try{
        const v=await gpWarehouseCall(input);
        if(!root.isConnected)return;
        if(!v?.ok||v.version!=='0.50.3'||v.mode!=='server'||!Number.isSafeInteger(v.revision))throw new Error('Включите актуальную версию сервера');
        needsSync=false;
        if(input.op==='choose'&&v.code==='OK'){
          const f=v.feedback;
          beep(f?.type==='wrong'?'wrong':f?.type==='placed'?'correct':'tap');
          haptic(f?.type==='wrong'?'error':'success');
          if(f?.type==='placed'&&input.stage===3){
            await flyElement(root.querySelector('[data-gp-wh-source]'),root.querySelector('[data-gp-wh-choice="'+input.choice+'"]'),'product');
            if(!root.isConnected)return;
          }
        }
        render(v);
      }catch(e){if(root.isConnected){needsSync=true;showError(e.message||'Ошибка подключения');}}
      finally{busy=false;if(root.isConnected)lock();}
    }
    function choose(n){
      if(!busy&&!needsSync&&current?.task&&secs()>0&&n>=1&&n<=current.counts[current.stage])run({op:'choose',revision:current.revision,session:current.session,step:current.step,stage:current.stage,choice:n});
    }
    root.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b||b.disabled)return;
      if(b.hasAttribute('data-gp-wh-choice'))choose(Number(b.dataset.gpWhChoice));
      else if(b.hasAttribute('data-gp-wh-start'))run({op:'start',revision:current.revision});
      else if(b.hasAttribute('data-gp-wh-sync'))run({op:'state'});
      else if(b.hasAttribute('data-gp-wh-stock'))run({op:'stock',offset:Number(b.dataset.gpWhStock)});
      else if(b.hasAttribute('data-gp-wh-practice'))startArrangement(false,null,null);
    });
    function key(e){
      if(!root.isConnected||e.repeat||e.ctrlKey||e.altKey||e.metaKey||/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName))return;
      if(/^[1-6]$/.test(e.key)){e.preventDefault();choose(Number(e.key));}
    }
    document.addEventListener('keydown',key);
    const tick=setInterval(()=>{
      if(!root.isConnected){clearInterval(tick);document.removeEventListener('keydown',key);return;}
      lock();
      if(!busy&&!needsSync&&current?.task&&secs()===0)run({op:'state'});
    },200);
    run({op:'state'});
  }
