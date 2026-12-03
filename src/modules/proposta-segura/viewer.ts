// v3.204.0 — Proposta Segura: página do cliente (canvas + marca d'água, sem download/impressão) e página de indisponível.
import type { LinkRow, StatusLink } from "./service";

const esc = (s: string) => s.replace(/[<>&"']/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" }[c]!));
const fmt = (d: Date) => new Date(d).toLocaleString("pt-BR", { timeZone: "America/Fortaleza", dateStyle: "short", timeStyle: "short" });

const BASE_CSS = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#e9ece9;font-family:Georgia,"Times New Roman",serif;color:#1d2a22;
  -webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
header{position:sticky;top:0;z-index:5;background:#0C3320;color:#fff;border-bottom:3px solid #C9A84C;
  display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px;flex-wrap:wrap}
header b{color:#C9A84C;letter-spacing:.5px}
.tempo{font:600 14px system-ui,sans-serif;background:#C9A84C;color:#0C3320;padding:6px 12px;border-radius:20px;white-space:nowrap}
main{max-width:980px;margin:18px auto;padding:0 10px}
canvas{display:block;width:100%;height:auto;background:#fff}
.pg{position:relative;margin:0 auto 16px;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.18);aspect-ratio:1/1.414;
  display:flex;align-items:center;justify-content:center}
.pg.ok{aspect-ratio:auto;display:block}
.pg .st{font:600 15px system-ui,sans-serif;color:#6b7a70;text-align:center;padding:20px;line-height:1.5}
.pg .st.erro{color:#a33}
.pg .gira{width:28px;height:28px;border:3px solid #dfe6e1;border-top-color:#0C3320;border-radius:50%;margin:0 auto 10px;animation:g 1s linear infinite}
@keyframes g{to{transform:rotate(360deg)}}
#cont{position:fixed;right:12px;bottom:12px;z-index:6;background:#0C3320;color:#fff;border:2px solid #C9A84C;border-radius:20px;
  font:600 13px system-ui,sans-serif;padding:6px 12px;box-shadow:0 2px 8px rgba(0,0,0,.25)}
#rede{position:fixed;left:50%;transform:translateX(-50%);bottom:56px;z-index:6;background:#fff3cd;color:#664d03;border:1px solid #e0c36b;
  border-radius:8px;font:600 13px system-ui,sans-serif;padding:8px 14px;display:none;max-width:92vw;text-align:center}
.aviso{font:13px system-ui,sans-serif;text-align:center;color:#555;margin:6px 0 30px}
.card{max-width:560px;margin:12vh auto;background:#fff;border-top:6px solid #0C3320;padding:34px 30px;text-align:center;
  box-shadow:0 4px 20px rgba(0,0,0,.12)}
.card h1{color:#0C3320;font-size:22px;margin-bottom:12px}
.card p{font:15px/1.6 system-ui,sans-serif;color:#333;margin-bottom:14px}
.btn{display:inline-block;background:#0C3320;color:#fff;text-decoration:none;padding:12px 22px;border-radius:6px;
  font:600 15px system-ui,sans-serif;border:2px solid #C9A84C}
#veu{position:fixed;inset:0;background:#0C3320;color:#C9A84C;display:none;align-items:center;justify-content:center;
  font:600 18px system-ui,sans-serif;z-index:50;text-align:center;padding:20px}
@media print{body *{display:none!important} body:after{content:"Impressão não autorizada — documento de visualização controlada Romatec.";display:block;padding:40px;font-size:18px}}`;

const HEAD = (titulo: string) => `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive">
<title>${esc(titulo)} — Romatec</title><style>${BASE_CSS}</style></head>`;

export function paginaIndisponivel(status: StatusLink | "invalido", whatsapp: string, codigo?: string): string {
  const msg: Record<string, string> = {
    expirado: "O prazo de visualização desta proposta terminou.",
    revogado: "Esta proposta foi retirada pelo emissor.",
    esgotado: "O limite de visualizações desta proposta foi atingido.",
    invalido: "Link inválido.",
    ativo: "",
  };
  const texto = encodeURIComponent(`Olá, Romatec! Gostaria de solicitar a reabertura da proposta${codigo ? " " + codigo : ""}.`);
  return `${HEAD("Proposta indisponível")}<body><div class="card">
<h1>Proposta indisponível</h1><p>${msg[status]}</p>
<p>Para receber novo acesso ou condições atualizadas, fale com a Romatec Consultoria Total.</p>
<a class="btn" href="https://wa.me/${whatsapp}?text=${texto}">Solicitar pelo WhatsApp</a></div></body></html>`;
}

export function paginaViewer(l: LinkRow, token: string, sessao: string, whatsapp: string): string {
  const cfg = JSON.stringify({ token, sessao, paginas: l.total_paginas, expira: new Date(l.expira_em).getTime() });
  return `${HEAD(l.titulo)}<body oncontextmenu="return false">
<header><div><b>ROMATEC CONSULTORIA TOTAL</b><br><span style="font-size:14px">${esc(l.codigo)} — ${esc(l.titulo)}</span></div>
<div class="tempo" id="tempo">—</div></header>
<main id="m"></main>
<p class="aviso">Visualização exclusiva de <b>${esc(l.cliente_nome)}</b> · disponível até ${fmt(l.expira_em)} ·
impressão, cópia e download desabilitados · <a href="https://wa.me/${whatsapp}">fale com a Romatec</a></p>
<div id="cont">Página 1 de ${l.total_paginas}</div><div id="rede"></div>
<div id="veu">Visualização pausada.<br>Volte para esta janela para continuar.</div>
<script>
(()=>{const C=${cfg};const m=document.getElementById('m'),veu=document.getElementById('veu'),t=document.getElementById('tempo');
const bloq=e=>{e.preventDefault();e.stopPropagation();return false};
['copy','cut','paste','dragstart','selectstart','contextmenu','beforeprint'].forEach(ev=>document.addEventListener(ev,bloq,true));
document.addEventListener('keydown',e=>{const k=(e.key||'').toLowerCase();
 if((e.ctrlKey||e.metaKey)&&['p','s','c','a','u','x'].includes(k)||k==='printscreen'||k==='f12'||((e.ctrlKey||e.metaKey)&&e.shiftKey&&['i','j','c','s'].includes(k))){
  if(k==='printscreen'){try{navigator.clipboard.writeText('')}catch(_){}}bloq(e);}},true);
const esconder=v=>{veu.style.display=v?'flex':'none'};
window.addEventListener('blur',()=>esconder(true));window.addEventListener('focus',()=>esconder(false));
document.addEventListener('visibilitychange',()=>esconder(document.hidden));
function relogio(){const r=C.expira-Date.now();if(r<=0){location.reload();return}
 const d=Math.floor(r/864e5),h=Math.floor(r%864e5/36e5),mi=Math.floor(r%36e5/6e4),s=Math.floor(r%6e4/1e3);
 t.textContent='Disponível por '+(d?d+'d ':'')+String(h).padStart(2,'0')+'h '+String(mi).padStart(2,'0')+'min '+String(s).padStart(2,'0')+'s'}
relogio();setInterval(relogio,1000);
// v3.210.2: as N páginas aparecem na hora (espaço reservado "Carregando página X de N"), carregam 2 por vez
// e, se a internet cair, tentam de novo sozinhas — sem recarregar o link (recarregar contaria nova abertura).
const rede=document.getElementById('rede'),cont=document.getElementById('cont');
const aviso=v=>{rede.textContent=v||'';rede.style.display=v?'block':'none'};
const caixas=[];
for(let i=1;i<=C.paginas;i++){const d=document.createElement('div');d.className='pg';d.dataset.n=i;
 d.innerHTML='<div class="st"><div class="gira"></div>Carregando página '+i+' de '+C.paginas+'…</div>';m.appendChild(d);caixas.push(d)}
const espera=ms=>new Promise(r=>setTimeout(r,ms));
const online=()=>navigator.onLine!==false?Promise.resolve():(aviso('Sem internet — a proposta continua carregando sozinha quando a conexão voltar.'),new Promise(r=>window.addEventListener('online',()=>{aviso('');r()},{once:true})));
let falhando=0;
async function pagina(n){const d=caixas[n-1];let caiu=false;
 for(let t=0;;t++){
  await online();
  try{
   const r=await fetch('/p/'+C.token+'/pg/'+n+'?s='+C.sessao,{cache:'no-store',credentials:'same-origin'});
   if(r.status===410){location.reload();return}
   if(r.status===404||r.status===403){d.innerHTML='<div class="st erro">Página '+n+' indisponível.</div>';break}
   if(!r.ok)throw new Error('HTTP '+r.status);
   const bmp=await createImageBitmap(await r.blob());
   const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;c.getContext('2d').drawImage(bmp,0,0);bmp.close&&bmp.close();
   d.innerHTML='';d.appendChild(c);d.classList.add('ok');break;
  }catch(e){
   if(!caiu){caiu=true;falhando++}
   aviso(navigator.onLine===false?'Sem internet — a proposta continua carregando sozinha quando a conexão voltar.':'Conexão lenta — tentando de novo…');
   d.innerHTML='<div class="st"><div class="gira"></div>Conexão lenta — tentando de novo a página '+n+'…</div>';
   await espera(Math.min(15,2**Math.min(t,4))*1000);
  }
 }
 if(caiu&&--falhando===0)aviso('');}
(async()=>{let prox=1;const fila=async()=>{while(prox<=C.paginas){await pagina(prox++)}};await Promise.all([fila(),fila()])})();
// contador "Página X de N" pela página mais visível na tela
const vis=new Map();
const io=new IntersectionObserver(es=>{es.forEach(e=>vis.set(+e.target.dataset.n,e.intersectionRatio));
 let melhor=1,r=-1;vis.forEach((v,k)=>{if(v>r){r=v;melhor=k}});cont.textContent='Página '+melhor+' de '+C.paginas},{threshold:[0,.25,.5,.75,1]});
caixas.forEach(x=>io.observe(x));
setInterval(()=>{if(!document.hidden){fetch('/p/'+C.token+'/ping?s='+C.sessao,{method:'POST',cache:'no-store'}).then(r=>{if(r.status===410)location.reload()}).catch(()=>{})}},20000);
})();
</script></body></html>`;
}

/** v3.210.3: robôs de prévia de link (WhatsApp, Facebook, Telegram…) — não contam abertura nem disparam aviso. */
export function ehRoboDePrevia(ua: string | null | undefined): boolean {
  return /whatsapp|facebookexternalhit|facebookcatalog|meta-externalagent|telegrambot|twitterbot|slackbot|discordbot|linkedinbot|skypeuripreview|googlebot|bingbot|applebot|embedly|pinterest|vkshare|redditbot|preview/i.test(String(ua || ''));
}

/** v3.210.3: página só com título/descrição para a prévia do link na conversa — não mostra a proposta. */
export function paginaPrevia(l: Pick<LinkRow, "codigo" | "titulo" | "expira_em">): string {
  const t = esc(`Proposta ${l.codigo} — Romatec Consultoria Total`);
  const d = esc(`${l.titulo}. Visualização segura, disponível até ${fmt(l.expira_em)}. Toque para abrir.`);
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow,noarchive">
<title>${t}</title><meta name="description" content="${d}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Romatec Consultoria Total">
<meta property="og:title" content="${t}"><meta property="og:description" content="${d}"></head><body><p>${t}</p></body></html>`;
}
