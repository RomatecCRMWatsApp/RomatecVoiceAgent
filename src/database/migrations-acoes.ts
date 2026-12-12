// v3.232.0 — Registro de ações da ZAYRA: cada tool executada, com argumentos e resultado JÁ FILTRADOS
// (src/agent/redact.ts), quem pediu, se deu certo e quanto tempo levou. Auditoria do que ela fez.
import pool from './connection';

const CREATE_ACOES = `
  CREATE TABLE IF NOT EXISTS zayra_acoes (
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    tool_name    VARCHAR(64) NOT NULL,
    caller_nome  VARCHAR(120) NULL,
    caller_role  VARCHAR(40) NULL,
    session_id   VARCHAR(80) NULL,
    argumentos   TEXT NULL,
    sucesso      TINYINT(1) NOT NULL,
    resumo       TEXT NULL,
    duracao_ms   INT NULL,
    criado_em    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_acoes_data (criado_em),
    INDEX idx_acoes_tool (tool_name, criado_em)
  )
`;

export async function runAcoesMigrations(): Promise<void> {
  try {
    await pool.execute(CREATE_ACOES);
    console.log('[acoes-migrations] OK: zayra_acoes');
  } catch (err) {
    console.error('[acoes-migrations] FALHA:', ((err as Error).message || '').slice(0, 200));
  }
}
