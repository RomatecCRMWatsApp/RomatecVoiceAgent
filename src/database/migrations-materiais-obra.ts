// v3.219.0 — Controle de materiais da obra com AUTORIZAÇÃO do proprietário.
//
// Fluxo: Romatec cria a REQUISIÇÃO (itens, loja, quem vai retirar) → proprietário APROVA pelo link
// → loja ACATA pelo portal dela → na venda a loja sobe a NOTA ASSINADA por quem retirou
// → Romatec CONFERE → ACERTO (pagamento da loja) junta as notas do período.
//
// Convenções do repo (ver migrations-inventario-obra.ts): obra = romatec_obras sem FK cross-table,
// arquivos em BASE64 (LONGTEXT) no MySQL (Railway sem disco), idempotente.
import fs from 'fs';
import path from 'path';
import pool from './connection';

async function exec(sql: string, tag: string): Promise<void> {
  try {
    await pool.query(sql);
    console.log(`[materiais-migrations] OK: ${tag}`);
  } catch (err) {
    const e = err as { code?: string; message?: string };
    if (e.code === 'ER_TABLE_EXISTS_ERROR' || e.code === 'ER_DUP_FIELDNAME' || e.code === 'ER_DUP_KEYNAME' || /Duplicate (column|key)/i.test(e.message ?? '')) {
      console.log(`[materiais-migrations] ja existe: ${tag}`);
      return;
    }
    console.error(`[materiais-migrations] AVISO em ${tag}:`, e.message);
    throw err;
  }
}

export async function runMateriaisObraMigrations(): Promise<void> {
  // Lojas parceiras (os vendedores entram pelo portal com login próprio — obra_participantes)
  await exec(`
    CREATE TABLE IF NOT EXISTS obra_lojas (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nome VARCHAR(200) NOT NULL,
      cnpj VARCHAR(18) NULL,
      vendedor_nome VARCHAR(150) NULL,
      whatsapp VARCHAR(20) NULL,
      endereco VARCHAR(300) NULL,
      ativo TINYINT(1) NOT NULL DEFAULT 1,
      criado_por VARCHAR(64) NULL,
      criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `, 'tabela obra_lojas');
  // v3.224.1: loja parceira inicial (só o nome; CNPJ/endereço o gestor completa no painel). Não recria se já existe.
  try {
    await pool.query(
      `INSERT INTO obra_lojas (nome, criado_por) SELECT 'Central Madeiras', 'sistema'
        FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM obra_lojas WHERE LOWER(nome) LIKE '%madeira%')`,
    );
  } catch (e) { console.warn('[materiais-migrations] loja inicial:', (e as Error).message); }

  // v3.224.2: obras 91-VAZ (Lt 07) e 92-VAZ (Lt 09), Qd 16 — só dados públicos da placa/alvará.
  // Valor do contrato e cronograma financeiro o gestor lança no painel (repo é público). Não duplica.
  const obrasSeed: Array<{ cod: string; lote: string; mat: string; dist: string; extra: string }> = [
    { cod: '91-VAZ', lote: '07', mat: '34.203', dist: '24,00', extra: ' Alvará 785/2026 (aprovado 19/11/2026, válido até 19/11/2028, cód. obra 563, cód. imóvel 30649). ART MA20261126746.' },
    { cod: '92-VAZ', lote: '09', mat: '34.205', dist: '33,00', extra: '' },
  ];
  for (const o of obrasSeed) {
    try {
      await pool.query(
        `INSERT INTO romatec_obras (nome, tipo, cliente, endereco, cidade, area_m2, status, responsavel_tecnico, data_inicio, data_previsao, observacoes)
         SELECT ?, 'residencial', 'DACITY EMPREENDIMENTOS', ?, 'Açailândia/MA', 62.50, 'em_andamento',
                'Eng. Civil Tarcísio Vaz Gomes — CREA-MA 1122298781MA', '2026-11-16', '2027-02-06', ?
           FROM DUAL WHERE NOT EXISTS (
             SELECT 1 FROM romatec_obras WHERE nome LIKE ? OR (endereco LIKE '%Quadra 16%' AND endereco LIKE ?))`,
        [
          `${o.cod} · Casa Qd 16 Lt ${o.lote}`,
          `Rua João Mineiro, Quadra 16, Lote ${o.lote} — Lot. Juscelino Kubitschek de Oliveira (a ${o.dist} m da esquina com a Av. Raimundo Sampaio)`,
          `Residencial unifamiliar térrea, Modelo 01 (2 dormitórios, 1 banheiro). Terreno 135,00 m² (9,00 × 15,00 m), área de projeto 62,50 m², pé-direito 3,40 m. Matrícula ${o.mat}. Proprietária: VAZ EMPREENDIMENTOS LTDA-EPP (CNPJ 49.177.966/0001-98).${o.extra} Empreitada de mão de obra — 12 semanas, obras em paralelo.`,
          `%${o.cod}%`,
          `%Lote ${o.lote}%`,
        ],
      );
    } catch (e) { console.warn(`[materiais-migrations] obra ${o.cod}:`, (e as Error).message); }
  }

  // Participantes externos com login: EMPREENDEDOR (dono da obra, autoriza e assina) e VENDEDOR (loja).
  // Gestor cadastra → link de cadastro no WhatsApp → pessoa completa → gestor LIBERA → entra com CPF + código.
  await exec(`
    CREATE TABLE IF NOT EXISTS obra_participantes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      tipo ENUM('empreendedor','vendedor') NOT NULL,
      nome VARCHAR(150) NOT NULL,
      cpf CHAR(11) NOT NULL,
      whatsapp VARCHAR(20) NOT NULL,
      email VARCHAR(150) NULL,
      rg VARCHAR(30) NULL,
      endereco VARCHAR(300) NULL,
      cargo VARCHAR(80) NULL,
      loja_id INT NULL,
      status ENUM('convidado','aguardando_liberacao','ativo','bloqueado') NOT NULL DEFAULT 'convidado',
      convite_token CHAR(64) NULL,
      convite_enviado_em DATETIME NULL,
      cadastro_concluido_em DATETIME NULL,
      cadastro_ip VARCHAR(64) NULL,
      termo_aceito_em DATETIME NULL,
      liberado_em DATETIME NULL,
      liberado_por VARCHAR(150) NULL,
      bloqueio_motivo TEXT NULL,
      ultimo_acesso DATETIME NULL,
      criado_por VARCHAR(64) NULL,
      criado_por_nome VARCHAR(150) NULL,
      criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_obra_part_tipo_cpf (tipo, cpf),
      UNIQUE KEY uq_obra_part_convite (convite_token),
      KEY idx_obra_part_loja (loja_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `, 'tabela obra_participantes');
  // v3.225.0: login com senha (CPF + senha). O código no WhatsApp continua como alternativa.
  await exec('ALTER TABLE obra_participantes ADD COLUMN senha_hash VARCHAR(100) NULL', 'obra_participantes.senha_hash');
  // v3.225.0: aparelhos inscritos para receber aviso no celular (Web Push), por participante.
  await exec(`
    CREATE TABLE IF NOT EXISTS obra_push_inscricoes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      participante_id INT NOT NULL,
      endpoint VARCHAR(1000) NOT NULL,
      endpoint_hash CHAR(64) GENERATED ALWAYS AS (SHA2(endpoint, 256)) STORED,
      p256dh VARCHAR(200) NOT NULL,
      auth VARCHAR(100) NOT NULL,
      agente VARCHAR(250) NULL,
      criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_push_endpoint (endpoint_hash),
      KEY idx_push_part (participante_id),
      CONSTRAINT fk_push_part FOREIGN KEY (participante_id) REFERENCES obra_participantes(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `, 'tabela obra_push_inscricoes');
  // v3.229.0: avisos no celular também para a gestão (Romatec), no painel /materiais-obra.html
  await exec(`
    CREATE TABLE IF NOT EXISTS obra_push_gestor (
      id INT AUTO_INCREMENT PRIMARY KEY,
      usuario VARCHAR(64) NULL,
      usuario_nome VARCHAR(150) NULL,
      endpoint VARCHAR(1000) NOT NULL,
      endpoint_hash CHAR(64) GENERATED ALWAYS AS (SHA2(endpoint, 256)) STORED,
      p256dh VARCHAR(200) NOT NULL,
      auth VARCHAR(100) NOT NULL,
      agente VARCHAR(250) NULL,
      criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_push_gestor_endpoint (endpoint_hash)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `, 'tabela obra_push_gestor');

  // Empreendedor ↔ obras dele (uma pessoa pode ter várias obras; uma obra pode ter mais de um autorizador)
  await exec(`
    CREATE TABLE IF NOT EXISTS obra_participante_obras (
      participante_id INT NOT NULL,
      obra_id INT NOT NULL,
      PRIMARY KEY (participante_id, obra_id),
      KEY idx_obra_part_obra (obra_id),
      CONSTRAINT fk_part_obra_part FOREIGN KEY (participante_id) REFERENCES obra_participantes(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `, 'tabela obra_participante_obras');

  // Pessoas autorizadas a RETIRAR material por obra (pedreiros, ajudantes, representante) — com foto,
  // para a loja reconhecer quem está pegando. Pode vir do cadastro da equipe (romatec_obra_equipe).
  await exec(`
    CREATE TABLE IF NOT EXISTS obra_retirantes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      obra_id INT NOT NULL,
      equipe_id INT NULL,
      nome VARCHAR(150) NOT NULL,
      cpf CHAR(11) NOT NULL,
      telefone VARCHAR(20) NULL,
      funcao VARCHAR(60) NULL,
      foto_mime VARCHAR(40) NULL,
      foto_b64 MEDIUMTEXT NULL,
      foto_url VARCHAR(500) NULL,
      ativo TINYINT(1) NOT NULL DEFAULT 1,
      criado_por VARCHAR(150) NULL,
      criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_obra_retirante_cpf (obra_id, cpf),
      KEY idx_obra_retirante_obra (obra_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `, 'tabela obra_retirantes');

  // Logos dos parceiros na tela de login do portal (empreendimento, loja…)
  await exec(`
    CREATE TABLE IF NOT EXISTS obra_portal_parceiros (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nome VARCHAR(150) NOT NULL,
      papel VARCHAR(80) NULL,
      logo_mime VARCHAR(40) NULL,
      logo_b64 MEDIUMTEXT NULL,
      ordem INT NOT NULL DEFAULT 0,
      ativo TINYINT(1) NOT NULL DEFAULT 1,
      criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `, 'tabela obra_portal_parceiros');
  try {
    const [r] = await pool.query('SELECT COUNT(*) AS q FROM obra_portal_parceiros');
    if (Number((r as Array<{ q: number }>)[0].q) === 0) {
      await pool.query(`INSERT INTO obra_portal_parceiros (nome, papel, ordem) VALUES ('Dacity Empreendimentos', 'Empreendimento', 1), ('Central Madeiras', 'Materiais para construção', 2)`);
      console.log('[materiais-migrations] OK: parceiros iniciais');
    }
  } catch (e) { console.warn('[materiais-migrations] parceiros iniciais:', (e as Error).message); }

  // v3.219.0: logos oficiais dos parceiros vêm no build (public/materiais/parceiros).
  // Só preenche quem ainda está sem logo — logo enviado pelo gestor nunca é sobrescrito.
  const logos: Array<{ like: string[]; nome: string; arquivo: string; mime: string }> = [
    { like: ['%city%'], nome: 'Dacity Empreendimentos', arquivo: 'dacity.png', mime: 'image/png' },
    { like: ['%madeira%'], nome: 'Central Madeiras', arquivo: 'central-madeiras.jpg', mime: 'image/jpeg' },
  ];
  for (const l of logos) {
    try {
      const caminho = path.join(__dirname, '..', 'public', 'materiais', 'parceiros', l.arquivo);
      if (!fs.existsSync(caminho)) { console.warn('[materiais-migrations] logo não encontrado:', caminho); continue; }
      const b64 = fs.readFileSync(caminho).toString('base64');
      await pool.query(
        `UPDATE obra_portal_parceiros SET nome = ?, logo_mime = ?, logo_b64 = ? WHERE logo_b64 IS NULL AND LOWER(nome) LIKE ?`,
        [l.nome, l.mime, b64, l.like[0]],
      );
    } catch (e) { console.warn('[materiais-migrations] logo parceiro', l.arquivo, (e as Error).message); }
  }

  // Acertos (pagamento da loja) — criado antes da requisição (requisição aponta pro acerto)
  await exec(`
    CREATE TABLE IF NOT EXISTS obra_material_acertos (
      id INT AUTO_INCREMENT PRIMARY KEY,
      obra_id INT NOT NULL,
      loja_id INT NOT NULL,
      numero VARCHAR(30) NOT NULL,
      total DECIMAL(12,2) NOT NULL DEFAULT 0,
      qtd_notas INT NOT NULL DEFAULT 0,
      pago_em DATE NULL,
      forma VARCHAR(30) NULL,
      observacao TEXT NULL,
      comprovante_nome VARCHAR(255) NULL,
      comprovante_mime VARCHAR(100) NULL,
      comprovante_b64 LONGTEXT NULL,
      criado_por VARCHAR(64) NULL,
      criado_por_nome VARCHAR(150) NULL,
      criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_mat_acerto_obra (obra_id),
      KEY idx_mat_acerto_loja (loja_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `, 'tabela obra_material_acertos');

  await exec(`
    CREATE TABLE IF NOT EXISTS obra_requisicoes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      obra_id INT NOT NULL,
      numero VARCHAR(30) NOT NULL,
      loja_id INT NOT NULL,
      status ENUM('aguardando_aprovacao','aprovada','recusada','acatada','retirada','conferida','cancelada') NOT NULL DEFAULT 'aguardando_aprovacao',
      retirantes_resumo VARCHAR(600) NOT NULL,
      valor_limite DECIMAL(12,2) NULL,
      observacao TEXT NULL,
      codigo_validacao CHAR(64) NOT NULL,
      hash_conteudo CHAR(64) NULL,
      aprovado_por_id INT NULL,
      aprovado_por_nome VARCHAR(150) NULL,
      aprovado_por_cpf CHAR(11) NULL,
      aprovado_em DATETIME NULL,
      aprovado_ip VARCHAR(64) NULL,
      aprovado_agente VARCHAR(255) NULL,
      assinatura_png MEDIUMTEXT NULL,
      recusa_motivo TEXT NULL,
      acatado_por_id INT NULL,
      acatado_por VARCHAR(150) NULL,
      acatado_em DATETIME NULL,
      loja_obs TEXT NULL,
      nota_numero VARCHAR(50) NULL,
      nota_valor DECIMAL(12,2) NULL,
      nota_data DATE NULL,
      nota_nome VARCHAR(255) NULL,
      nota_mime VARCHAR(100) NULL,
      nota_b64 LONGTEXT NULL,
      nota_enviada_em DATETIME NULL,
      nota_enviada_por VARCHAR(150) NULL,
      nota_enviada_por_id INT NULL,
      retirado_por_nome VARCHAR(150) NULL,
      retirado_por_id INT NULL,
      conferido_em DATETIME NULL,
      conferido_por VARCHAR(150) NULL,
      conferencia_obs TEXT NULL,
      inventario_nota_id INT NULL,
      acerto_id INT NULL,
      cancelado_motivo TEXT NULL,
      criado_por VARCHAR(64) NULL,
      criado_por_nome VARCHAR(150) NULL,
      criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      atualizado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_obra_req_codigo (codigo_validacao),
      KEY idx_obra_req_obra (obra_id),
      KEY idx_obra_req_loja (loja_id, status),
      KEY idx_obra_req_acerto (acerto_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `, 'tabela obra_requisicoes');

  // Quem a autorização permite retirar (um ou mais da lista da obra)
  await exec(`
    CREATE TABLE IF NOT EXISTS obra_requisicao_retirantes (
      requisicao_id INT NOT NULL,
      retirante_id INT NOT NULL,
      PRIMARY KEY (requisicao_id, retirante_id),
      CONSTRAINT fk_req_ret_req FOREIGN KEY (requisicao_id) REFERENCES obra_requisicoes(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `, 'tabela obra_requisicao_retirantes');

  await exec(`
    CREATE TABLE IF NOT EXISTS obra_requisicao_itens (
      id INT AUTO_INCREMENT PRIMARY KEY,
      requisicao_id INT NOT NULL,
      ordem INT NOT NULL DEFAULT 0,
      descricao VARCHAR(300) NOT NULL,
      unidade VARCHAR(10) NOT NULL DEFAULT 'UN',
      qtd_solicitada DECIMAL(12,3) NOT NULL DEFAULT 0,
      qtd_fornecida DECIMAL(12,3) NULL,
      valor_unitario DECIMAL(12,2) NULL,
      valor_total DECIMAL(12,2) NULL,
      KEY idx_req_itens_req (requisicao_id),
      CONSTRAINT fk_req_item_req FOREIGN KEY (requisicao_id) REFERENCES obra_requisicoes(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `, 'tabela obra_requisicao_itens');
  // v3.226.0: descrição EXATA do item como saiu na nota da loja (o quantitativo usa ela).
  await exec('ALTER TABLE obra_requisicao_itens ADD COLUMN descricao_nota VARCHAR(300) NULL', 'obra_requisicao_itens.descricao_nota');
  // v3.226.0: material compartilhado entre obras (ex.: cimento/areia para 2 casas em paralelo) — percentual por obra.
  await exec(`
    CREATE TABLE IF NOT EXISTS obra_requisicao_rateio (
      requisicao_id INT NOT NULL,
      obra_id INT NOT NULL,
      percentual DECIMAL(6,2) NOT NULL,
      PRIMARY KEY (requisicao_id, obra_id),
      KEY idx_rateio_obra (obra_id),
      CONSTRAINT fk_rateio_req FOREIGN KEY (requisicao_id) REFERENCES obra_requisicoes(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `, 'tabela obra_requisicao_rateio');
  // v3.226.0: autorização confirmada por código no WhatsApp + selo criptográfico (HMAC) para auditoria.
  await exec('ALTER TABLE obra_requisicoes ADD COLUMN aprovado_confirmacao VARCHAR(160) NULL', 'obra_requisicoes.aprovado_confirmacao');
  await exec('ALTER TABLE obra_requisicoes ADD COLUMN assinatura_sha256 CHAR(64) NULL', 'obra_requisicoes.assinatura_sha256');
  await exec('ALTER TABLE obra_requisicoes ADD COLUMN selo_autorizacao CHAR(64) NULL', 'obra_requisicoes.selo_autorizacao');
  // v3.227.0: requisição para uso da empresa (ferramenta/material da equipe Romatec) — vai direto à loja, fora do controle da obra.
  await exec("ALTER TABLE obra_requisicoes ADD COLUMN finalidade VARCHAR(10) NOT NULL DEFAULT 'obra'", 'obra_requisicoes.finalidade');
  // v3.228.0: acerto separado com a loja para as compras de uso da empresa (obra_id = 0, numeração AC-EMP-xxx).
  await exec("ALTER TABLE obra_material_acertos ADD COLUMN finalidade VARCHAR(10) NOT NULL DEFAULT 'obra'", 'obra_material_acertos.finalidade');
  // v3.230.0: nota subida pela gestão (a Romatec retirou) → a loja confirma que a mercadoria saiu
  await exec('ALTER TABLE obra_requisicoes ADD COLUMN nota_pela_gestao TINYINT(1) NOT NULL DEFAULT 0', 'obra_requisicoes.nota_pela_gestao');
  await exec('ALTER TABLE obra_requisicoes ADD COLUMN retirada_confirmada_em DATETIME NULL', 'obra_requisicoes.retirada_confirmada_em');
  await exec('ALTER TABLE obra_requisicoes ADD COLUMN retirada_confirmada_por VARCHAR(150) NULL', 'obra_requisicoes.retirada_confirmada_por');

  // Histórico imutável (quem fez o quê, quando, de onde) — trilha de auditoria; tipo MENSAGEM = conversa gestor/empreendedor/loja
  await exec(`
    CREATE TABLE IF NOT EXISTS obra_requisicao_eventos (
      id INT AUTO_INCREMENT PRIMARY KEY,
      requisicao_id INT NOT NULL,
      tipo VARCHAR(40) NOT NULL,
      ator VARCHAR(20) NOT NULL,
      ator_id INT NULL,
      ator_nome VARCHAR(150) NULL,
      detalhe TEXT NULL,
      ip VARCHAR(64) NULL,
      criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_req_ev_req (requisicao_id),
      CONSTRAINT fk_req_ev_req FOREIGN KEY (requisicao_id) REFERENCES obra_requisicoes(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `, 'tabela obra_requisicao_eventos');
}
