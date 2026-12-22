  // Telegram Cloud authoritative quick sorting. No local economy mutations.
  function gpServerShouldUse(){
    return location.origin==='https://app9141922823.tgcloud.ai';
  }
  function gpEngineCall(input){
    return new Promise((resolve,reject)=>{
      const web=window.Telegram?.WebApp;
      if(!web?.initData||!web.Serverless?.call)return reject(new Error('Откройте игру внутри Telegram'));
      let done=false;
      const timer=setTimeout(()=>{done=true;reject(new Error('Нет ответа. Синхронизируйте смену.'));},12000);
      try{web.Serverless.call('sortingEngine',input,(err,data)=>{
        if(done)return;done=true;clearTimeout(timer);
        if(err)reject(new Error(err.message||err.type||'Ошибка сервера'));else resolve(data);
      });}catch(e){if(!done){done=true;clearTimeout(timer);reject(e);}}
    });
  }
  function gpServerSorting(){
    if(game&&game.status!=='done')persistGame();
    clearTimers();game=null;
    app.innerHTML='<main class="screen game-screen sorting-v2 sorting-v3" id="gp-server-sort">'+pageHeader('Сортировка · сервер')+
      '<div id="gp-engine-body" class="info-card" style="padding:12px"><p>Подключение к Telegram…</p></div></main>';
    const root=app.querySelector('#gp-server-sort'),body=root.querySelector('#gp-engine-body');
    let current=null,busy=false,needsSync=false,receivedAt=0,clockBase=0;
    const dirs=['left','center','right'],arrows=['←','↑','→'];
    const safeText=v=>stockEscape(String(v??''));
    const now=()=>clockBase+Math.max(0,performance.now()-receivedAt);
    const secs=t=>Math.max(0,Math.ceil((t-now())/1000));
    const practice=()=>startSorting(false,null);
    function escapeError(msg){
      const el=root.querySelector('#gp-engine-msg');
      if(el)el.textContent=msg;
      else {body.innerHTML='<p id="gp-engine-msg"></p><button class="primary" data-gp-sync>Повторить подключение</button>'+
        '<p><button class="steel" data-gp-practice>Локальная тренировка</button></p><small>Без серверного результата.</small>';
        body.querySelector('#gp-engine-msg').textContent=msg;}
    }
    function lock(){
      const task=current?.task,active=!!task&&!busy&&!needsSync&&now()>=task.readyAt&&now()<Math.min(task.expiresAt,current.deadline);
      root.querySelectorAll('[data-gp-sort]').forEach(b=>b.disabled=!active);
      root.querySelectorAll('[data-gp-start]').forEach(b=>b.disabled=busy||needsSync||!current||!!task);
      root.querySelectorAll('[data-gp-sync]').forEach(b=>b.disabled=busy);
      const time=root.querySelector('#gp-engine-time');
      if(time)time.textContent=task?secs(current.deadline)+' с · груз '+secs(task.expiresAt)+' с':'—';
    }
    function render(v){
      current=v;clockBase=v.serverTime;receivedAt=performance.now();
      const f=v.feedback,r=v.result;
      const feedback=f?.type==='correct'?'✓ ВЕРНО +'+f.points:f?.type==='wrong'?'✕ НЕВЕРНО · −3 с':f?.type==='timeout'?'⌛ НЕ УСПЕЛ · −2 с':'Лента готова';
      const msg=v.code==='CONFLICT'?'Смена обновлена: повтор не засчитан.':v.code==='EARLY'?'Подождите появления груза.':v.code==='ACTIVE'?'Смена уже идёт.':v.code==='TIMEOUT'?'Время истекло.':'Состояние получено из Telegram';
      let html='<div class="sorting-scorebar"><span>☁️ Сервер</span><span>Ур. '+v.level+'</span><span id="gp-engine-time">—</span></div>'+
        '<div class="sorting-scorebar"><span>📦 '+v.step+'/'+v.target+'</span><span>🎯 '+v.score+'</span><span>✅ '+v.correct+'</span><span>❌ '+v.wrong+'</span></div>';
      if(v.task){
        const t=v.task;
        const controls=t.cities.map((c,i)=>'<button class="direction-btn dir-'+dirs[i]+'" data-gp-sort="'+i+'" disabled><strong>'+arrows[i]+'</strong><small>'+safeText(c.name)+'</small></button>').join('');
        const signs=t.cities.map((c,i)=>'<button class="route-sign route-'+dirs[i]+'" data-gp-sort="'+i+'" disabled><span>'+arrows[i]+'</span><b>'+safeText(c.name)+'</b></button>').join('');
        html+='<div class="direction-controls">'+controls+'</div><section class="sort-junction"><div class="warehouse-depth"></div><div class="route-signs">'+signs+'</div>'+
          '<div class="sort-box city-box" style="--travel:'+(t.expiresAt-t.readyAt)+'ms;--elapsed:'+Math.max(0,now()-t.readyAt)+'ms"><small>ГРУЗ · #'+t.number+'</small>'+
          storageImage(PRODUCTS[v.step%PRODUCTS.length])+'<strong>'+safeText(t.city.name)+'</strong><span>'+safeText(t.city.code)+'</span><i class="barcode mini"></i></div></section>'+
          '<div class="sort-feedback-slot"><div class="sort-feedback '+(f?.type==='correct'?'correct':f?'wrong':'')+'">'+safeText(feedback)+'</div></div>'+
          '<div class="sort-wave-info">Волна '+v.wave+' · до смены направлений: '+v.waveLeft+' · комбо ×'+v.combo+'</div>'+
          '<div class="sorting-instruction">Сверь город и нажми направление. Нужно '+v.required+'/'+v.target+'.</div>';
      }else{
        html+='<section class="info-card" style="padding:18px;text-align:center"><h2>'+(r?(r.win?'Смена пройдена':'Смена не пройдена'):'Готов к смене')+'</h2>'+
          '<p>'+(r?(r.reason==='timeout'?'Время истекло. ':'Результат сохранён. ')+'Верно: '+r.correct+' из '+v.target+'.':'15 грузов · минимум 14 верных.')+'</p>'+
          '<p>Зачётные смены: '+v.totals.completed+' · победы: '+v.totals.wins+' · очки: '+v.totals.score+'</p><button class="primary" data-gp-start disabled style="width:100%;padding:14px;background:#ffc94f;color:#142030;border-radius:12px;font-weight:700">'+(r?'Следующая смена':'Начать смену')+'</button></section>';
      }
      html+='<div class="info-card" style="padding:12px"><p id="gp-engine-msg" role="status">'+safeText(msg)+'</p><button class="steel" data-gp-sync>Синхронизировать</button><small style="display:block;margin-top:8px">Таймер идёт на сервере. Очки отдельно от монет, XP и кошелька.</small></div>';
      body.innerHTML=html;lock();
    }
    async function run(input){
      if(busy||!root.isConnected)return;
      busy=true;lock();
      const m=root.querySelector('#gp-engine-msg');if(m)m.textContent='Запрос к серверу…';
      try{
        const v=await gpEngineCall(input);
        if(!root.isConnected)return;
        if(!v?.ok||v.version!=='0.50.2'||v.mode!=='server'||!Number.isSafeInteger(v.revision))throw new Error('Включите актуальную версию сервера');
        needsSync=false;render(v);
        if(input.op==='move'&&v.code==='OK'){beep(v.feedback?.type==='correct'?'correct':'wrong');haptic(v.feedback?.type==='correct'?'success':'error');}
      }catch(e){if(root.isConnected){needsSync=true;escapeError(e.message||'Ошибка подключения');}}
      finally{busy=false;if(root.isConnected)lock();}
    }
    function move(i){
      if(!busy&&!needsSync&&current?.task&&now()>=current.task.readyAt&&now()<Math.min(current.task.expiresAt,current.deadline))
        run({op:'move',revision:current.revision,session:current.session,step:current.step,choice:i});
    }
    root.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b||b.disabled)return;
      if(b.hasAttribute('data-gp-sort'))move(Number(b.dataset.gpSort));
      else if(b.hasAttribute('data-gp-start'))run({op:'start',revision:current.revision});
      else if(b.hasAttribute('data-gp-sync'))run({op:'state'});
      else if(b.hasAttribute('data-gp-practice'))practice();
    });
    function key(e){
      if(!root.isConnected||e.repeat||e.ctrlKey||e.altKey||e.metaKey||/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName))return;
      let i=({ArrowLeft:0,ArrowUp:1,ArrowRight:2,'1':0,'2':1,'3':2})[e.key];
      if(i===undefined&&current?.task&&/^[а-яё]$/i.test(e.key)){
        const matches=current.task.cities.map((c,n)=>c.name[0].toLowerCase()===e.key.toLowerCase()?n:-1).filter(n=>n>=0);if(matches.length===1)i=matches[0];
      }
      if(Number.isInteger(i)){e.preventDefault();move(i);}
    }
    document.addEventListener('keydown',key);
    const tick=setInterval(()=>{
      if(!root.isConnected){clearInterval(tick);document.removeEventListener('keydown',key);return;}
      lock();
      if(!busy&&!needsSync&&current?.task&&now()>=Math.min(current.task.expiresAt,current.deadline))run({op:'state'});
    },200);
    run({op:'state'});
  }
