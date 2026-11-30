// v3.202.3 — ADMIN da Equipe do PA abre o WhatsApp oficial; técnico de campo continua só no /pa.
import { describe, it, expect, vi } from 'vitest';

const h = vi.hoisted(() => ({ perfil: null as string | null }));
vi.mock('../services/pa/paEquipe', () => ({ acessoPa: async () => ({ perfil: h.perfil, permissoes: {}, nome: null }), apiPermitidaCampo: (c: string) => /^\/(pa|auth)(\/|$)/.test(c) }));

import { rotaLiberadaAdminPa } from '../middleware/apiAuthGate';
import { podeVerWhatsappOficial } from '../routes/adminWhatsappOficial';

describe('acesso ao WhatsApp oficial', () => {
  it('libera só a rota do histórico para o ADMIN do PA', () => {
    expect(rotaLiberadaAdminPa('/admin/whatsapp-oficial')).toBe(true);
    expect(rotaLiberadaAdminPa('/admin/whatsapp-oficial?desde=2026-11-01')).toBe(true);
    expect(rotaLiberadaAdminPa('/admin/users')).toBe(false);
    expect(rotaLiberadaAdminPa('/obras')).toBe(false);
  });
  it('owner/admin do ZAYRA e ADMIN do PA podem; operador do PA não', async () => {
    expect(await podeVerWhatsappOficial({ sub: '1', role: 'owner' })).toBe(true);
    expect(await podeVerWhatsappOficial({ sub: '1', role: 'admin' })).toBe(true);
    h.perfil = 'ADMIN';
    expect(await podeVerWhatsappOficial({ sub: '2', role: 'viewer' })).toBe(true);
    h.perfil = 'OPERADOR';
    expect(await podeVerWhatsappOficial({ sub: '3', role: 'viewer' })).toBe(false);
    expect(await podeVerWhatsappOficial(undefined)).toBe(false);
  });
});
