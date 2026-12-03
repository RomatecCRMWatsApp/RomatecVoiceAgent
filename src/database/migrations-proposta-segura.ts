// v3.204.0 — Proposta Segura: link de visualização temporária (sem download/impressão/cópia),
// marca d'água nominal e registro de cada acesso. As páginas renderizadas ficam no banco
// (proposta_link_pagina) porque o disco do Railway é apagado a cada deploy.
import pool from './connection';

export async function runMigrationsPropostaSegura(): Promise<void> {
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS proposta_link (
      id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      token_hash      CHAR(64)      NOT NULL UNIQUE,
      codigo          VARCHAR(40)   NOT NULL,
      titulo          VARCHAR(255)  NOT NULL,
      cliente_nome    VARCHAR(160)  NOT NULL,
      cliente_doc     VARCHAR(80)   NULL,
      cliente_fone    VARCHAR(20)   NULL,
      total_paginas   SMALLINT UNSIGNED NOT NULL,
      expira_em       DATETIME      NOT NULL,
      max_aberturas   INT UNSIGNED  NULL,
      aberturas       INT UNSIGNED  NOT NULL DEFAULT 0,
      primeira_abertura DATETIME    NULL,
      revogado_em     DATETIME      NULL,
      paginas_apagadas_em DATETIME  NULL,
      criado_por      VARCHAR(80)   NULL,
      criado_em       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_codigo (codigo),
      INDEX idx_expira (expira_em)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS proposta_link_pagina (
      link_id  INT UNSIGNED NOT NULL,
      n        SMALLINT UNSIGNED NOT NULL,
      png      LONGBLOB NOT NULL,
      PRIMARY KEY (link_id, n),
      CONSTRAINT fk_pagina_link FOREIGN KEY (link_id) REFERENCES proposta_link(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS proposta_link_acesso (
      id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      link_id     INT UNSIGNED  NOT NULL,
      sessao      CHAR(32)      NOT NULL UNIQUE,
      ip          VARCHAR(45)   NULL,
      user_agent  VARCHAR(400)  NULL,
      aberto_em   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
      ultimo_ping DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
      paginas_vistas SMALLINT UNSIGNED NOT NULL DEFAULT 0,
      CONSTRAINT fk_acesso_link FOREIGN KEY (link_id) REFERENCES proposta_link(id) ON DELETE CASCADE,
      INDEX idx_link (link_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  // v3.210.1: dois ou mais donos na marca d'água — cliente_doc com vários CPF/CNPJ ("076.398.484-15 / 132.708.184-91")
  const [col] = await pool.execute<import('mysql2/promise').RowDataPacket[]>(
    "SELECT CHARACTER_MAXIMUM_LENGTH AS n FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'proposta_link' AND COLUMN_NAME = 'cliente_doc'");
  if (col[0] && Number(col[0].n) < 80) await pool.execute('ALTER TABLE proposta_link MODIFY cliente_doc VARCHAR(80) NULL');
  console.log('[proposta-segura-migrations] OK');
}
