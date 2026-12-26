// src/database/migrations-termos-abertos.ts
// v3.243.0 — Termos com link aberto (porta do Romatec CRM v1.371.0).
//
// termos_abertos_modelos: o termo escrito uma vez pelo escritório (título, texto,
// resumo e o papel de quem assina) + o slug do link público /t/<slug>.
// termos_abertos_assinaturas: cada pessoa que abriu o link. Guarda o TEXTO do
// momento (snapshot): editar o modelo depois não muda o que já foi assinado.
// O PDF original e o assinado ficam no próprio banco (LONGBLOB), o código do
// WhatsApp só como sha256(token:código). Tempos em milissegundos (BIGINT).
// Idempotente: CREATE IF NOT EXISTS + duplicidade engolida.

import pool from './connection';

const CREATE_MODELOS = `
  CREATE TABLE IF NOT EXISTS termos_abertos_modelos (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    slug          CHAR(12)     NOT NULL,
    titulo        VARCHAR(200) NOT NULL,
    texto         MEDIUMTEXT   NOT NULL,
    pontos_json   TEXT         NULL,
    papel         VARCHAR(60)  NOT NULL DEFAULT 'SIGNATÁRIO(A)',
    ativo         TINYINT(1)   NOT NULL DEFAULT 1,
    criado_por    VARCHAR(64)  NULL,
    criado_em     BIGINT       NOT NULL,
    atualizado_em BIGINT       NULL,
    UNIQUE KEY uq_termos_abertos_slug (slug)
  )
`;

const CREATE_ASSINATURAS = `
  CREATE TABLE IF NOT EXISTS termos_abertos_assinaturas (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    modelo_id      INT          NOT NULL,
    token          CHAR(32)     NOT NULL,
    status         VARCHAR(16)  NOT NULL DEFAULT 'aguardando',
    titulo         VARCHAR(200) NOT NULL,
    texto          MEDIUMTEXT   NOT NULL,
    papel          VARCHAR(60)  NOT NULL,
    nome           VARCHAR(160) NOT NULL,
    cpf            CHAR(11)     NOT NULL,
    telefone       VARCHAR(16)  NOT NULL,
    email          VARCHAR(160) NULL,
    pdf            LONGBLOB     NULL,
    pdf_sha        CHAR(64)     NULL,
    pdf_assinado   LONGBLOB     NULL,
    otp_hash       CHAR(64)     NULL,
    otp_expira     BIGINT       NULL,
    otp_tentativas INT          NOT NULL DEFAULT 0,
    otp_envios     INT          NOT NULL DEFAULT 0,
    ip_criacao     VARCHAR(64)  NULL,
    ip             VARCHAR(64)  NULL,
    ua             VARCHAR(300) NULL,
    criado_em      BIGINT       NOT NULL,
    assinado_em    BIGINT       NULL,
    UNIQUE KEY uq_termos_abertos_token (token),
    INDEX idx_termos_abertos_modelo (modelo_id),
    INDEX idx_termos_abertos_cpf (modelo_id, cpf, status),
    INDEX idx_termos_abertos_tel (telefone, criado_em)
  )
`;

export async function runTermosAbertosMigrations(): Promise<void> {
  const ops: Array<{ label: string; sql: string }> = [
    { label: 'termos_abertos_modelos', sql: CREATE_MODELOS },
    { label: 'termos_abertos_assinaturas', sql: CREATE_ASSINATURAS },
  ];
  for (const { label, sql } of ops) {
    try {
      await pool.execute(sql);
      console.log(`[termos-abertos-migrations] OK: ${label}`);
    } catch (err) {
      const msg = (err as Error).message || '';
      if (/already exists|Duplicate/i.test(msg)) console.log(`[termos-abertos-migrations] ja existe (OK): ${label}`);
      else console.error(`[termos-abertos-migrations] FALHA ${label}:`, msg.slice(0, 200));
    }
  }
}
