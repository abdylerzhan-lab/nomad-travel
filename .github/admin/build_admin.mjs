// Собирает /admin/ для nomad-travel.tours: страница с паролем + зашифрованные данные.
// node build_admin.mjs <папка сайта> [файл пароля]
// Пароль по умолчанию: ~/.config/nomad-admin/key.env, строка NOMAD_ADMIN_PASSWORD=... На экран не выводится.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'

const ITER = 1_000_000
const here = dirname(fileURLToPath(import.meta.url))
const site = process.argv[2]
const keyFile = process.argv[3] || join(homedir(), '.config', 'nomad-admin', 'key.env')
if (!site || !existsSync(site)) throw Error('Укажи папку сайта')
if (!process.env.NOMAD_ADMIN_PASSWORD && !existsSync(keyFile)) { console.error('НЕТ ПАРОЛЯ: сначала сохранить его'); process.exit(2) }

const env = process.env.NOMAD_ADMIN_PASSWORD
const line = (env ? 'NOMAD_ADMIN_PASSWORD=' + env : readFileSync(keyFile, 'utf8')).replace(/^\uFEFF/, '').split(/\r?\n/).find(l => /^\s*NOMAD_ADMIN_PASSWORD\s*=/.test(l)) || ''
const pass = line.replace(/^[^=]*=\s*/, '').trim().replace(/^(["'])(.*)\1$/, '$2').normalize('NFC')
if (pass.length < 14) { console.error('ПАРОЛЬ КОРОЧЕ 14 ЗНАКОВ'); process.exit(3) }

const S = crypto.subtle
const b64 = b => Buffer.from(b).toString('base64')
const un = s => Buffer.from(s, 'base64')
const makeKey = async salt => S.deriveKey(
  { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER },
  await S.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']),
  { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])

const out = join(site, 'admin')
const file = join(out, 'data.enc.json')
mkdirSync(out, { recursive: true })

// Соль та же, пока пароль тот же: тогда запомненный на телефоне вход продолжает работать.
let salt, key
if (existsSync(file)) {
  const o = JSON.parse(readFileSync(file, 'utf8'))
  if (o.iter === ITER) {
    key = await makeKey(un(o.salt))
    try { await S.decrypt({ name: 'AES-GCM', iv: un(o.iv) }, key, un(o.ct)); salt = un(o.salt) } catch {}
  }
}
if (!salt) { salt = crypto.getRandomValues(new Uint8Array(16)); key = await makeKey(salt) }

const data = readFileSync(join(here, 'data.json'), 'utf8')
JSON.parse(data)
const iv = crypto.getRandomValues(new Uint8Array(12))
const ct = await S.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(data))
writeFileSync(file, JSON.stringify({ iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) }))

let h = readFileSync(join(here, 'index.html'), 'utf8').replace(/\r\n/g, '\n')
const rep = (a, b) => {
  if (h.split(a).length !== 2) throw Error('Не нашла место: ' + a.slice(0, 40))
  h = h.replace(a, () => b)
}
rep(/<meta name="claude:search"[^>]*>/.exec(h)[0], '<meta name="robots" content="noindex,nofollow">')
rep('</style>', `#gate{position:fixed;inset:0;z-index:9;background:var(--top);color:#fff;display:grid;place-items:center;padding:16px}#gate[hidden]{display:none}
#gate form{width:min(100%,360px);display:grid;gap:14px}#gate h1{margin:0;font-size:28px}#gate label{display:grid;gap:6px}
#gate #gp{font:16px Manrope,sans-serif;min-height:48px;width:100%;padding:0 14px;border:0;border-radius:12px;background:#fff;color:#0e1e2b}
#gate button{font:700 16px Manrope,sans-serif;min-height:48px;border:0;border-radius:24px;background:#ffe27a;color:#0e1e2b;cursor:pointer}
#gate label.c{display:flex;align-items:center;gap:10px;min-height:44px}#gate label.c input{width:22px;height:22px}#ge{margin:0;min-height:24px}body.lock{overflow:hidden}
</style>`)
rep('<header class="band">', `<div id="gate" hidden><form><h1>Nomad Travel</h1><label>Пароль<input id="gp" type="password" autocomplete="current-password" required></label><label class="c"><input id="gs" type="checkbox" onchange="gp.type=this.checked?'text':'password'">Показать пароль</label><label class="c"><input id="gr" type="checkbox" checked>Запомнить на этом устройстве</label><button>Войти</button><p id="ge" role="alert"></p></form></div>
<header class="band">`)
rep(`fetch('data.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw 0;return r.json()})`, 'gate()')
rep('{\nconst $=i=>', `{
const gate=async()=>{
 const g=document.getElementById('gate'),f=g.querySelector('form'),msg=document.getElementById('ge'),S=crypto.subtle,un=s=>Uint8Array.from(atob(s),c=>c.charCodeAt());
 const idb=(m,fn)=>new Promise((ok,no)=>{const o=indexedDB.open('nomad-admin',1);o.onupgradeneeded=()=>o.result.createObjectStore('k');o.onerror=()=>no(o.error);o.onsuccess=()=>{const q=fn(o.result.transaction('k',m).objectStore('k'));q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)}});
 const r=await fetch('data.enc.json',{cache:'no-store'});if(!r.ok)throw 0;const o=await r.json();
 const unlock=async k=>JSON.parse(new TextDecoder().decode(await S.decrypt({name:'AES-GCM',iv:un(o.iv)},k,un(o.ct))));
 try{const s=await idb('readonly',t=>t.get('key'));if(s&&s.salt===o.salt)return await unlock(s.key)}catch{}
 g.hidden=false;document.body.classList.add('lock');document.getElementById('gp').focus();
 return new Promise(done=>{f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('button'),i=document.getElementById('gp');b.disabled=true;msg.textContent='Проверяю…';
  try{const k=await S.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:un(o.salt),iterations:o.iter},await S.importKey('raw',new TextEncoder().encode(i.value.trim().normalize('NFC')),'PBKDF2',false,['deriveKey']),{name:'AES-GCM',length:256},false,['decrypt']);
   const d=await unlock(k);if(document.getElementById('gr').checked)try{await idb('readwrite',t=>t.put({salt:o.salt,key:k},'key'))}catch{}
   i.value='';g.hidden=true;document.body.classList.remove('lock');done(d)}
  catch{msg.textContent='Пароль не подошёл';i.select()}b.disabled=false}})};
const $=i=>`)
writeFileSync(join(out, 'index.html'), h)
console.log('ОК: admin/index.html и admin/data.enc.json')
