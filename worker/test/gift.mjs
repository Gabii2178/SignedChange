import { Miniflare } from 'miniflare';
import { createHmac, createHash } from 'node:crypto';
const S='test-secret-123';
const mf = new Miniflare({ scriptPath: 'dist/worker.js', modules: true, kvNamespaces: ['PAYMENTS'], durableObjects:{GIFT_LOCK:'GiftLock'},
  bindings: { SITE_ORIGIN:'https://signedchange-app.surge.sh', RECEIVER_EMAIL:'termschange@gmail.com', PRICE:'49.00', CURRENCY:'USD', PAYPAL_VERIFY_URL:'http://127.0.0.1:1/', TOKEN_SECRET:S } });
const kv = await mf.getKVNamespace('PAYMENTS');
const res=[]; const t=(n,ok,d='')=>{res.push(!!ok);console.log((ok?'PASS ':'FAIL ')+n+(d?' ('+d+')':''))};
const key = c => 'gift:'+createHash('sha256').update('gift-v1:'+c).digest('hex');
const code='SCGABCDEFGHJKLMNPQRSTUVWXYZ2';
await kv.put(key(code), JSON.stringify({status:'unused'}));
const red = c => mf.dispatchFetch('http://w/redeem',{method:'POST',headers:{Origin:'https://signedchange-app.surge.sh','Content-Type':'application/json'},body:JSON.stringify({code:c})});
const [a,b] = await Promise.all([red('scg-abcd-efgh-jklm-npqr-stuv-wxyz2'), red(code)]);
const ja=await a.json(), jb=await b.json(); t('two simultaneous redeems of one code: exactly one succeeds', [a.status,b.status].sort().join()==='200,403', a.status+'/'+b.status);
const tok = ja.token||jb.token;
{ const st=(await mf.dispatchFetch('http://w/check?token='+encodeURIComponent(tok))).status; t('the issued token checks as valid', !!tok && st===200, String(st)); }
{ const st=(await red(code)).status; t('the used code cannot be redeemed again', st===403, String(st)); }
{ const rec=JSON.parse(await kv.get(key(code))); t('the stored code is marked used with a redeemed time', rec.status==='used' && !!rec.redeemedAt && !!rec.tid); }
{ const st=(await mf.dispatchFetch('http://w/verify?tx='+code+'&email=termschange@gmail.com')).status; t('the payment verify path cannot redeem a gift code', st!==200, String(st)); }
await kv.put(key(code), JSON.stringify({...JSON.parse(await kv.get(key(code))),revoked:true}));
{ const st=(await mf.dispatchFetch('http://w/check?token='+encodeURIComponent(tok))).status; t('a revoked code makes its token invalid', st===403, String(st)); }
await mf.dispose();
console.log(res.filter(Boolean).length+'/'+res.length+' passed');
process.exit(res.every(Boolean)?0:1);
