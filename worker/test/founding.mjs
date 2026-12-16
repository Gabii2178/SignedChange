import { Miniflare } from 'miniflare';
import http from 'node:http';
const subs = {}; const cancelled = [];
const mock = http.createServer((q, r) => { let b=''; q.on('data',c=>b+=c); q.on('end',()=>{ r.setHeader('Content-Type','application/json');
  if (q.url==='/v1/oauth2/token') return r.end(JSON.stringify({access_token:'AT',expires_in:3000}));
  if (q.headers.authorization!=='Bearer AT') { r.statusCode=401; return r.end('{}'); }
  const m = /^\/v1\/billing\/subscriptions\/([^/]+)(\/cancel)?$/.exec(q.url);
  if (m && m[2] && q.method==='POST') { cancelled.push(m[1]); if (subs[m[1]]) subs[m[1]].status='CANCELLED'; r.statusCode=204; return r.end(); }
  if (m) { const s=subs[m[1]]; if(!s){r.statusCode=404;return r.end('{}')} return r.end(JSON.stringify(s)); }
  if (q.url==='/v1/notifications/verify-webhook-signature') return r.end(JSON.stringify({verification_status:'SUCCESS'}));
  r.statusCode=404; r.end('{}'); }); }).listen(8798);
const O='https://signedchange.com';
const base={ SITE_ORIGIN:O, RECEIVER_EMAIL:'termschange@gmail.com', SUB_PRICE:'5.00', YEAR_PRICE:'49.00', CURRENCY:'USD', PAYPAL_VERIFY_URL:'http://127.0.0.1:8798/x', TOKEN_SECRET:'t', SUB_PLAN_ID:'P-MONTH', SUB_PLAN_ID_YEARLY:'P-YEAR', PAYPAL_API:'http://127.0.0.1:8798', PAYPAL_CLIENT_ID:'cid', PAYPAL_CLIENT_SECRET:'csec', PAYPAL_WEBHOOK_ID:'WH' };
const mk=b=>new Miniflare({ scriptPath:'dist/worker.js', modules:true, kvNamespaces:['PAYMENTS'], durableObjects:{GIFT_LOCK:'GiftLock'}, bindings:b });
const res=[]; const t=(n,ok)=>{res.push(!!ok);console.log((ok?'PASS ':'FAIL ')+n)};
let ip=0; const R=(mf,p,o={})=>mf.dispatchFetch('http://w'+p,{...o,headers:{Origin:O,'Content-Type':'application/json','CF-Connecting-IP':'8.8.'+(ip>>8&255)+'.'+(ip++&255),...(o.headers||{})}});
const J=async r=>{try{return await r.json()}catch{return{}}};
const A=a=>({Authorization:'Bearer '+a.id+'.'+a.key});
const claim=(mf,a,id)=>R(mf,'/account/paypal-sub',{method:'POST',headers:A(a),body:JSON.stringify({subscriptionID:id})});
const me=async(mf,a)=>J(await R(mf,'/account/me',{headers:A(a)}));
const nb=new Date(Date.now()+31*864e5).toISOString();
const newAcct=async mf=>J(await R(mf,'/account/new',{method:'POST',headers:{'CF-Connecting-IP':'7.7.'+(ip>>8&255)+'.'+(ip++&255)}}));
let n=0; const fsub=(a,email,plan='P-FOUND')=>{const id='I-F'+String(++n).padStart(9,'0');subs[id]={id,status:'ACTIVE',plan_id:plan,custom_id:a.id,subscriber:{email_address:email},billing_info:{next_billing_time:nb}};return id};

// 1) offer off when not configured: nothing changes
let mf=mk({...base}); let s=await J(await R(mf,'/founding'));
t('no FOUNDING_PLAN_ID -> closed', s.ok && s.open===false && s.left===0);
let a=await newAcct(mf); let id=fsub(a,'x@y.z');
let r=await claim(mf,a,id); t('founding plan not accepted when not configured', r.status===403 && !(await me(mf,a)).pro);
await mf.dispose();

// 2) configured, cap 3
mf=mk({...base,FOUNDING_PLAN_ID:'P-FOUND',FOUNDING_CAP:'3'});
s=await J(await R(mf,'/founding')); t('status open 3/3', s.open && s.left===3 && s.cap===3 && s.plan==='P-FOUND');
const accts=[]; for(let i=0;i<5;i++) accts.push(await newAcct(mf));
id=fsub(accts[0],'one@x.com'); r=await claim(mf,accts[0],id); let j=await J(r);
t('first founding sub grants Pro monthly', r.status===200 && j.pro && j.pro.plan==='monthly');
t('Pro lasts ~ trial + buffer, not more than 40 days', j.pro && Date.parse(j.pro.until) > Date.now()+30*864e5 && Date.parse(j.pro.until) < Date.now()+40*864e5);
r=await claim(mf,accts[0],id); t('re-claim same sub is idempotent', r.status===200);
s=await J(await R(mf,'/founding')); t('left decreases to 2', s.left===2);
// same account, second founding sub -> refused + cancelled
const id2=fsub(accts[0],'one@x.com'); r=await claim(mf,accts[0],id2); j=await J(r);
t('same account second founding sub refused', r.status===409 && j.founding && /already used/.test(j.error));
t('refused sub cancelled at PayPal', cancelled.includes(id2));
t('first sub still gives Pro', !!(await me(mf,accts[0])).pro);
// same PayPal payer, new account -> refused
const id3=fsub(accts[1],'ONE@x.com'); r=await claim(mf,accts[1],id3); j=await J(r);
t('same PayPal payer on another account refused', r.status===409 && /PayPal account/.test(j.error) && cancelled.includes(id3) && !(await me(mf,accts[1])).pro);
// fill remaining
r=await claim(mf,accts[2],fsub(accts[2],'two@x.com')); t('2nd spot', r.status===200);
r=await claim(mf,accts[3],fsub(accts[3],'three@x.com')); t('3rd spot', r.status===200);
s=await J(await R(mf,'/founding')); t('now closed, 0 left', s.open===false && s.left===0);
const id5=fsub(accts[4],'four@x.com'); r=await claim(mf,accts[4],id5); j=await J(r);
t('4th founding sub refused (cap) and cancelled', r.status===409 && /taken/.test(j.error) && cancelled.includes(id5) && !(await me(mf,accts[4])).pro);
r=await claim(mf,accts[4],id5); t('refused sub stays refused on retry', (r.status===409||r.status===402) && !(await me(mf,accts[4])).pro);
// normal monthly still fine after cap
const idm='I-MONTH00001'; subs[idm]={id:idm,status:'ACTIVE',plan_id:'P-MONTH',custom_id:accts[4].id,billing_info:{next_billing_time:nb}};
r=await claim(mf,accts[4],idm); j=await J(r); t('normal $5 monthly still works when founding is full', r.status===200 && j.pro.plan==='monthly');
// webhook path cannot bypass cap
const extra=await newAcct(mf); const idw=fsub(extra,'five@x.com');
r=await R(mf,'/paypal-webhook',{method:'POST',body:JSON.stringify({id:'WH-1',event_type:'BILLING.SUBSCRIPTION.ACTIVATED',resource:{id:idw}})});
t('webhook: over-cap founding sub gives no Pro', r.status===200 && !(await me(mf,extra)).pro && cancelled.includes(idw));
// webhook path for unknown account consumes no spot
await mf.dispose();
mf=mk({...base,FOUNDING_PLAN_ID:'P-FOUND',FOUNDING_CAP:'2'});
const ghost={id:'GhostAccount000000000000',key:'x'}; const idg=fsub(ghost,'g@x.com');
r=await R(mf,'/paypal-webhook',{method:'POST',body:JSON.stringify({id:'WH-2',event_type:'BILLING.SUBSCRIPTION.ACTIVATED',resource:{id:idg}})});
s=await J(await R(mf,'/founding')); t('sub for non-existent account consumes no spot', s.left===2);
// concurrency: 5 parallel claims for cap 2 -> exactly 2 win
const many=[]; for(let i=0;i<5;i++) many.push(await newAcct(mf));
const rs=await Promise.all(many.map((x,i)=>claim(mf,x,fsub(x,'p'+i+'@x.com'))));
t('parallel claims never exceed cap', rs.filter(x=>x.status===200).length===2 && rs.filter(x=>x.status===409).length===3);
// malformed input
r=await claim(mf,many[0],'<script>alert(1)<\/script>'); t('malformed id -> 400', r.status===400);
r=await R(mf,'/founding?x=<script>'); t('status ignores junk query', r.status===200);
await mf.dispose(); mock.close();
const fails=res.filter(x=>!x).length; console.log(fails?fails+' FAILED':'ALL '+res.length+' PASSED'); process.exit(fails?1:0);
