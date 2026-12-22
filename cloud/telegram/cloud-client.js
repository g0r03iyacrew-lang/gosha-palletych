// Cloud Save 0.50.1: allowlisted backup, never an authoritative wallet or gameplay restore.
  var gpCloudRuntime;
  function gpCloudSession(){
    return gpCloudRuntime || (gpCloudRuntime={revision:null,backup:null,updatedAt:null,busy:false,auto:false,timer:null,dirty:false,last:null,message:'Подключение…'});
  }
  function gpCloudPayload(){
    const n=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000000?v:0;
    const ints=(obj,keys)=>Object.fromEntries(keys.map(k=>[k,n(obj?.[k])]));
    return {
      settings:Object.fromEntries(['sound','music','vibration','goshaVoice'].map(k=>[k,!!state.settings?.[k]])),
      progress:{...ints(state.progress,['arrangementLevel','sortingLevel','pickingLevel']),tutorialDone:!!state.progress?.tutorialDone},
      stats:ints(state.stats,['shifts','score','arrangementWins','sortingWins','pickingWins','bestArrangement','bestSorting','bestPicking']),
      warehouse:ints(state.warehouse,['inbound','buffer','stock','ordersReady','shipped'])
    };
  }
  function gpCloudCall(input){
    return new Promise((resolve,reject)=>{
      const web=window.Telegram?.WebApp;
      if(!web?.initData||typeof web.Serverless?.call!=='function')return reject(new Error('Откройте игру через Gosha Cloud QA в Telegram'));
      const timer=setTimeout(()=>reject(new Error('Нет ответа сервера. Обновите статус.')),15000);
      try{web.Serverless.call('cloudProgress',input,(err,data)=>{
        clearTimeout(timer);
        if(err)reject(new Error(err.message||err.type||'Ошибка сервера'));
        else resolve(data);
      });}catch(e){clearTimeout(timer);reject(e);}
    });
  }
  function gpCloudPaint(){
    const c=gpCloudSession(), p=document.getElementById('gpCloudPanel');
    if(!p)return;
    const el=k=>p.querySelector('[data-gp-cloud="'+k+'"]');
    el('status').textContent=c.message;
    el('details').textContent=c.backup?
      'Копия №'+c.revision+' · '+new Date(c.updatedAt*1000).toLocaleString('ru-RU')+' · Смен: '+c.backup.stats.shifts+' · Очки: '+c.backup.stats.score :
      c.revision===0?'Облачной копии пока нет.':'';
    el('save').disabled=c.busy||c.revision===null;
    el('save').textContent=c.revision>0?'Перезаписать копию текущими данными':'Создать облачную копию';
    el('read').disabled=c.busy;
    el('restore').disabled=c.busy||!c.backup||c.revision===null;
    el('auto').disabled=c.busy||c.revision===null||!c.backup;
    el('auto').checked=c.auto;
  }
  function gpCloudPause(){const c=gpCloudSession();c.auto=false;c.dirty=false;clearTimeout(c.timer);c.timer=null;}
  function gpCloudAccept(v){
    if(!v||v.ok!==true||v.version!=='0.50.1'||!Number.isSafeInteger(v.revision)||v.revision<0||
       (v.revision>0&&(!v.backup?.settings||!v.backup?.stats||!Number.isFinite(v.updatedAt))))throw new Error('Неожиданный ответ сервера');
    const c=gpCloudSession();c.revision=v.revision;c.backup=v.backup;c.updatedAt=v.updatedAt;c.last=v.backup?JSON.stringify(v.backup):null;
  }
  async function gpCloudRead(){
    const c=gpCloudSession();if(c.busy)return;
    gpCloudPause();c.busy=true;c.message='Читаем базу Telegram…';gpCloudPaint();
    try{gpCloudAccept(await gpCloudCall({op:'read'}));c.message='База Telegram доступна';}
    catch(e){c.revision=null;c.message=e.message||'Ошибка сервера';}
    finally{c.busy=false;gpCloudPaint();}
  }
  async function gpCloudWrite(manual){
    const c=gpCloudSession();if(c.busy||c.revision===null||(!manual&&!c.auto))return;
    if(qaSandbox||staleTab||liveQATesting){gpCloudPause();c.message='Копия остановлена: тестовый режим или конфликт вкладки';gpCloudPaint();return;}
    const b=gpCloudPayload(), key=JSON.stringify(b);
    if(!manual&&c.last===key){c.dirty=false;return;}
    c.busy=true;c.dirty=false;c.message='Сохраняем в Telegram…';gpCloudPaint();
    try{
      const v=await gpCloudCall({op:'save',expectedRevision:c.revision,backup:b});
      if(v?.code==='CONFLICT')throw new Error('Копия изменена на другом устройстве. Обновите статус; автокопия остановлена.');
      gpCloudAccept(v);
      c.message='Копия сохранена в базе Telegram';
    }catch(e){gpCloudPause();c.revision=null;c.message=e.message||'Запись не подтверждена';}
    finally{c.busy=false;gpCloudPaint();if(c.auto&&c.dirty)gpCloudSchedule();}
  }
  function gpCloudSchedule(){
    // Ordinary local saves only; never invoke network from QA or a stale tab.
    const c=gpCloudRuntime;if(!c?.auto)return;
    c.dirty=true;if(c.busy)return;
    clearTimeout(c.timer);c.timer=setTimeout(()=>gpCloudWrite(false),4000);
  }
  function gpCloudMount(){
    const modal=document.querySelector('#settingsModal .modal');if(!modal||document.getElementById('gpCloudPanel'))return;
    const c=gpCloudSession(), p=document.createElement('section');
    p.id='gpCloudPanel';p.style.cssText='padding:12px;border:1px solid #53677d;border-radius:12px;margin:12px 0;display:grid;gap:8px;overflow-wrap:anywhere';
    p.innerHTML='<b>☁ Облачное сохранение · v0.50.1</b><small>Копия уровней, статистики и счётчиков склада. Не содержит баланс, кристаллы, платежи или полную историю. Восстанавливаются только настройки.</small><div data-gp-cloud="status" role="status"></div><small data-gp-cloud="details"></small><button class="cta secondary" data-gp-cloud="read" type="button">Обновить статус</button><button class="cta" data-gp-cloud="save" type="button">Создать облачную копию</button><label><input type="checkbox" data-gp-cloud="auto"> Автокопия в этой сессии</label><button class="cta secondary" data-gp-cloud="restore" type="button">Восстановить настройки</button>';
    modal.insertBefore(p,modal.querySelector('.btn-row')||null);
    const el=k=>p.querySelector('[data-gp-cloud="'+k+'"]');
    el('read').onclick=()=>gpCloudRead();
    el('save').onclick=()=>gpCloudWrite(true);
    el('auto').onchange=()=>{c.auto=el('auto').checked;if(c.auto){c.message='Автокопия включена для этой сессии';gpCloudSchedule();}else{gpCloudPause();c.message='Автокопия выключена';}gpCloudPaint();};
    el('restore').onclick=()=>{
      if(!c.backup?.settings||c.busy)return;
      gpCloudPause();
      const old={...state.settings};
      for(const k of ['sound','music','vibration','goshaVoice'])state.settings[k]=c.backup.settings[k]===true;
      if(!save()){state.settings=old;c.message='Локальное сохранение не удалось';gpCloudPaint();return;}
      c.message='Настройки восстановлены. Перезапуск…';gpCloudPaint();location.reload();
    };
    gpCloudPaint();
    if(c.revision===null)gpCloudRead();
  }
