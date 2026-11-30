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
canvas{display:block;width:100%;height:auto;margin:0 auto 16px;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.18)}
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
async function pagina(n){const c=document.createElement('canvas');m.appendChild(c);
 const r=await fetch('/p/'+C.token+'/pg/'+n+'?s='+C.sessao,{cache:'no-store',credentials:'same-origin'});
 if(!r.ok){location.reload();return}
 const bmp=await createImageBitmap(await r.blob());c.width=bmp.width;c.height=bmp.height;c.getContext('2d').drawImage(bmp,0,0);bmp.close&&bmp.close();}
(async()=>{for(let i=1;i<=C.paginas;i++){await pagina(i)}})();
setInterval(()=>{if(!document.hidden){fetch('/p/'+C.token+'/ping?s='+C.sessao,{method:'POST',cache:'no-store'}).then(r=>{if(r.status===410)location.reload()}).catch(()=>{})}},20000);
})();
</script></body></html>`;
}
