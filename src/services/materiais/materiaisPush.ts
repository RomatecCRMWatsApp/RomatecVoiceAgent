// v3.225.0 — Avisos no celular (Web Push) do Portal de Materiais.
// Chaves VAPID nas variáveis do Railway: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...).
// Sem as chaves o push fica desligado e nada quebra: o WhatsApp e o aviso com som dentro do app continuam.
import webpush from 'web-push';
import type { RowDataPacket } from 'mysql2/promise';
import pool from '../../database/connection';

let configurado: boolean | null = null;
export function chavePublicaVapid(): string | null { return process.env.VAPID_PUBLIC_KEY?.trim() || null; }
export function pushConfigurado(): boolean {
  if (configurado !== null) return configurado;
  const pub = chavePublicaVapid(); const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!pub || !priv) { configurado = false; return false; }
  try {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT?.trim() || 'mailto:contato@consultoriaromatec.com.br', pub, priv);
    configurado = true;
  } catch (e) { console.warn('[materiais-push] chaves VAPID inválidas:', (e as Error).message); configurado = false; }
  return configurado;
}

export interface InscricaoPush { endpoint: string; keys: { p256dh: string; auth: string } }
export function lerInscricao(v: unknown): InscricaoPush | null {
  const o = v as Partial<InscricaoPush> | null;
  const ep = String(o?.endpoint ?? '');
  if (!/^https:\/\/[^\s]{10,1000}$/.test(ep) || !o?.keys?.p256dh || !o?.keys?.auth) return null;
  return { endpoint: ep, keys: { p256dh: String(o.keys.p256dh).slice(0, 200), auth: String(o.keys.auth).slice(0, 100) } };
}
export async function inscrever(participanteId: number, s: InscricaoPush, agente: string | null): Promise<void> {
  await pool.execute(
    `INSERT INTO obra_push_inscricoes (participante_id, endpoint, p256dh, auth, agente) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE participante_id = VALUES(participante_id), p256dh = VALUES(p256dh), auth = VALUES(auth), agente = VALUES(agente), atualizado_em = NOW()`,
    [participanteId, s.endpoint, s.keys.p256dh, s.keys.auth, agente ? agente.slice(0, 250) : null]);
}
export async function cancelar(endpoint: string): Promise<void> { await pool.execute('DELETE FROM obra_push_inscricoes WHERE endpoint = ?', [endpoint]); }

export interface AvisoPush { titulo: string; corpo: string; url?: string; tag?: string }
/** Manda o aviso para todos os aparelhos da pessoa. Nunca lança erro (aviso é complementar ao WhatsApp). */
export async function pushPara(participanteId: number, a: AvisoPush): Promise<number> {
  if (!pushConfigurado()) return 0;
  let enviados = 0;
  try {
    const [r] = await pool.execute<RowDataPacket[]>('SELECT endpoint, p256dh, auth FROM obra_push_inscricoes WHERE participante_id = ?', [participanteId]);
    const corpo = JSON.stringify({ titulo: a.titulo, corpo: a.corpo.slice(0, 300), url: a.url ?? '/materiais', tag: a.tag ?? 'materiais' });
    await Promise.all(r.map(async (x) => {
      try {
        await webpush.sendNotification({ endpoint: String(x.endpoint), keys: { p256dh: String(x.p256dh), auth: String(x.auth) } }, corpo, { TTL: 12 * 3600, urgency: 'high' });
        enviados++;
      } catch (e) {
        const st = (e as { statusCode?: number }).statusCode;
        if (st === 404 || st === 410) await cancelar(String(x.endpoint)).catch(() => undefined); // aparelho desinscrito
        else console.warn('[materiais-push] falha:', st ?? (e as Error).message);
      }
    }));
  } catch (e) { console.warn('[materiais-push] erro:', (e as Error).message); }
  return enviados;
}

// ── v3.229.0: gestão (Romatec) ───────────────────────────────────────────────
export async function inscreverGestor(usuario: { sub: string | null; nome: string | null }, s: InscricaoPush, agente: string | null): Promise<void> {
  await pool.execute(
    `INSERT INTO obra_push_gestor (usuario, usuario_nome, endpoint, p256dh, auth, agente) VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE usuario = VALUES(usuario), usuario_nome = VALUES(usuario_nome), p256dh = VALUES(p256dh), auth = VALUES(auth), agente = VALUES(agente), atualizado_em = NOW()`,
    [usuario.sub, usuario.nome, s.endpoint, s.keys.p256dh, s.keys.auth, agente ? agente.slice(0, 250) : null]);
}
/** Aviso para todos os aparelhos da gestão. Nunca lança erro. */
export async function pushGestores(a: AvisoPush): Promise<number> {
  if (!pushConfigurado()) return 0;
  let enviados = 0;
  try {
    const [r] = await pool.execute<RowDataPacket[]>('SELECT endpoint, p256dh, auth FROM obra_push_gestor');
    const corpo = JSON.stringify({ titulo: a.titulo, corpo: a.corpo.slice(0, 300), url: a.url ?? '/materiais-obra.html', tag: a.tag ?? 'materiais-gestao' });
    await Promise.all(r.map(async (x) => {
      try { await webpush.sendNotification({ endpoint: String(x.endpoint), keys: { p256dh: String(x.p256dh), auth: String(x.auth) } }, corpo, { TTL: 12 * 3600, urgency: 'high' }); enviados++; }
      catch (e) {
        const st = (e as { statusCode?: number }).statusCode;
        if (st === 404 || st === 410) await pool.execute('DELETE FROM obra_push_gestor WHERE endpoint = ?', [String(x.endpoint)]).catch(() => undefined);
        else console.warn('[materiais-push] gestor falha:', st ?? (e as Error).message);
      }
    }));
  } catch (e) { console.warn('[materiais-push] gestor erro:', (e as Error).message); }
  return enviados;
}

/** v3.229.0: quantos aparelhos da pessoa estão com aviso ativado. */
export async function aparelhosDe(participanteId: number): Promise<number> {
  try { const [r] = await pool.execute<RowDataPacket[]>('SELECT COUNT(*) AS q FROM obra_push_inscricoes WHERE participante_id = ?', [participanteId]); return Number(r[0]?.q ?? 0); }
  catch { return 0; }
}
