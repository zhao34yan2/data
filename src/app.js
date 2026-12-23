
'use strict';
const $=id=>document.getElementById(id), pop=$('pop'), main=$('main');
const token=document.querySelector('meta[name=kaji]').content;
const pages={home:'总览',cards:'信用卡',expenses:'消费记录',bills:'账单与还款',perks:'权益管理',backup:'数据备份'};
const labels={cards:'信用卡',expenses:'消费',bills:'账单',payments:'还款',perks:'权益',uses:'使用记录'};
const cycles={once:'有效期内',month:'每月',year:'每年'};
const paths={
 card:'M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM2 10h20M6 15h4',
 gift:'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C2 9 4 1 8 3c2 1 3 3 4 5 1-2 2-4 4-5 4-2 6 6-4 5Z',
 bill:'M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21ZM9 8h6M9 12h6',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
 eye:'M2 12Q12-3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 backup:'M4 11a8 8 0 1 1 2 6M4 5v6h6M12 8v5l3 1',
 close:'M6 6l12 12M6 18 18 6',
 plus:'M12 5v14M5 12h14',
 next:'M9 5l7 7-7 7',menu:'M4 8h16M4 16h16',check:'M5 12l5 5 9-10'
};
const icon=(k,n=21)=>`<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
const esc=v=>String(v??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const btn=(t,act,id='',cls='')=>`<button type="button" class="${cls}" data-do="${act}" data-id="${id}">${t}</button>`;
const add=(type,t='添加'+labels[type],cls='solid compact')=>btn(icon('plus',17)+t,'new',type,cls);
const link=(tab,t='查看全部')=>`<a href="#${tab}">${t}${icon('next',14)}</a>`;
const pad=n=>String(n).padStart(2,'0');
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const today=()=>iso(new Date()), month=()=>today().slice(0,7);
const md=d=>`${+d.slice(5,7)} 月 ${+d.slice(8)} 日`;
const days=d=>Math.round((Date.parse(d)-Date.parse(today()))/86400000);
const when=d=>days(d)<0?`已逾期 ${-days(d)} 天`:days(d)==0?'今天到期':days(d)==1?'明天到期':`${days(d)} 天后到期`;
function at(m,day,offset=0){
 const [y,n]=m.split('-').map(Number);
 return iso(new Date(y,n-1+offset,Math.min(day,new Date(y,n+offset,0).getDate())));
}
const cycleFor=(d,c)=>!d||!c?.statement?'':at(d.slice(0,7),1,+(d>at(d.slice(0,7),c.statement))).slice(0,7);
const dueFor=(m,c)=>!m||!c?.due||!c.statement?'':at(m,c.due,+(c.due<=c.statement));
const sum=(arr,fn=x=>x.amount)=>arr.reduce((s,x)=>s+fn(x),0);
const cents=n=>(n/100).toFixed(2);
const money=n=>masked?'¥ ••••':'¥'+(n/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const by=(field,desc=false)=>(a,b)=>(desc?-1:1)*a[field].localeCompare(b[field]);
let bankNames=new Map(),catalog={}, db, rev, page, masked=localStorage.getItem('mask')==='1',busy=false,timer,flt={},lastDay=today();
const get=(type,id)=>db[type].find(x=>x.id===id);
const card=id=>get('cards',id);
const dayText=n=>n?n+' 日':'待补';
const cardText=c=>`${c.bank} ${c.name} · ${c.tail||'尾号待补'}`;
const who=x=>esc(cardText(card(x.card)));
const paid=b=>sum(db.payments.filter(p=>p.bill===b.id));
const left=b=>b.amount-paid(b);
const pending=p=>p.openingUsed===null;
const cycleKey=(p,d)=>d.slice(0,{once:0,month:7,year:4}[p.cycle]);
const used=p=>(cycleKey(p,p.start)===cycleKey(p,today())?p.openingUsed||0:0)+db.uses.filter(u=>u.perk===p.id&&cycleKey(p,u.day)===cycleKey(p,today())).length;
const remaining=p=>p.total-used(p);
const unavailable=p=>pending(p)?'待核对':p.start>today()?'未生效':p.end&&p.end<today()?'已过期':remaining(p)===0?'已用完':'';
const expiry=p=>p.end?`${p.end} 到期`:'长期有效';
const empty=(i,msg,action='')=>`<div class="empty">${icon(i,32)}<span>${msg}</span>${action}</div>`;
const title=(t,right='',i='')=>`<div class="spread"><h2 class="title">${i?icon(i):''}${t}</h2>${right}</div>`;
function notify(msg){
 clearTimeout(timer);$('toast').textContent=msg;$('toast').hidden=false;
 timer=setTimeout(()=>$('toast').hidden=true,3500);
}
async function api(data,path='/data'){
 const r=await fetch(path,{method:data?'POST':'GET',headers:{'X-Kaji':token,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});
 const j=await r.json();
 if(!r.ok)throw Error(j.error||'请刷新页面后重试');
 return j;
}
function error(e){
 const msg=e instanceof TypeError?'无法连接程序，请重新打开卡记并刷新页面':e.message;
 if(pop.open&&$('err'))$('err').textContent=msg;
 else notify(msg);
}
async function save(edit,msg,restore=false,after=null){
 if(busy)return;
 busy=true;
 try{
   const next=structuredClone(db),previousPerkCount=db.perks.length;
   edit(next);
   const result=await api({rev,data:next,restore});
   db=result.data;rev=result.rev;
   if(!restore&&db.perks.length>previousPerkCount){
     const last=db.perks.at(-1);
     localStorage.setItem('perkCard',last.card);
     if(page==='perks')flt={card:last.card};
   }
   pop.close();render();notify(msg);
   if(after)after();
 }catch(e){error(e)}finally{busy=false}
}
function billRow(b,full=false){
 const rest=left(b);
 return `<div class="row"><div class="grow"><b>${who(b)}</b><small>${b.period} 账单 · ${b.due} 还款</small>${full?`<small>应还 ${money(b.amount)}　已还 ${money(paid(b))}</small>`:''}</div><div class="end"><b>${money(rest)}</b><small class="${rest&&days(b.due)<=3?'bad':''}">${!rest?'已还清':when(b.due)}</small></div><div class="inline">${rest?btn('登记还款','pay',b.id,'chip'):''}${full?btn('明细','detail',b.id)+btn('编辑','bills',b.id):''}</div></div>`;
}
function expenseRow(e,full=false){
 return `<div class="row"><span class="symbol">${icon('card')}</span><div class="grow"><b>${esc(e.category)}</b> ${esc(e.note)}<small>${e.day} · ${who(e)}${full?' · '+e.period+' 账期':''}</small></div><b>${money(e.amount)}</b>${full?btn('编辑','expenses',e.id):''}</div>`;
}
function useButton(p){return unavailable(p)?`<small>${unavailable(p)}</small>`:btn('使用一次','use',p.id,'chip')}
function perkRow(p){
 return `<div class="row"><div class="grow"><b>${esc(p.name)}</b><small>${who(p)} · ${expiry(p)}</small></div><div class="end"><b>剩 ${remaining(p)} 次</b><small>${cycles[p.cycle]} ${p.total} 次</small></div>${useButton(p)}</div>`;
}


function home(){
 const bills=db.bills.filter(left).sort(by('due')), total=sum(bills,left);
 const current=db.expenses.filter(e=>e.day.startsWith(month()));
 const perks=db.perks.filter(p=>!unavailable(p)).sort((a,b)=>(a.end||'9999').localeCompare(b.end||'9999'));
 return `<div class="stack"><section class="hero"><div>${db.cards.length?`
 <span class="muted">当前待还总额 · ${bills.length} 笔账单</span>
 <div class="headline">${money(total)}</div>
 <div class="stats"><div><span class="muted">本月消费</span><strong>${money(sum(current))}</strong></div><div><span class="muted">最近还款日</span><strong>${bills.length?md(bills[0].due):'暂无待还'}</strong></div></div>`:`
 <h2>添加你的第一张信用卡</h2><p>记录每笔消费，掌握还款日和剩余权益。</p>
 <div class="inline">${add('cards','添加信用卡','solid')}${link('backup','恢复备份')}</div>`}
 </div><img src="/wallet.webp" alt="三张叠放的信用卡"></section>
 <div class="grid">
 <section class="panel">${title('近期还款',link('bills'),'clock')}${bills.slice(0,4).map(b=>billRow(b)).join('')||empty('check','暂无待还账单')}</section>
 <section class="panel">${title('可用权益',link('perks'),'gift')}${perks.slice(0,4).map(perkRow).join('')||empty('gift','暂无可用权益',add('perks','添加权益',''))}</section>
 </div><section class="panel">${title('最近消费',link('expenses'),'bill')}${db.expenses.slice().reverse().sort(by('day',true)).slice(0,5).map(e=>expenseRow(e)).join('')||empty('card','暂无消费记录',add('expenses','记一笔',''))}</section></div>`;
}
// Only the display is grouped. All actions still address a single card ID.
function bankLabel(bank){
 const name=bank.normalize('NFKC').replace(/\s+/g,'').toUpperCase();
 return bankNames.get(name)||name;
}
function bankGroups(){
 const groups=new Map();
 for(const c of db.cards){
   const key=bankLabel(c.bank);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(c);
 }
 return [...groups.values()];
}
function shortName(c){
 const bank=bankLabel(c.bank);
 const prefix=[bank,c.bank].find(b=>c.name.startsWith(b)&&c.name.length>b.length);
 return prefix?c.name.slice(prefix.length).trim()||c.name:c.name;
}
function bankSection(group,searching=false){
 const first=group[0];
 const rows=group.map(c=>({
   c,debt:sum(db.bills.filter(b=>b.card===c.id),left),
   spent:sum(db.expenses.filter(e=>e.card===c.id&&e.day.startsWith(month())))
 }));
 const label=group.length===1?esc(shortName(first))+(first.tail?' · '+first.tail:''):group.map(c=>c.tail?'•••• '+c.tail:esc(shortName(c))).join('　');
 return `<details class="bankGroup" data-bank="${first.id}" ${searching||localStorage.getItem('bank:'+first.id)==='open'?'open':''}>
 <summary><span class="bankIcon t${first.theme}">${icon('card',24)}</span>
 <span class="bankName"><span class="inline"><b>${esc(bankLabel(first.bank))}</b><span class="caption">${group.length} 张卡</span></span><small>${label}</small></span>
 <span class="bankSpent"><small>本月消费</small><b>${money(sum(rows,r=>r.spent))}</b></span>
 <span class="bankDebt"><small>合计待还</small><b>${money(sum(rows,r=>r.debt))}</b></span>
 <span class="bankToggle"><span class="closedLabel">展开</span><span class="openLabel">收起</span>${icon('next',16)}</span></summary>
 <div class="bankRows">${rows.map(cardTile).join('')}</div></details>`;
}
function bankToggleLabel(){
 const toggle=$('toggleBanks');
 if(toggle)toggle.textContent=main.querySelector('.bankGroup:not([open])')?'全部展开':'全部收起';
}
main.addEventListener('toggle',e=>{
 const group=e.target;
 if(group.matches('details[data-bank]')&&group.isConnected&&!$('findCard')?.value.trim()){
   localStorage.setItem('bank:'+group.dataset.bank,group.open?'open':'closed');
   bankToggleLabel();
 }
},true);
function cards(){
 if(!db.cards.length)return `<div class="panel">${empty('card','还没有信用卡',add('cards'))}</div>`;
 const groups=bankGroups();
 return `<div class="bankList"><div class="spread caption"><input type="search" id="findCard" class="findCard" aria-label="搜索信用卡" placeholder="${searchHint}"><span id="bankCount">${groups.length} 家银行 · ${db.cards.length} 张信用卡</span>
 <button id="toggleBanks" type="button" data-do="toggleBanks">全部展开</button></div><div id="bankResults" class="bankList">${groups.map(group=>bankSection(group)).join('')}</div></div>`;
}
function filterBanks(){
 const q=$('findCard').value.trim();
 const groups=bankGroups().map(group=>group.filter(c=>matchesCard(c,q))).filter(group=>group.length);
 const count=groups.flat().length,banks=groups.length;
 $('bankResults').innerHTML=groups.map(group=>bankSection(group,!!q)).join('');
 bankToggleLabel();
 $('bankCount').textContent=count?banks+' 家银行 · '+count+' 张信用卡':'没有匹配的信用卡';
 $('toggleBanks').hidden=!!q;
}
function cardTile({c,debt,spent}){
 return `<section class="cardbox">
 <button type="button" data-do="openPerks" data-id="${c.id}" class="cardface t${c.theme}" aria-label="查看${esc(cardText(c))}的权益">
 <span class="spread"><b>${esc(shortName(c))}</b>${icon('card',18)}</span><small>${c.tail?'••••　'+c.tail:'尾号待补'}</small></button>
 <div class="cardbody">
 <div class="cardStats">
 <span><small>授信额度</small><b>${c.limit?money(c.limit):'未填写'}</b></span>
 <span><small>账单日 / 还款日</small><b>${dayText(c.statement)} / ${dayText(c.due)}</b></span>
 <span><small>本月消费</small><b>${money(spent)}</b></span>
 <span><small>当前待还</small><b>${money(debt)}</b></span>
 </div>
 <div class="spread cardTools"><span>年费 ${c.fee==null?'待补':money(c.fee)} · ${c.feeDate||'未设日期'}</span>
 <div class="inline">${btn('消费','filterExp',c.id)}${btn('账单','filterBill',c.id)}${btn('权益','filterPerk',c.id)}${btn('编辑','cards',c.id)}${product(c)?ruleEntry(c):''}</div></div>
 </div></section>`;
}
const opts=(pairs,val)=>pairs.map(([k,t])=>`<option value="${esc(k)}" ${String(k)===String(val)?'selected':''}>${esc(t)}</option>`).join('');
const searchHint='搜索银行、卡名或尾号';
const normalizeCard=s=>s.normalize('NFKC').toLowerCase().replace(/[\s·()•-]/g,'');
function matchesCard(c,q){
 const terms=q.trim().split(/\s+/);
 const bank=bankLabel(c.bank);
 const fields=normalizeCard([bank,c.bank,c.name,c.tail].join(' '));
 return terms.every(term=>fields.includes(normalizeCard(term))||bankLabel(term)===bank);
}
const optionName=c=>`${bankLabel(c.bank)} ${shortName(c)} · ${c.tail||'尾号待补'}`;
function cardSearch(mode,id){
 const form=mode==='entry',filter=mode==='filter',selected=card(id);
 const title=form?'所属信用卡':filter?'全部卡片':'选择信用卡';
 const label=selected?optionName(selected):'';
 return `<div class="cardSearch ${form?'wide':''}" data-mode="${mode}">
 ${form?'<label for="entrySearch">所属信用卡</label>':''}
 <div class="searchBox"><input id="${mode}Search" type="text" autocomplete="off" role="combobox" aria-label="${title}" aria-controls="${mode}Options" aria-autocomplete="list" aria-expanded="false" placeholder="${filter?'全部卡片 · 输入搜索':searchHint}" value="${esc(label)}" ${form?'required':''}>
 ${icon('next',16)}</div>
 ${form?`<input type="hidden" name="card" value="${selected.id}">`:''}
 <div class="cardOptions" id="${mode}Options" role="listbox" aria-label="${title}" hidden></div></div>`;
}
function wireCardSearch(root){
 const box=root.querySelector('.cardSearch');
 if(!box)return;
 const {mode}=box.dataset;
 const input=box.querySelector('[role=combobox]'),list=box.querySelector('[role=listbox]');
 const field=box.querySelector('[name=card]');
 let selected=field?.value||flt.card||'',label=input.value,index=-1,typing=false;
 const close=()=>{
   list.hidden=true;
   input.setAttribute('aria-expanded','false');
   input.removeAttribute('aria-activedescendant');
 };
 function mark(i){
   const rows=list.querySelectorAll('[role=option]');
   index=i;
   rows.forEach((el,j)=>el.setAttribute('aria-selected',j===i));
   const row=rows[i];
   if(!row)return input.removeAttribute('aria-activedescendant');
   input.setAttribute('aria-activedescendant',row.id);
   row.scrollIntoView({block:'nearest'});
 }
 function show(){
   const q=typing?input.value.trim():'';
   const cards=db.cards.filter(c=>matchesCard(c,q));
   const choices=cards.map(c=>[c.id,optionName(c)]);
   if(mode==='filter'&&!q)choices.unshift(['','全部卡片']);
   list.innerHTML=choices.map(([id,name],i)=>`<div role="option" id="${list.id}-${i}" data-id="${id}">${esc(name)}</div>`).join('')||'<small>没有匹配的信用卡</small>';
   list.hidden=false;input.setAttribute('aria-expanded','true');
   mark(q?0:choices.findIndex(([id])=>id===selected));
 }
 function choose(row){
   if(!row)return;
   const id=row.dataset.id;
   typing=false;
   close();
   input.value=label=id?optionName(card(id)):'';
   input.setCustomValidity('');
   if(field){
     const changed=field.value!==id;
     field.value=id;
     if(changed)field.dispatchEvent(new Event('change',{bubbles:true}));
     selected=id;
     input.setSelectionRange(0,0);
   }else if(mode==='perk')selectPerkCard(id);
   else{flt.card=id;render()}
 }
 input.onfocus=()=>{if(!typing)input.select()};
 input.onclick=()=>{if(!typing)input.select();show()};
 input.oninput=()=>{
   typing=true;
   if(field&&field.value){
     field.value='';
     field.dispatchEvent(new CustomEvent('change',{detail:{previous:selected}}));
     input.setCustomValidity('请从搜索结果中选择信用卡');
   }
   show();
 };
 input.onkeydown=e=>{
   if(e.isComposing||e.keyCode===229)return;
   if(e.key==='Escape'&&(!list.hidden||typing)){
     e.preventDefault();e.stopPropagation();typing=false;input.value=label;
     if(field&&!field.value){field.value=selected;field.dispatchEvent(new Event('change'))}
     input.setCustomValidity('');close();
   }else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
     e.preventDefault();
     if(list.hidden)return show();
     const n=list.querySelectorAll('[role=option]').length;
     if(n)mark((index+(e.key==='ArrowDown'?1:-1)+n)%n);
   }else if(e.key==='Enter'&&(!list.hidden||typing)){
     e.preventDefault();choose(list.querySelector('[aria-selected=true]'));
   }
 };
 list.onmousedown=e=>e.preventDefault();
 list.onclick=e=>choose(e.target.closest('[role=option]'));
 input.onblur=()=>{
   if(field&&typing&&input.value.trim()&&list.querySelectorAll('[role=option]').length===1)
     choose(list.querySelector('[role=option]'));
   if(!field){input.value=label;typing=false}
   close();
 };
}

const cats=type=>Array.from(new Set(db[type].filter(x=>type!=='perks'||x.card===flt.card).map(e=>e.category))).map(k=>[k,k]);
const selector=(key,name,pairs)=>`<select aria-label="${name}" data-filter="${key}">${opts([['',name],...pairs],flt[key])}</select>`;
function filters(){
 return `<div class="filters">${page==='perks'?'':cardSearch('filter',flt.card)}${page==='bills'?selector('status','全部状态',[['due','待还款'],['done','已还清']]):selector('category','全部分类',cats(page))}
 ${page==='perks'?selector('status','全部状态',[['ok','可使用'],['pending','待核对'],['off','不可用']]):`<input type="month" aria-label="选择月份" data-filter="month" value="${flt.month||''}">`}
 ${page==='expenses'?selector('merchant','全部商户',[...new Set(db.expenses.map(x=>x.settlement?.merchant).filter(Boolean))].map(m=>[m,m]))+selector('settled','到账状态',Object.entries(settleNames)):''}
 ${btn('重置','reset')}</div>`;
}


function filtered(){
 return db[page].filter(x=>(!flt.card||x.card===flt.card)&&(!flt.category||x.category===flt.category)&&(!flt.month||(x.day||x.period).startsWith(flt.month))&&(!flt.status||(page==='perks'?(pending(x)?'pending':unavailable(x)?'off':'ok'):(left(x)?'due':'done'))===flt.status)&&(!flt.merchant||x.settlement?.merchant===flt.merchant)&&(!flt.settled||settlementStatus(x)===flt.settled));
}
function records(){
 if(flt.card&&!card(flt.card))flt.card='';
 if(flt.category&&!cats(page).some(([name])=>name===flt.category))flt.category='';
 if(flt.merchant&&!db.expenses.some(x=>x.settlement?.merchant===flt.merchant))flt.merchant='';
 const arr=filtered().reverse(), bills=page==='bills', perks=page==='perks';
 if(perks)return perkPage(arr);
 const none=empty('bill',db[page].length?'没有符合条件的记录':'还没有'+labels[page]+'记录',db[page].length?btn('清除筛选','reset'):add(page));
 if(bills)arr.sort((a,b)=>Number(!left(a))-Number(!left(b))||by('due',!left(a))(a,b));
 else return expenseList(arr.sort(by('day',true)),none);
 return `<div class="stack">${filters()}<section class="panel">
 ${title(bills?`剩余待还 ${money(sum(arr,left))}`:`合计 ${money(sum(arr))}`,`<span class="muted">${arr.length} 笔　${btn('导出 CSV','csv')}</span>`)}
 <small>${bills?'按账期筛选，待还只统计已录入的账单。':'按消费月份筛选，录入账单时可参考各账期的消费合计。'}</small>
 ${arr.map(x=>bills?billRow(x,true):expenseRow(x,true)).join('')||none}</section></div>`;
}
let backupTimer,backupAction=false;
async function refreshBackup(){
 clearTimeout(backupTimer);
 const panel=$('cloud');
 if(!panel||backupAction)return;
 try{
   const s=await api(null,'/backup');
   if(panel!==$('cloud')||backupAction)return;
   const status=!s.connected?'未连接':s.busy?'正在备份…':s.error?'备份未完成':s.queued?'等待备份':
     s.cloud&&s.latest===s.uploaded?'微云已校验':'等待首次备份';
   const connect=btn(s.connected?'重新授权':'授权微云','cloud','authorize');
   panel.innerHTML=`${title('微云备份',`<span class="caption">${status}</span>`,'backup')}
   <p class="caption">${s.connected?'保存后约 5 分钟自动备份到微云 / card，上传后下载校验。断网时自动重试。':'目前仅在本机备份。连接后可自动上传到微云 / card。'}</p>
   <small>本地快照：${esc(s.local||'暂无')}　微云校验：${esc(s.cloud||'暂无')}</small>
   ${s.cloud?`<small>已校验文件：${esc(s.uploaded)}</small>`:''}
   ${s.error?`<p class="bad">${esc(s.error)}</p>`:''}
   ${!s.connected||s.pending?'<p class="caption">请先在微云创建 card 文件夹，授权时选择它的上级目录。备份文件为完整账本 JSON，可下载后在下方恢复。</p>':''}
   <div class="inline cloudActions">${s.connected?btn('立即备份','cloud','now','solid compact'):''}
   ${s.pending?btn('已授权，测试并启用','cloud','connect','solid compact'):''}
   ${connect}${s.connected||s.pending?btn('断开连接','cloud','disconnect'):''}</div>`;
   if(s.busy)panel.querySelectorAll('button').forEach(b=>b.disabled=true);
   backupTimer=setTimeout(refreshBackup,s.busy||s.queued?2000:15000);
 }catch(e){
   if(panel===$('cloud'))panel.textContent='无法读取备份状态，请刷新页面。';
 }
}
async function cloudAction(cmd){
 if(backupAction)return;
 if(cmd==='disconnect'&&!confirm('停止卡记上传到微云？已上传的备份和本地快照会保留。'))return;
 backupAction=true;
 const panel=$('cloud');
 panel.querySelectorAll('button').forEach(b=>b.disabled=true);
 const popup=cmd==='authorize'?window.open('about:blank','_blank'):null;
 if(popup)popup.opener=null;
 try{
   const r=await api({cmd},'/backup');
   if(r.url){
     if(popup)popup.location.replace(r.url);
     else location.assign(r.url);
   }else notify(r.message);
 }catch(e){popup?.close();error(e)}
 finally{backupAction=false;refreshBackup()}
}
function backup(){
 return `<div class="stack"><section class="panel" id="cloud">正在读取微云备份状态…</section>
 <section class="panel">${title('本机账本','','card')}
 <p>${db.cards.length} 张卡片　${db.expenses.length} 笔消费　${db.bills.length} 张账单　${db.perks.length} 项权益</p>
 <p class="caption">数据保存在程序旁的 cards.sqlite3 中。每天首次修改前自动保留一份快照，最近 30 个备份日的文件在 backups 文件夹中。</p>
 ${btn('下载完整备份','download','','solid')}</section>
 <section class="panel">${title('从备份恢复','','backup')}
 <p class="caption">选择卡记导出的 JSON 文件或本地快照。恢复会替换当前账本，程序会先备份已有数据。备份文件未加密，请妥善保管。</p>
 <input id="file" hidden type="file" accept=".json">${btn('选择备份文件','restore','','ghost')}</section>
 <section class="panel">${title('本机提醒','','clock')}<p class="caption">打开页面时查看待还事项。仅在本机程序运行期间可弹窗提醒，关闭网页后仍可提醒。开启后每天首次检查时，如有 3 天内到期或已逾期的未还账单，将弹窗一次。</p><div id="remind"></div></section></div>`;
}
function render(){
 if(!db)return;
 const slug=location.hash.slice(1);
 const tab=Object.hasOwn(pages,slug)?slug:'home';
 if(tab!==page){flt={};page=tab;window.scrollTo(0,0);pop.close()}
 if(tab==='perks'&&!card(flt.card)){
   const selected=card(localStorage.getItem('perkCard'))||db.cards.find(c=>db.perks.some(p=>p.card===c.id))||db.cards[0];
   flt={card:selected?.id};
 }
 $('menu').classList.remove('open');
 $('menu').innerHTML=Object.entries(pages).filter(([k])=>k!=='backup').map(([k,t])=>`<a href="#${k}" ${k===tab?'aria-current="page"':''}>${t}</a>`).join('');
 $('hide').innerHTML=icon('eye',20);
 $('hide').style.opacity=masked?'.55':'1';
 $('hide').title=masked?'显示金额':'隐藏金额';
 $('hide').setAttribute('aria-label',$('hide').title);
 $('backup').innerHTML=icon('backup',20);
 $('backup').title='数据备份';
 $('hamburger').innerHTML=icon('menu');
 $('sub').innerHTML=`<div class="wrap bar"><h1>${tab==='home'?'用卡总览':pages[tab]}</h1><div class="inline">${tab==='home'?db.cards.length?add('expenses','记一笔'):`<span class="muted">${today()}</span>`:tab==='backup'?link('home','返回总览'):add(tab,tab==='expenses'?'记一笔':'添加'+labels[tab])}</div></div>`;
 main.innerHTML=tab==='home'?home():tab==='cards'?cards():tab==='backup'?backup():records();
 wireCardSearch(main);
 if(tab==='cards'){
   bankToggleLabel();
   if($('findCard'))$('findCard').oninput=filterBanks;
 }
 if(tab==='backup'){
    refreshBackup();
    $('file').onchange=importFile;
    $('remind').innerHTML=btn(reminder?'关闭弹窗提醒':'开启弹窗提醒','reminder','','ghost');
 }
}
function modal(t,body,submit,action='保存',remove=''){
 pop.innerHTML=`${title(t,`<button class="close" aria-label="关闭" data-do="close">${icon('close')}</button>`)}<form id="entry">${body}<div id="err" class="bad caption" role="alert"></div>${submit?`<div class="controls">${remove?`<div style="margin-right:auto">${remove}</div>`:''}${btn('取消','close')}<button class="solid">${action}</button></div>`:''}</form>`;
 $('entry').onsubmit=e=>{e.preventDefault();if(submit)submit(new FormData(e.currentTarget))};
 $('pop').querySelector('h2').id='modalTitle';
 wireCardSearch(pop);
 if(!pop.open)pop.showModal();
}
function confirmAction(t,body,fn,act='确认'){
 modal(t,`<p style="margin:var(--l) 0">${body}</p>`,fn,act);
}
const field=(k,t,v='',type='text',attrs='',wide=false)=>`<label class="${wide?'wide':''}">${t}<input name="${k}" type="${type}" value="${esc(v)}" ${attrs} ${['end','feeDate','note','limit','fee','tail','statement'].includes(k)||k==='due'&&type==='number'?'':'required'}></label>`;
const combo=(k,t,v,pairs,wide=false)=>`<label class="${wide?'wide':''}">${t}<select name="${k}" required>${opts(pairs,v)}</select></label>`;
const cash=(k,t,v,wide=false)=>field(k,t+'（元）',v==null?'':cents(v),'number',`step="0.01" min="${k==='amount'?'0.01':'0'}" max="999999999.99"`,wide);
const num=(k,t,v,max=31)=>field(k,t,v,'number',`min="1" max="${max}"`);
const note=v=>field('note','备注（选填）',v,'text','maxlength="200"',true);
function category(type,item){
 const defaults=type==='perks'?['出行','餐饮','医疗','购物','会员','其他']:['餐饮','购物','交通','日用','旅行','娱乐','医疗','其他'];
 const all=[...new Set([...defaults,...db[type].map(x=>x.category)])];
 return field('category','分类（可自定义）',item.category||flt.category||'','text','list="cats" maxlength="30"')+`<datalist id="cats">${opts(all.map(x=>[x,x]))}</datalist>`;
}


function edit(type,id='',preset={}){
 if(type!=='cards'&&!db.cards.length)return confirmAction('先添加信用卡','添加卡片后，就可以登记消费、账单和权益。',()=>edit('cards'),'添加信用卡');
 const x=id?get(type,id):preset;
 const c=card(x.card||flt.card)||db.cards[0];
 const locked=type==='bills'&&id&&paid(x)>0;
 const pick=type==='cards'||type==='payments'?'':locked||type==='perks'&&page==='perks'?
   `<div class="wide"><small>所属信用卡</small>${esc(cardText(c))}<input type="hidden" name="card" value="${c.id}"></div>`:cardSearch('entry',c.id);
 const day=()=>field('day','日期',x.day||today(),'date',`max="${today()}"`);
 const period=v=>field('period','账期（出账月份）',v,'month');
 const swipe=`<div class="dateField"><div class="spread"><label for="swipeDay">刷卡日期</label><button id="copyDay" type="button">复制日期</button></div>
 <input type="date" id="swipeDay" name="day" required value="${esc(x.day||today())}" max="${today()}"></div>`;
 const dueMonth=x.period||flt.month||month();
 let body='';
 if(type==='cards'){
 body=field('bank','银行',x.bank,'text','placeholder="招商银行" list="knownBanks" maxlength="25"')+
 `<datalist id="knownBanks">${opts([...new Set(db.cards.map(c=>c.bank))].map(name=>[name,name]))}</datalist>`+
 field('name','卡片名称',x.name,'text','placeholder="经典白金卡" maxlength="25"')+
 field('tail','卡号后四位',x.tail,'text','pattern="[0-9]{4}" maxlength="4" inputmode="numeric" placeholder="1234"')+
 cash('limit','授信额度',x.limit)+num('statement','每月账单日',x.statement??'')+num('due','每月还款日',x.due??'')+
 cash('fee','年费',x.fee)+field('feeDate','下次年费日（选填）',x.feeDate,'date')+
 combo('theme','卡面颜色',x.theme??db.cards.length%4,['石墨黑','海洋蓝','钛灰','午夜蓝'].map((s,i)=>[i,s]),true)+
 '<small class="wide">尾号、额度和日期均可稍后填写。未填日期时请手选账期和还款日。还款日在账单日当天或之前时，默认按次月计算。实际还款日可在录入账单时修改。</small>';
 }else if(type==='expenses'){
 body=cash('amount','刷卡金额',x.amount)+category(type,{...x,category:x.category||flt.category||'刷卡'})+swipe+
 period(x.period||cycleFor(x.day||today(),c))+'<div class="wide caption" id="periodHint" aria-live="polite"></div>'+saleForm(x)+note(x.note);
 }else if(type==='bills'){
 body=(locked?'<small class="wide">已登记还款，卡片和账期已锁定。请先在明细中撤销还款再更改。</small>':'')+period(dueMonth)+field('due','实际还款日',x.due||dueFor(dueMonth,c),'date')+cash('amount','账单应还',x.amount,true)+'<div class="wide caption" id="ref"></div>';
 }else if(type==='payments'){
 const b=get('bills',x.bill);
 body=`<div class="wide">${who(b)}<small>${b.period} 账单 · 尚欠 ${money(left(b))}</small></div>`+cash('amount','本次还款',left(b))+day();
 }else if(type==='perks'&&pending(x)){
 body=field('name','权益名称',x.name,'text','maxlength="50"')+category(type,x)+
 num('total','每期总次数',x.total,9999)+note(x.note)+
 '<small class="wide">保存后仍为待核对。点击“核对余次”填写实际余额后即可使用。</small>';
 }else if(type==='perks'){
 body=field('name','权益名称',x.name,'text','maxlength="40" placeholder="机场贵宾厅"')+category(type,x)+
 num('total','每期总次数',x.total??'',9999)+(x.openingUsed!=null?field('openingUsed','首期已用次数（不含使用记录）',x.openingUsed,'number','min="0" max="9999"'):'')+combo('cycle','次数更新方式',x.cycle||'once',[['once','整个有效期'],['month','每月 1 日'],['year','每年 1 月 1 日']])+
 field('start','生效日',x.start||today(),'date')+field('end','到期日（含当天）',x.end,'date')+note(x.note)+
 '<small class="wide">到期日留空为长期有效。更新次数后仍可查看往期使用记录。</small>';
 }
 modal((id?'编辑':type==='payments'?'登记':'添加')+labels[type],`<div class="fields">${pick+body}</div>`,fd=>{
    const record=type==='perks'&&pending(x)?{...x}:{id:id||crypto.randomUUID()};
    if(type==='payments')record.bill=x.bill;
    if(type==='perks'&&id){
      const ruleId=perkRuleId(x);
      if(ruleId)record.ruleId=ruleId;
    }
    
    if(type==='expenses'&&x.settlement&&!$('settleOn').checked&&
       (x.settlement.merchant||x.settlement.date||cleared(x))&&
       !window.confirm('改为普通消费将删除已保存的商户、到账日期和到账金额，确定继续吗？')){
       $('settleOn').checked=true;
       $('settleOn').dispatchEvent(new Event('change'));
       return;
    }
    if(type==='expenses'&&$('settleOn').checked){
      record.settlement={merchant:fd.get('merchant').trim(),date:fd.get('settleDate'),micros:fd.get('received')===''?null:Math.round(Number(fd.get('received'))*1e6)};
    }
    for(let [k,v] of fd){
      if(['merchant','settleDate','received'].includes(k))continue;
      v=v.trim();
      if(type==='cards'&&!v&&['limit','fee','statement','due'].includes(k))v=null;
      else if(['amount','limit','fee'].includes(k))v=Math.round(Number(v)*100);
      else if(['statement','total','theme','openingUsed'].includes(k)||(type==='cards'&&k==='due'))v=Number(v);
      record[k]=v;
    }
    save(next=>{
      if(id)next[type][next[type].findIndex(y=>y.id===id)]=record;
      else next[type].push(record);
      if(type==='cards'&&product(record)&&(!id||product(x)!==product(record))){
        for(const rule of product(record).fixed||[]){
          const {name,category,total,note,cycle}=rule,ruleId=fixedId(product(record),rule);
          if(!next.perks.some(p=>p.card===record.id&&matchesRule(p,rule,ruleId)))
            next.perks.push({id:crypto.randomUUID(),card:record.id,ruleId,name,category,total,note,cycle,start:'',end:'',openingUsed:null});
        }
      }
    },labels[type]+'已保存',false,type==='cards'&&product(record)&&(!id||product(x)!==product(record))?()=>product(record)===safariProduct?showSafari(record.id):showCatalog(record.id):null);
 },type==='payments'?'确认还款':'保存',id?btn('删除','remove',type+'_'+id,'bad'):'');
 const f=$('entry').elements;
 if(type==='cards'){
   const hint=document.createElement('small');
   hint.className='wide ruleHint';
   f.name.parentNode.after(hint);
   const check=()=>{
      const info=product({bank:f.bank.value,name:f.name.value});
      hint.hidden=!info;
      hint.textContent=info&&info!==safariProduct?'已匹配'+info.title+'。保存后可核对官方权益。':'已匹配浦发 Safari 主卡。保存后从浦发官网读取公开权益，卡片资料保留在本机。';
   };
   f.bank.oninput=f.name.oninput=check;
   check();
 }
 if(type==='expenses'){
    wireSale(f);
    wireExpenseDates(f);
 }
 if(type==='bills'){
    if(locked)f.period.readOnly=true;
    let prior,amountCard=c.id,amountMonth=dueMonth;
    const sync=e=>{
      const selected=card(f.card.value);
      if(!selected&&e?.target===f.card)prior={card:e.detail.previous,month:f.period.value,due:f.due.value};
      if(!f.period.value||!selected){$('ref').textContent='';f.due.value='';return}
      if(selected.id!==amountCard||amountMonth!==f.period.value){
        f.amount.value='';
        amountCard=selected.id;amountMonth=f.period.value;
      }
      if(e)f.due.value=prior?.card===selected.id&&prior.month===f.period.value?prior.due:dueFor(f.period.value,selected);
      prior=null;
      const v=sum(db.expenses.filter(a=>a.period===f.period.value&&a.card===f.card.value));
      $('ref').innerHTML=`该账期已记消费 ${money(v)} ${v?'<button type="button" id="fill">填入金额</button>':''}<small>请核对银行实际账单。此处录入的金额只计入待还，不重复计入消费。</small>`;
      if(v)$('fill').onclick=()=>f.amount.value=cents(v);
    };
    f.card.onchange=f.period.onchange=sync;sync();
 }
}
function detail(id,perk){
 const x=get(perk?'perks':'bills',id);
 const type=perk?'uses':'payments';
 const logs=db[type].filter(l=>l[perk?'perk':'bill']===id).reverse().sort(by('day',true));
 const body=`<p>${who(x)}</p><small>${perk?esc(x.name)+' · 本期剩余 '+remaining(x)+' 次':x.period+' 账单 · 已还 '+money(paid(x))+' · 待还 '+money(left(x))}</small>`+
 (logs.map(l=>`<div class="row">${l.day}<b>${perk?'使用 1 次':money(l.amount)}</b>${btn('撤销','remove',type+'_'+l.id)}</div>`).join('')||empty('clock','暂无记录'));
 modal(perk?'权益使用记录':'还款明细',body);
}
function download(name,content,mime){
 const url=URL.createObjectURL(new Blob([content],{type:mime}));
 const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
function csv(){
 const bills=page==='bills';
 const rows=[bills?['卡片','账期','还款日','应还','已还','待还']:['刷卡日期','刷卡金额','手续费','商家应到账','消费商户','商家到账日期','到账金额','卡片','分类','账期','备注','到账状态']];
 for(const x of filtered().sort(by(bills?'due':'day'))){
   const name=cardText(card(x.card));
   if(bills)rows.push([name,x.period,x.due,cents(x.amount),cents(paid(x)),cents(left(x))]);
   else{
      const s=x.settlement,{fee,net}=settlementValues(x.amount);
      rows.push([x.day,cents(x.amount),s?microDecimal(fee):'',s?microDecimal(net):'',s?.merchant||'',s?.date||'',cleared(x)?microDecimal(s.micros):'',name,x.category,x.period,x.note,settleNames[settlementStatus(x)]]);
   }
 }
 const quote=v=>'"'+String(v).replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"';
 download(pages[page]+today()+'.csv','\ufeff'+rows.map(row=>row.map(quote).join(',')).join('\r\n'),'text/csv');
}
async function importFile(e){
 const file=e.target.files[0];
 if(!file)return;
 e.target.value='';
 try{
   if(file.size>24*1024*1024)throw Error();
   const backup=JSON.parse(await file.text()),data=backup.data;
   if(backup.format!=='kaji-v1'||!data||Object.keys(data).length!==6||!Object.keys(db).every(k=>Array.isArray(data[k])))throw Error();
   confirmAction('替换当前账本？',`备份包含 ${data.cards.length} 张卡、${data.expenses.length} 笔消费和 ${data.bills.length} 张账单。恢复前会备份当前账本。`,()=>save(next=>Object.assign(next,data),'账本已恢复',true),'恢复备份');
 }catch{notify('请选择有效的卡记 JSON 备份文件')}
}


let reminder=false;
const lastUse=new Map();
document.addEventListener('click',async event=>{
 const el=event.target.closest('[data-do]');
 if(!el||busy)return;
 const {do:act,id}=el.dataset;
 if(act==='toggleBanks'){
   const open=!!main.querySelector('.bankGroup:not([open])');
   main.querySelectorAll('.bankGroup').forEach(group=>group.open=open);
   bankToggleLabel();
 }
 else if(act==='safari')showSafari(id);
 else if(act==='openPerks')selectPerkCard(id);
 else if(act==='addSuggested'){
   const {name,category,note}=suggestedPerks(card(flt.card))[Number(id)];
   edit('perks','',{card:flt.card,name,category,note});
 }
 else if(act==='catalog')showCatalog(id);
 else if(act==='confirmQuota')confirmQuota(id);
 else if(act==='grantRule')grantRule(id);
 else if(act==='sfGrant')showGrant(Number(id));
 else if(act==='close')pop.close();
 else if(act==='new')edit(id);
 else if(Object.hasOwn(labels,act))edit(act,id);
 else if(act==='detail'||act==='history')detail(id,act==='history');
 else if(act==='pay')edit('payments','',{bill:id});
 else if(act==='use'){
    if(Date.now()-(lastUse.get(id)||0)<700)return;
    lastUse.set(id,Date.now());
    const p=get('perks',id);
    if(!unavailable(p))await save(next=>next.uses.push({id:crypto.randomUUID(),perk:id,day:today()}),`${p.name} 已扣 1 次，剩余 ${remaining(p)-1} 次。可在使用记录中撤销`);
 }else if(act==='remove'){
    const [type,key]=id.split('_'),undo=['uses','payments'].includes(type);
    const guard={cards:'请先移除关联的消费、账单和权益。',bills:'已有还款时，请先在明细中撤销还款。',perks:'已有使用记录时请先撤销，或保留权益并设置到期日。'};
    confirmAction(undo?'撤销这条记录？':'删除这条记录？',undo?'将重新计算剩余金额或次数。':`将删除这条${labels[type]}记录。${guard[type]||''}`,()=>save(next=>next[type]=next[type].filter(x=>x.id!==key),undo?'已撤销':'已删除'),undo?'撤销':'删除');
 }else if(act==='filterPerk')selectPerkCard(id);
 else if(act.startsWith('filter')){
    pop.close();page=({filterBill:'bills',filterExp:'expenses'})[act];flt={card:id};location.hash=page;render();window.scrollTo(0,0);
 }else if(act==='reset'){flt=page==='perks'?{card:flt.card}:{};render()}
 else if(act==='csv')csv();
 else if(act==='cloud')await cloudAction(id);
 else if(act==='download')download('卡记-'+today()+'.json',JSON.stringify({format:'kaji-v1',data:db}),'application/json');
 else if(act==='restore')$('file').click();
 else if(act==='reminder'){
    try{reminder=(await api({enabled:!reminder},'/reminder')).reminder;render();notify(reminder?'弹窗提醒已开启':'弹窗提醒已关闭')}catch(e){error(e)}
 }else if(act==='quit'){
    confirmAction('退出卡记？','退出后本机提醒将暂停。再次双击程序即可打开。',async()=>{
       try{await api({},'/quit');pop.close();document.body.innerHTML='<main class="wrap"><h1>卡记已退出</h1><p>可以关闭此页面了。</p></main>'}catch(e){error(e)}
    },'退出');
 }
});
document.addEventListener('change',e=>{
 if(e.target.dataset.filter){flt[e.target.dataset.filter]=e.target.value;render()}
});
$('hide').onclick=()=>{masked=!masked;localStorage.setItem('mask',masked?'1':'0');render()};
$('hamburger').onclick=()=>$('menu').classList.toggle('open');
$('menu').onclick=()=>$('menu').classList.remove('open');
window.onhashchange=render;
async function reload(){
 if(pop.open||busy)return;
 try{
    const state=await api();
    if(!pop.open&&!busy&&(state.rev!==rev||today()!==lastDay||reminder!==state.reminder)){
      bankNames=new Map(Object.entries(state.banks));catalog=state.catalog;db=state.data;rev=state.rev;reminder=state.reminder;lastDay=today();render();
    }
 }catch(e){
    if(!db)main.innerHTML='<p>账本无法打开。请确认卡记正在运行，然后刷新页面。</p>';
    else error(e);
 }
}
reload();
window.onfocus=reload;
setInterval(()=>{if(today()!==lastDay&&$('main'))reload()},30000);


// Exact millionths of a yuan. 1 cent × 2.5‰ = 25 millionths.
function settlementValues(amountCents){
 const fee=BigInt(amountCents)*25n;
 return {fee, net:BigInt(amountCents)*10000n-fee};
}
function microDecimal(micros,group=false){
 const v=BigInt(micros), abs=v<0n?-v:v;
 const whole=abs/1000000n, fraction=String(abs%1000000n).padStart(6,'0');
 return (v<0n?'-':'')+(group?whole.toLocaleString('zh-CN'):String(whole))+'.'+fraction.slice(0,2)+fraction.slice(2).replace(/0+$/,'');
}
const exactMoney=n=>masked?'¥ ••••':'¥'+microDecimal(n,true);
const cleared=x=>x.settlement?.micros!=null;
const matchesNet=x=>cleared(x)&&BigInt(x.settlement.micros)===settlementValues(x.amount).net;
function settlementStatus(x){
 return !x.settlement?'ordinary':!cleared(x)?'pending':matchesNet(x)?'received':'different';
}
const settleNames={ordinary:'普通消费',pending:'待到账',received:'已到账',different:'金额有差异'};
function saleForm(x){
 const s=x.settlement;
 const enabled=!x.id||!!s;
 const merchants=[...new Set(db.expenses.map(e=>e.settlement?.merchant).filter(Boolean))];
 return `<div class="wide choice"><label><input type="checkbox" id="settleOn" ${enabled?'checked':''}>记录商户到账</label><span>手续费 2.5‰</span></div>
 <fieldset id="settleBox" class="wide">
 <label class="wide">消费商户（选填）<input maxlength="80" name="merchant" list="merchants" placeholder="输入或选择历史商户" value="${esc(s?.merchant)}"></label>
 <datalist id="merchants">${opts(merchants.map(m=>[m,m]))}</datalist>
 <div id="calc" class="wide spread" aria-live="polite"></div>
 <div class="dateField"><div class="spread"><label for="settleDate">商家到账日期</label><button type="button" id="sameDay">同刷卡日</button></div>
 <input type="date" id="settleDate" name="settleDate" value="${esc(s?.date)}"></div>
 <label>实际到账金额（元）<input type="number" step="0.000001" min="0" max="999999999.999999" name="received" value="${cleared(x)?microDecimal(s.micros):''}" placeholder="未到账留空"></label>
 <div class="wide spread"><small id="difference">金额留空为待到账</small>${btn('按应到账填入','fillNet')}</div></fieldset>`;
}
function wireExpenseDates(f){
 const copy=$('copyDay'),same=$('sameDay'),hint=$('periodHint');
 let prior;
 function sync(recalculate){
   const c=card(f.card.value),day=f.day.value;
   copy.disabled=same.disabled=!day;
   if(!c){f.period.value='';hint.textContent='请从搜索结果选择信用卡';return}
   const automatic=day&&cycleFor(day,c);
   if(recalculate)f.period.value=automatic;
   if(!c.statement){hint.textContent='这张卡未填账单日，请手动选择账期。';return}
   const period=f.period.value;
   if(!period){hint.textContent=`每月 ${c.statement} 日出账，请核对刷卡日期和账期。`;return}
   const due=dueFor(period,c);
   const mode=period===automatic?'自动匹配':'手动调整';
   const parts=[`${mode} · 账单日 ${c.statement} 日`,`预计出账 ${at(period,c.statement)}`];
   if(due)parts.push('预计还款 '+due);
   hint.replaceChildren(...parts.map(text=>{
     const span=document.createElement('span');
     span.textContent=text;
     return span;
   }));
 }
 f.card.onchange=e=>{
   if(!f.card.value){
     prior={card:e.detail.previous,day:f.day.value,period:f.period.value};
     return sync(true);
   }
   const restore=prior?.card===f.card.value&&prior.day===f.day.value;
   if(restore)f.period.value=prior.period;
   sync(!restore);
   prior=null;
 };
 f.day.addEventListener('input',()=>sync(true));
 f.day.onchange=()=>sync(true);
 f.period.oninput=()=>sync(false);
 copy.onclick=async()=>{
   const day=f.day.value;
   if(!day)return;
   try{
     await navigator.clipboard.writeText(day);
     copy.textContent='已复制';
     setTimeout(()=>copy.textContent='复制日期',1500);
   }catch{
     const text=document.createElement('input');
     text.value=day;copy.parentNode.after(text);text.select();
     if(document.execCommand('copy'))text.remove();
     else $('err').textContent='请按 Ctrl+C 复制选中的日期';
   }
 };
 same.onclick=()=>{
   f.settleDate.value=f.day.value;
   f.settleDate.dispatchEvent(new Event('input',{bubbles:true}));
 };
 for(const field of [f.day,f.settleDate]){
   field.onpaste=e=>{
     const parts=e.clipboardData.getData('text').trim().match(/^(\d{4})[-/.年]?(\d{1,2})[-/.月]?(\d{1,2})日?$/);
     if(!parts)return;
     e.preventDefault();
     const value=parts[1]+'-'+pad(parts[2])+'-'+pad(parts[3]);
     if(!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value){
       $('err').textContent='日期无效，请重新输入';return;
     }
     $('err').textContent='';
     field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));
   };
 }
 sync(false);
}
function wireSale(f){
 const toggle=$('settleOn'),box=$('settleBox'),fill=box.querySelector('[data-do=fillNet]');
 const total=()=>Math.round(Number(f.amount.value)*100);
 function update(){
   box.hidden=box.disabled=!toggle.checked;
   if(box.hidden)return;
   const valid=f.amount.validity.valid&&total()>0;
   const {fee,net}=settlementValues(valid?total():0);
   $('calc').innerHTML=`<span>手续费<b>${valid?exactMoney(fee):'—'}</b></span><span>商家应到账<b>${valid?exactMoney(net):'—'}</b></span>`;
   fill.disabled=!valid;
   f.settleDate.min=f.day.value;
   const got=f.received.value!=='';
   f.settleDate.required=got;
   f.settleDate.max=got?today():'2199-12-31';
   const diff=got&&valid&&f.received.validity.valid?BigInt(Math.round(Number(f.received.value)*1e6))-net:null;
   $('difference').textContent=diff===null?'金额留空为待到账':diff===0n?'与应到账一致':'到账差额 '+exactMoney(diff);
 }
 fill.onclick=()=>{
   f.received.value=microDecimal(settlementValues(total()).net);
   if(!f.settleDate.value||f.settleDate.value>today())f.settleDate.value=today();
   update();
 };
 toggle.onchange=update;
 for(const x of [f.amount,f.received,f.day,f.settleDate])x.oninput=update;
 update();
}
function expenseList(arr,none){
 const sales=arr.filter(x=>x.settlement);
 const fees=sales.reduce((s,x)=>s+settlementValues(x.amount).fee,0n);
 const net=sales.reduce((s,x)=>s+settlementValues(x.amount).net,0n);
 const received=sales.reduce((s,x)=>s+BigInt(x.settlement.micros??0),0n);
 const metric=(label,n)=>`<div><span class="caption">${label}</span><b>${n}</b></div>`;
 const summary=`<div class="metrics">${metric('消费合计',money(sum(arr)))}${metric('手续费 · 2.5‰',exactMoney(fees))}${metric('商家应到账',exactMoney(net))}${metric('实际到账',exactMoney(received))}</div>`;
 const headers=['刷卡日期','刷卡金额','手续费','商家应到账','消费商户','商家到账日期','到账金额','操作'];
 const rows=arr.map(e=>{
   const s=e.settlement,{fee,net}=settlementValues(e.amount);
   const status=settlementStatus(e);
   const merchant=`<b>${esc(s?.merchant||e.category)}</b><small>${esc(card(e.card).bank)} · ${card(e.card).tail||'尾号待补'}${s?.merchant?' · '+esc(e.category):''}</small>${e.note?`<small>${esc(e.note)}</small>`:''}`;
   const cells=[`${e.day}<small>${e.period} 账期</small>`,`<b>${money(e.amount)}</b>`,s?exactMoney(fee):'—',s?exactMoney(net):'—',merchant,
    (s?.date||'—')+(status==='pending'&&s.date?'<small>预计</small>':''),
    cleared(e)?`${exactMoney(s.micros)}${status==='different'?`<small class="bad">差额 ${exactMoney(BigInt(s.micros)-net)}</small>`:''}`:s?'待到账':'—',
    (status==='pending'?btn('登记到账','expenses',e.id):btn('编辑','expenses',e.id))];
   return `<tr>${cells.map((cell,i)=>`<td data-col="${headers[i]}">${cell}</td>`).join('')}</tr>`;
 }).join('');
 return `<div class="stack">${filters()}<section class="panel sales">${title('消费明细',`<span class="muted">${arr.length} 笔 · ${sales.filter(x=>!cleared(x)).length} 笔待到账　${btn('导出 CSV','csv')}</span>`)}
 ${summary}<small>按刷卡月份统计。普通消费仅计入消费合计，商户手续费不增加信用卡应还金额。</small>
 ${arr.length?`<div class="saleTable"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`:none}</section></div>`;
}


function isSafari(bank,name){
 const norm=x=>x.normalize('NFKC').toLowerCase().replace(/[\s·\-（）()]/g,'');
 const b=norm(bank),n=norm(name);
 return /浦发|上海浦东发展|spdb/.test(b)&&/safari|祥运版/.test(n)&&!/附属|副卡/.test(n);
}
const safariProduct={title:'浦发 Safari'};
function product(c){
 if(isSafari(c.bank,c.name))return safariProduct;
 const n=c.name.normalize('NFKC').replace(/\s/g,'');
 if(/附属|副卡/.test(n))return null;
 if(/华夏/.test(c.bank)&&/优享白/.test(n))return catalog.hx;
 if(/邮储|邮政储蓄/.test(c.bank)&&/鼎致/.test(n)&&!/万事达|财富|master/i.test(n))return catalog.psbc;
 if(/北京银行|^北京$|^北银$/.test(c.bank)&&/乐驾/.test(n))return catalog.bob;
}
function ruleEntry(c){
 return product(c)===safariProduct?btn('查官方权益','safari',c.id,'chip'):btn('银行权益与登记','catalog',c.id,'chip');
}
function selectPerkCard(id){
 if(!card(id))return;
 pop.close();
 localStorage.setItem('perkCard',id);
 page='perks';flt={card:id};
 if(location.hash!=='#perks')location.hash='perks';
 render();window.scrollTo(0,0);
}
function perkPicker(c){
 const list=bankGroups().flat();
 return `<aside class="panel perkPicker" aria-label="选择信用卡">
 <div class="spread"><h3>我的信用卡</h3><span class="caption">${list.length} 张</span></div>
 ${cardSearch('perk',c.id)}
 ${list.map(x=>`<button type="button" data-do="openPerks" data-id="${x.id}" aria-pressed="${x.id===c.id}">
 <span class="miniCard t${x.theme}">${icon('card',18)}</span>
 <span><b>${esc(bankLabel(x.bank))} · ${x.tail||'尾号待补'}</b><small>${esc(shortName(x))}</small></span></button>`).join('')}
 </aside>`;
}
function suggestedPerks(c){
 const info=product(c);
 if(info===safariProduct)return [
   {name:sfLabels[0],category:'出行',note:'按龙腾实际发放点数登记，机场或高铁贵宾厅每人次扣 1 点。'},
   {name:sfLabels[1],category:'出行',note:'按实际到账登记。舒适型用 1 点，商务型用 2 点。'},
   {name:sfLabels[2],category:'保险',note:'按保单登记保障期和获赔次数，可通过“查官方权益”分期登记。'}
 ];
 return info?.rules.filter(r=>r.category)||[];
}
function suggestions(c){
 return suggestedPerks(c).map((r,i)=>`<section class="panel perkTile">
 ${title(esc(r.name),'','gift')}<small>${esc(r.category)} · 未登记</small>
 <p class="caption">${esc(r.note)}</p>
 <div class="spread"><span class="caption">按实际到账填写</span>${btn('编辑后添加','addSuggested',String(i),'chip')}</div></section>`).join('');
}
function perkPage(arr){
 const c=card(flt.card);
 if(!c)return `<div class="panel">${empty('card','先添加信用卡，再管理这张卡的权益',add('cards'))}</div>`;
 const all=db.perks.filter(p=>p.card===c.id),info=product(c);
 const stats=`${all.filter(p=>!unavailable(p)).length} 项可使用 · ${all.filter(pending).length} 项待核对 · 共 ${all.length} 项`;
 const rules=info===safariProduct?'龙腾贵宾厅、接送机 / 站、航班延误险、境外返现':info?.rules.map(r=>r.name).join('、');
 const emptyState=all.length?empty('gift','这张卡没有符合条件的权益',btn('清除筛选','reset')):
   empty('gift',info?'这张卡还没有登记到账的权益':'这张卡还没有权益',add('perks','手动添加权益',''));
 const tiles=all.length?arr.map(p=>pending(p)?pendingTile(p):activeTile(p)).join(''):suggestions(c);
 return `<div class="perkLayout">${perkPicker(c)}<div class="stack perkContent">
 <section class="panel perkHeader">
 <div class="spread"><div class="grow"><small>${esc(bankLabel(c.bank))} · ${c.tail||'尾号待补'}</small>
 <h2>${esc(shortName(c))}</h2></div>${info?ruleEntry(c):''}</div>
 <div class="caption">${stats}</div>${rules?`<small>银行权益：${esc(rules)}</small>`:''}
 </section>${all.length?filters():''}
 <div class="cards">${tiles||`<div class="panel wide">${emptyState}</div>`}</div>
 </div></div>`;
}
function activeTile(p){
 return `<section class="panel perkTile">
 ${title(esc(p.name),btn('编辑','perks',p.id),'gift')}<small>${esc(p.category)}</small>
 <p><strong class="amount">剩余 ${remaining(p)} 次</strong></p>
 <div class="track"><div style="width:${remaining(p)/p.total*100}%"></div></div>
 <div class="spread caption"><span>${cycles[p.cycle]} ${p.total} 次</span><span>已用 ${used(p)} 次</span></div>
 <p class="caption">${p.start} 生效 · ${expiry(p)}${p.note?'<br>'+esc(p.note):''}</p>
 <div class="spread">${btn('使用记录','history',p.id)}${useButton(p)}</div>
 </section>`;
}
function fixedId(info,rule){
 return (info===catalog.hx?'hx:':'psbc:')+info.fixed.indexOf(rule);
}
function matchesRule(p,rule,key){
 return p.ruleId?p.ruleId===key:p.name===rule.name||p.name===rule.alternative;
}
function fixedRule(p){
 const info=product(card(p.card));
 return info?.fixed?.find(rule=>matchesRule(p,rule,fixedId(info,rule)));
}
function perkRuleId(p){
 if(p.ruleId)return p.ruleId;
 const i=sfLabels.indexOf(p.name);
 if(i>=0&&p.note.includes('Safari 2026'))return 'safari26:'+i;
 const rule=fixedRule(p);
 if(rule&&'openingUsed' in p)return fixedId(product(card(p.card)),rule);
}
function pendingTile(p){
 const rule=fixedRule(p);
 const titleText=rule?.alternative?'机场 / 高铁贵宾厅':p.name;
 const amount=rule?.alternative?'机场 '+p.total+' 次或高铁 '+rule.altTotal+' 次':cycles[p.cycle]+' '+p.total+' 次';
 return `<section class="panel perkTile">${title(esc(titleText),btn('编辑','perks',p.id),'gift')}
 <small>${esc(p.category)} · 待核对</small><p><strong class="amount">${amount}</strong></p>
 <p class="caption">${esc(p.note)}</p>
 <div class="spread"><span class="caption">未计入可用次数</span>${btn('核对余次','confirmQuota',p.id,'chip')}</div></section>`;
}
function confirmQuota(id){
 const p=get('perks',id),info=product(card(p.card)),annual=p.cycle==='year';
 const rule=fixedRule(p);
 const choice=rule?.alternative?combo('option','贵宾厅类型','0',[['0',p.name+' · '+p.total+' 次'],['1',rule.alternative+' · '+rule.altTotal+' 次']],true):'';
 const year=today().slice(0,4);
 const dates=annual?`<small class="wide">${year} 年配额 ${p.total} 次，每年 1 月 1 日重置。</small>`:
 field('start','实际发放日','','date',`max="${today()}"`)+field('expiry','银行显示的到期日','','date');
 const body=`<div class="fields"><small class="wide">${who(p)} · ${esc(p.note)}</small>${choice+dates}
 ${field('balance','当前剩余次数','','number',`min="0" max="${p.total}" placeholder="0 – ${p.total}"`,true)}
 <small class="wide">按银行显示的余额填写。差额计入期初已用次数，不产生虚构的使用日期。</small></div>`;
 modal(choice?'贵宾厅余次':esc(p.name),body,fd=>{
   const alt=fd.get('option')==='1',total=alt?rule.altTotal:p.total;
   const start=annual?year+'-01-01':fd.get('start'),end=annual?'':fd.get('expiry');
   save(next=>Object.assign(next.perks.find(x=>x.id===id),{name:alt?rule.alternative:p.name,total,start,end,openingUsed:total-Number(fd.get('balance'))}),'余次已核对');
 },'确认余次');
 const f=$('entry').elements;
 if(choice)f.option.onchange=()=>{
   const max=f.option.value==='1'?rule.altTotal:p.total;
   f.balance.max=max;f.balance.placeholder='0 – '+max;f.balance.value='';
 };
 if(!annual)f.start.onchange=()=>{
   if(!f.start.value)return;
   const d=new Date(f.start.value+'T12:00:00');d.setFullYear(d.getFullYear()+1);d.setDate(d.getDate()-1);
   f.expiry.min=f.start.value;f.expiry.value=iso(d);
 };
}
function showCatalog(id){
 const c=card(id),info=product(c);
 const fixed=info.fixed.map(r=>{
   const p=db.perks.find(x=>x.card===id&&matchesRule(x,r,fixedId(info,r)));
   const label=r.alternative?'机场 '+r.total+' 次或高铁 '+r.altTotal+' 次':r.name+' · '+r.total+' 次';
   const action=p?pending(p)?btn('核对余次','confirmQuota',p.id,'chip'):btn('查看记录','filterPerk',id):btn('添加','grantRule',id+'_f'+info.fixed.indexOf(r));
   return `<section><div class="spread"><b>${esc(label)}</b>${action}</div><small>${esc(r.note)}</small></section>`;
 }).join('');
 const rows=info.rules.map((r,i)=>`<section><div class="spread"><b>${esc(r.name)}</b>${r.category?btn('登记到账','grantRule',id+'_'+i,'chip'):''}</div><small>${esc(r.note)}</small></section>`).join('');
 const spent=sum(db.expenses.filter(x=>x.card===id&&x.day.startsWith(month())));
 modal(info.title+'权益',`<div class="safari"><div class="spread"><small>本地规则 · 2026-12-22 核对</small>
 <a href="${esc(info.source)}" target="_blank" rel="noopener noreferrer">银行原文${info===catalog.psbc?'（Word）':''} ${icon('next',14)}</a></div>
 <div class="ruleHint">${esc(info.intro)}<small>本月已记消费 ${money(spent)}，达标结果以银行为准。</small></div>${fixed+rows}</div>`);
}
function grantRule(key){
 const [id,index]=key.split('_'),info=product(card(id));
 if(index.startsWith('f')){
   const {name,category,total,note,cycle}=info.fixed[Number(index.slice(1))];
   const p={id:crypto.randomUUID(),card:id,ruleId:fixedId(info,info.fixed[Number(index.slice(1))]),name,category,total,note,cycle,start:'',end:'',openingUsed:null};
   return save(next=>next.perks.push(p),'已添加待核对权益',false,()=>confirmQuota(p.id));
 }
 const r=info.rules[Number(index)],postal=info===catalog.psbc;
 const body=`<div class="fields"><small class="wide">${esc(r.note)}</small>
 ${field('issued','实际领取日',today(),'date',`max="${today()}"`)}
 ${field('expiry','到期日（按银行显示）',postal?today().slice(0,4)+'-12-31':'','date')}
 <small class="wide">每笔登记 1 次，请确认已经领取。</small></div>`;
 modal(r.name,body,fd=>{
    const start=fd.get('issued'),end=fd.get('expiry'),year=start.slice(0,4);
    const same=db.perks.filter(x=>x.card===id&&x.name===r.name);
    if(r.cap&&same.some(x=>x.start.slice(0,7)===start.slice(0,7)))return $('err').textContent='本月已登记这项权益';
    const period=same.filter(x=>postal?x.start.startsWith(year):x.start>='2027-01-01'&&x.start<='2027-12-25');
    if(r.cap&&(postal||start>='2027-01-01'&&start<='2027-12-25')&&period.length>=r.cap)return $('err').textContent='本期已达到领取上限';
    if(postal&&end>year+'-12-31')return $('err').textContent='本年度接送权益在年末清零';
    save(next=>next.perks.push({id:crypto.randomUUID(),card:id,name:r.name,category:r.category,total:1,start,end,cycle:'once',note:r.note}),'到账权益已登记');
 },'确认已到账');
 const f=$('entry').elements;
 f.issued.onchange=()=>{f.expiry.min=f.issued.value;if(postal)f.expiry.value=f.issued.value.slice(0,4)+'-12-31'};
 f.issued.onchange();
}
let sfSession;
const sfLabels=['龙腾贵宾厅','龙腾接送机 / 站','航班延误险'];
function grantCount(id,i){
 return db.perks.filter(p=>p.card===id&&perkRuleId(p)==='safari26:'+i).length;
}
async function showSafari(id){
 const c=card(id);
 if(!c||!isSafari(c.bank,c.name))return;
 const request={id};
 sfSession=request;
 modal('浦发 Safari 权益','<p id="fetching">正在核对浦发官网活动细则…</p>');
 try{
 const r=await api(null,'/rules/safari');
 if(sfSession!==request||!pop.open||!$('fetching'))return;
 request.rules=r;
 const status=r.status==='online'?`已读取浦发官网 · ${r.date}`:
 (r.status==='changed'?'官网内容有变化，请核对原文。':'当前无法连接官网。')+`以下为 ${r.date} 的本地规则`;
 const hist=today()>'2026-12-31';
 const actual=db.expenses.filter(x=>x.card===id&&x.day.startsWith(month())&&x.amount>1).length;
 const item=(i,t,desc)=>{
   const n=grantCount(id,i);
   const disabled=r.status==='changed'||(i===1&&n>=r.cap)||(i===2&&n>0);
   const button=disabled?`<small>${r.status==='changed'?'请核对':'已登记'}</small>`:btn(i===2?'登记保障':'登记到账','sfGrant',String(i),'chip');
   return `<section><div class="spread"><b>${t}</b>${button}</div><small>${desc}</small>${n?`<small>已登记 ${n} ${i===2?'个保障期':'点'}</small>`:''}</section>`;
 };
 const body=`<div class="safari"><div class="spread"><small>${esc(cardText(c))} · 主卡</small><a href="${esc(r.source)}" target="_blank" rel="noopener noreferrer">浦发官方细则 ${icon('next',14)}</a></div>
 <small class="${r.status==='online'?'':'bad'}">${esc(status)}</small>
 <div class="ruleHint">${hist?'2026 年活动已结束，仅供补登。':`本月已记 ${actual} 笔超过 0.01 元的消费`}<small>仅供对照。退款、分期等不计，银行按实际入账核定。以下前三项为 2026 年活动。</small></div>
 ${item(0,'机场及高铁贵宾厅',`每月合格消费 ${r.lounge} 笔，次月月底前发 1 点。每月上限 1 点，发放后一年内有效，每人次扣 1 点。`)}
 ${item(1,'境内接送机 / 站',`缴纳主卡年费后，从次月起每月合格消费 ${r.ride} 笔，达标次月底前发 1 点。活动最多 ${r.cap} 点，发放后一年内有效。舒适型扣 1 点，商务型扣 2 点。`)}
 ${item(2,'航班延误险',`正常缴年费并完成 1 笔合格消费，达标次月 15 日起连续保障 6 个月。分两个 3 个月的保障期，每期最多赔 1 次，上限 ${r.insured} 元。免年费客户不参加。`)}
 <section><b>境外消费返现 1%</b><small>2026-02-01 至 2027-01-31。限指定 37 开头的祥运版，需报名，按合格境外线下消费计算。每卡每月最高 ${r.monthly} 元，活动累计最高 ${r.campaign} 元。第三方支付不计。</small></section>
 <small>公开规则无法查询个人余额。请按龙腾或浦大喜奔实际发放结果登记。</small></div>`;
 modal('浦发 Safari 权益',body);
 }catch(e){if($('fetching'))$('fetching').textContent='暂时无法读取，请稍后重试。'}
}
function showGrant(i){
 const {id,rules:r}=sfSession,c=card(id),insurance=i===2;
 const t=insurance?'保障起始日':'实际发放日';
 const d=insurance?at(month(),15,new Date().getDate()<15?-1:0):today();
 const last=insurance?'2027-01-15':'2027-01-31';
 const first=insurance?'2026-02-15':'2026-02-01';
 const day=d>last?last:d;
 const body=`<div class="fields"><small class="wide">${esc(cardText(c))} · Safari 2026</small>
 ${field('issued',t,day,'date',`min="${first}" max="${today()<last?today():last}"`,true)}
 ${insurance?'<small class="wide" id="windows"></small>':field('expiry','到期日（按龙腾显示调整）','','date','',true)}
 <small class="wide">${insurance?'按实际保单一次登记两段保障期。':'按每次发放 1 点登记。同一权益每个发放月仅登记一次。'}</small></div>`;
 modal(sfLabels[i],body,fd=>{
    const start=fd.get('issued');
    if(insurance&&!start.endsWith('-15'))return $('err').textContent='请填写保单起始月份的 15 日';
    const existing=db.perks.filter(p=>p.card===id&&perkRuleId(p)==='safari26:'+i);
    if(existing.some(p=>insurance||p.start.slice(0,7)===start.slice(0,7)))return $('err').textContent='该期已登记，请在权益列表查看';
    if(i===1&&existing.length>=r.cap)return $('err').textContent='已达到接送活动上限';
    const grant=(start,end,memo)=>({id:crypto.randomUUID(),card:id,ruleId:'safari26:'+i,name:sfLabels[i],category:insurance?'保险':'出行',start,end,total:1,cycle:'once',note:'Safari 2026 · '+memo});
    const list=insurance?[grant(start,at(start.slice(0,7),14,3),'第一期 · 获赔后扣减'),grant(at(start.slice(0,7),15,3),at(start.slice(0,7),14,6),'第二期 · 获赔后扣减')]:
       [grant(start,fd.get('expiry'),i===0?'每人次 1 点':'舒适型 1 点，商务型需扣两笔各 1 点')];
    save(next=>next.perks.push(...list),insurance?'已登记两期航延险':'已登记 1 点，可在权益管理中查看');
 },insurance?'确认已获保障':'确认已到账');
 const f=$('entry').elements;
 f.issued.oninput=()=>{
   const s=f.issued.value;
   if(!s)return;
   if(insurance){
      const m=s.slice(0,7);
      $('windows').textContent=`第一期 ${at(m,15)} 至 ${at(m,14,3)}　第二期 ${at(m,15,3)} 至 ${at(m,14,6)}`;
   }else{
      const end=new Date(s+'T12:00:00');end.setFullYear(end.getFullYear()+1);end.setDate(end.getDate()-1);
      f.expiry.value=iso(end);f.expiry.min=s;
   }
 };
 f.issued.oninput();
}

