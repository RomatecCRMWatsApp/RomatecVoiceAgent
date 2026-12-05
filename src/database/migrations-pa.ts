// v3.142.0 — Migrations do módulo "Gestão de PA / Loteamentos" (pa_*).
//
// Módulo NOVO e independente do `loteamentos` legado (v2.8.0, auto-preenchimento
// de laudo): aqui o foco é a gestão social/financeira de um Projeto de
// Assentamento — lotes, associados, sinal/boletos, documentos e entregas.
//
// Adaptações em relação ao spec (ZAYRA-MODULO-GESTAO-PA-v1):
//   - Railway não tem disco → o binário dos documentos fica em
//     pa_documentos_arquivos (LONGBLOB, 1:1 com pa_documentos). `caminho` guarda o
//     caminho LÓGICO (<projeto>/<LOTE-XX-Nome>/<arquivo>), usado no export ZIP.
//   - pa_lancamentos.parcela é NOT NULL (0 = sinal/à vista) para a chave única
//     (associado, tipo, parcela) funcionar — UNIQUE com NULL não deduplica no MySQL.
//   - pa_pagamentos.seed_chave: idempotência do seed para pagamentos SEM id de
//     transação (espécie). forma ganha 'MISTO' (espécie + Pix no mesmo sinal).
//   - pa_usuarios_perfil: perfil LGPD por usuário (ADMIN/OPERADOR/
//     DIRECAO_ASSOCIACAO); sem linha, o perfil sai do role do JWT.
//   - estado_civil 60 chars ("casada (comunhão parcial de bens)" vem no seed).

import pool from './connection';

const CREATE_PA_PROJETOS = `
  CREATE TABLE IF NOT EXISTS pa_projetos (
    id                     INT AUTO_INCREMENT PRIMARY KEY,
    codigo                 VARCHAR(40)  NOT NULL,
    nome                   VARCHAR(160) NOT NULL,
    municipio              VARCHAR(80)  NOT NULL,
    uf                     CHAR(2)      NOT NULL,
    associacao_nome        VARCHAR(200) NULL,
    associacao_cnpj        VARCHAR(18)  NULL,
    associacao_cnpj_status ENUM('EM_HOMOLOGACAO','ATIVO') DEFAULT 'EM_HOMOLOGACAO',
    presidente_nome        VARCHAR(160) NULL,
    valor_lote             DECIMAL(10,2) NOT NULL,
    sinal_padrao           DECIMAL(10,2) NOT NULL,
    boleto_padrao          DECIMAL(10,2) NOT NULL,
    prazo_sinal            DATE NULL,
    pix_chave              VARCHAR(120) NULL,
    pix_favorecido         VARCHAR(25)  NULL,
    pix_cidade             VARCHAR(15)  NULL,
    rt_nome                VARCHAR(160) NULL,
    rt_registro            VARCHAR(60)  NULL,
    layout_json            JSON NULL,
    criado_em              DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_pa_projeto_codigo (codigo)
  ) DEFAULT CHARSET=utf8mb4
`;

const CREATE_PA_LOTES = `
  CREATE TABLE IF NOT EXISTS pa_lotes (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    projeto_id      INT NOT NULL,
    numero          VARCHAR(10) NOT NULL,
    tipo            ENUM('ASSOCIADO','INSTITUCIONAL','VAGO') NOT NULL,
    largura_m       DECIMAL(8,2)  NULL,
    profundidade_m  DECIMAL(8,2)  NULL,
    area_projeto_m2 DECIMAL(12,2) NULL,
    area_medida_m2  DECIMAL(12,2) NULL,
    perimetro_m     DECIMAL(12,2) NULL,
    croqui_xy       JSON NULL,
    geom_sirgas     JSON NULL,
    status_medicao  ENUM('PENDENTE','AGENDADA','MEDIDO','PROCESSADO') DEFAULT 'PENDENTE',
    data_medicao    DATE NULL,
    equipe          VARCHAR(160) NULL,
    base_gnss       VARCHAR(60)  NULL,
    UNIQUE KEY uk_pa_lote (projeto_id, numero),
    CONSTRAINT fk_pa_lote_projeto FOREIGN KEY (projeto_id) REFERENCES pa_projetos(id)
  ) DEFAULT CHARSET=utf8mb4
`;

const CREATE_PA_ASSOCIADOS = `
  CREATE TABLE IF NOT EXISTS pa_associados (
    id                     INT AUTO_INCREMENT PRIMARY KEY,
    projeto_id             INT NOT NULL,
    lote_id                INT NOT NULL,
    numero                 VARCHAR(20)  NOT NULL,
    nome                   VARCHAR(160) NOT NULL,
    cpf                    CHAR(14)     NOT NULL,
    rg                     VARCHAR(80)  NULL,
    nascimento             DATE NULL,
    estado_civil           VARCHAR(60)  NULL,
    conjuge_nome           VARCHAR(160) NULL,
    conjuge_cpf            CHAR(14)     NULL,
    telefone               VARCHAR(60)  NULL,
    telefone_e164          VARCHAR(20)  NULL,
    email                  VARCHAR(160) NULL,
    denominacao_terra      VARCHAR(120) NULL,
    endereco               VARCHAR(255) NULL,
    dia_vencimento         TINYINT NULL,
    contrato_status        ENUM('GERADO','ENVIADO','ASSINADO') DEFAULT 'GERADO',
    contrato_assinado_em   DATETIME NULL,
    carteirinha_emitida_em DATETIME NULL,
    pendencias             TEXT NULL,
    acervo_pasta           VARCHAR(160) NULL,
    ativo                  TINYINT DEFAULT 1,
    criado_em              DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_pa_assoc_cpf (projeto_id, cpf),
    UNIQUE KEY uk_pa_assoc_lote (lote_id),
    UNIQUE KEY uk_pa_assoc_num (projeto_id, numero),
    INDEX idx_pa_assoc_tel (telefone_e164),
    CONSTRAINT fk_pa_assoc_lote FOREIGN KEY (lote_id) REFERENCES pa_lotes(id)
  ) DEFAULT CHARSET=utf8mb4
`;

const CREATE_PA_LANCAMENTOS = `
  CREATE TABLE IF NOT EXISTS pa_lancamentos (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    associado_id   INT NOT NULL,
    tipo           ENUM('SINAL','BOLETO','AVISTA','AJUSTE','MARCO') NOT NULL,
    parcela        TINYINT NOT NULL DEFAULT 0,
    valor          DECIMAL(10,2) NOT NULL,
    vencimento     DATE NULL,
    status         ENUM('A_PAGAR','PARCIAL','PAGO','A_VENCER','VENCIDO','CANCELADO') NOT NULL,
    valor_recebido DECIMAL(10,2) DEFAULT 0,
    descricao      VARCHAR(255) NULL,
    UNIQUE KEY uk_pa_lanc (associado_id, tipo, parcela),
    INDEX idx_pa_lanc_venc (vencimento, status),
    CONSTRAINT fk_pa_lanc_assoc FOREIGN KEY (associado_id) REFERENCES pa_associados(id)
  ) DEFAULT CHARSET=utf8mb4
`;

const CREATE_PA_PAGAMENTOS = `
  CREATE TABLE IF NOT EXISTS pa_pagamentos (
    id                  INT AUTO_INCREMENT PRIMARY KEY,
    projeto_id          INT NOT NULL,
    forma               ENUM('PIX','ESPECIE','CARTAO_DEBITO','CARTAO_CREDITO','BOLETO','MISTO') NOT NULL,
    valor               DECIMAL(10,2) NOT NULL,
    pago_em             DATETIME NOT NULL,
    id_transacao        VARCHAR(100) NULL,
    pagador_nome        VARCHAR(160) NULL,
    pagador_cpf_parcial VARCHAR(20)  NULL,
    pagador_instituicao VARCHAR(120) NULL,
    vinculo_pagador     VARCHAR(80)  NULL,
    url_recibo          VARCHAR(400) NULL,
    comprovante_doc_id  INT NULL,
    obs                 TEXT NULL,
    seed_chave          VARCHAR(80) NULL,
    criado_por          VARCHAR(64) NULL,
    criado_em           DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_pa_txid (id_transacao),
    UNIQUE KEY uk_pa_pag_seed (seed_chave),
    INDEX idx_pa_pag_proj (projeto_id, pago_em)
  ) DEFAULT CHARSET=utf8mb4
`;

const CREATE_PA_PAGAMENTO_RATEIO = `
  CREATE TABLE IF NOT EXISTS pa_pagamento_rateio (
    pagamento_id  INT NOT NULL,
    lancamento_id INT NOT NULL,
    valor         DECIMAL(10,2) NOT NULL,
    PRIMARY KEY (pagamento_id, lancamento_id),
    INDEX idx_pa_rateio_lanc (lancamento_id)
  ) DEFAULT CHARSET=utf8mb4
`;

const CREATE_PA_DOCUMENTOS = `
  CREATE TABLE IF NOT EXISTS pa_documentos (
    id               INT AUTO_INCREMENT PRIMARY KEY,
    projeto_id       INT NOT NULL,
    lote_id          INT NULL,
    associado_id     INT NULL,
    tipo             ENUM('FOTO_3X4','DOC_IDENTIFICACAO','CERTIDAO','DOC_CONJUGE','COMPROVANTE_SINAL',
                          'PROCESSO_FICHA_CONTRATO','PROCESSO_ASSINADO','CARTEIRINHA','MAPA_LOTE',
                          'MEMORIAL','TRT','RELATORIO','ORIGINAL','OUTRO','CAPA_DOSSIE_LOTE','COMPROVANTE_TRT','DOSSIE_ENTREGA','PROTOCOLO_ENTREGA') NOT NULL,
    versao           INT DEFAULT 1,
    caminho          VARCHAR(400) NOT NULL,
    nome_original    VARCHAR(255) NULL,
    mime             VARCHAR(80)  NULL,
    sha256           CHAR(64)     NULL,
    tamanho          INT NULL,
    arquivo_presente TINYINT NOT NULL DEFAULT 0,
    assinaturas_json JSON NULL,
    criado_em        DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_pa_doc_caminho (projeto_id, caminho),
    INDEX idx_pa_doc_assoc (associado_id, tipo),
    INDEX idx_pa_doc_sha (sha256)
  ) DEFAULT CHARSET=utf8mb4
`;

const CREATE_PA_DOCUMENTOS_ARQUIVOS = `
  CREATE TABLE IF NOT EXISTS pa_documentos_arquivos (
    documento_id INT PRIMARY KEY,
    conteudo     LONGBLOB NOT NULL
  )
`;

// v3.169.0: produção de campo — cada marco locado (ponto da coletora) e o fechamento do lote
const CREATE_PA_CAMPO_PONTOS = `
  CREATE TABLE IF NOT EXISTS pa_campo_pontos (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    projeto_id    INT NOT NULL,
    ponto         VARCHAR(40) NOT NULL,
    e             DECIMAL(12,3) NOT NULL,
    n             DECIMAL(12,3) NOT NULL,
    marcado_em    DATETIME NOT NULL,
    usuario_id    VARCHAR(60) NULL,
    usuario_nome  VARCHAR(160) NULL,
    gps_lat       DECIMAL(10,7) NULL,
    gps_lon       DECIMAL(10,7) NULL,
    gps_precisao  DECIMAL(8,1) NULL,
    base_gnss     VARCHAR(80) NULL,
    rover_gnss    VARCHAR(80) NULL,
    obs           VARCHAR(255) NULL,
    UNIQUE KEY uk_pa_campo_ponto (projeto_id, ponto),
    INDEX idx_pa_campo_dia (projeto_id, marcado_em)
  ) DEFAULT CHARSET=utf8mb4
`;
// v3.181.0: pesquisa de satisfação dos associados (nota 0–10 + clique no Instagram do portal)
const CREATE_PA_PESQUISA = `
  CREATE TABLE IF NOT EXISTS pa_pesquisa_respostas (
    id                  INT AUTO_INCREMENT PRIMARY KEY,
    projeto_id          INT NOT NULL,
    associado_id        INT NOT NULL,
    nota                TINYINT NULL,
    comentario          VARCHAR(600) NULL,
    instagram_clicou_em DATETIME NULL,
    respondido_em       DATETIME NULL,
    atualizado_em       DATETIME NULL,
    ip                  VARCHAR(64) NULL,
    UNIQUE KEY uk_pa_pesquisa (projeto_id, associado_id)
  ) DEFAULT CHARSET=utf8mb4
`;
// v3.180.0: sessões de acesso da equipe (início, última atividade, nº de requisições, dispositivo)
// v3.192.0: foto do usuário (avatar no menu) — 320×320 JPEG/PNG/WebP, enviada já reduzida pelo navegador
const CREATE_PA_USUARIOS_FOTO = `
  CREATE TABLE IF NOT EXISTS pa_usuarios_foto (
    usuario_id    VARCHAR(64) NOT NULL PRIMARY KEY,
    mime          VARCHAR(40) NOT NULL,
    conteudo      MEDIUMBLOB NOT NULL,
    atualizado_em DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) DEFAULT CHARSET=utf8mb4
`;
const CREATE_PA_ACESSOS = `
  CREATE TABLE IF NOT EXISTS pa_acessos (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    user_sub     VARCHAR(64) NOT NULL,
    inicio       DATETIME NOT NULL,
    fim          DATETIME NOT NULL,
    requisicoes  INT NOT NULL DEFAULT 1,
    ip           VARCHAR(64) NULL,
    dispositivo  VARCHAR(160) NULL,
    INDEX idx_pa_acessos_user (user_sub, inicio)
  ) DEFAULT CHARSET=utf8mb4
`;
// v3.177.0: programação diária de campo (lotes que a equipe vai medir em cada dia)
const CREATE_PA_CAMPO_PROGRAMACAO = `
  CREATE TABLE IF NOT EXISTS pa_campo_programacao (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    projeto_id  INT NOT NULL,
    dia         DATE NOT NULL,
    lote        VARCHAR(10) NOT NULL,
    ordem       INT NOT NULL DEFAULT 0,
    criado_por  VARCHAR(64) NULL,
    criado_em   DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uk_pa_prog (projeto_id, dia, lote),
    INDEX idx_pa_prog_dia (projeto_id, dia)
  ) DEFAULT CHARSET=utf8mb4
`;
const CREATE_PA_CAMPO_LOTES = `
  CREATE TABLE IF NOT EXISTS pa_campo_lotes (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    projeto_id    INT NOT NULL,
    lote          VARCHAR(10) NOT NULL,
    concluido_em  DATETIME NOT NULL,
    usuario_id    VARCHAR(60) NULL,
    usuario_nome  VARCHAR(160) NULL,
    inicio_em     DATETIME NULL,
    pontos        INT NOT NULL,
    area_ha       DECIMAL(12,4) NULL,
    perimetro_m   DECIMAL(12,2) NULL,
    associado_id  INT NULL,
    base_gnss     VARCHAR(80) NULL,
    rover_gnss    VARCHAR(80) NULL,
    UNIQUE KEY uk_pa_campo_lote (projeto_id, lote)
  ) DEFAULT CHARSET=utf8mb4
`;

// v3.188.0: lotes de produção (LT-NN) — cadastro próprio do lote; vazio = cai na subdivisão/medição
const CREATE_PA_LOTES_PRODUCAO = `
  CREATE TABLE IF NOT EXISTS pa_lotes_producao (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    projeto_id     INT NOT NULL,
    codigo         VARCHAR(12) NOT NULL,
    associado_id   INT NULL,
    area_ha        DECIMAL(12,4) NULL,
    denominacao    VARCHAR(160) NULL,
    geom_sirgas    LONGTEXT NULL,
    status_medicao ENUM('PENDENTE','PROGRAMADO','EM_MEDICAO','MEDIDO','GEORREFERENCIADO') NOT NULL DEFAULT 'PENDENTE',
    criado_em      DATETIME DEFAULT CURRENT_TIMESTAMP,
    atualizado_em  DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_pa_lote_prod (projeto_id, codigo),
    INDEX idx_pa_lote_prod_assoc (associado_id)
  ) DEFAULT CHARSET=utf8mb4
`;

// v3.169.0: dossiês de pronta entrega (lote medido → carta + quitação + mapa/memorial)
const CREATE_PA_DOSSIES = `
  CREATE TABLE IF NOT EXISTS pa_dossies (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    projeto_id    INT NOT NULL,
    lote          VARCHAR(10) NOT NULL,
    associado_id  INT NOT NULL,
    status        ENUM('AGUARDANDO_PAGAMENTO','PRONTO','ENVIADO','ENTREGUE') NOT NULL,
    gerado_em     DATETIME NOT NULL,
    enviado_em    DATETIME NULL,
    enviado_por   VARCHAR(64) NULL,
    entregue_em   DATETIME NULL,
    entregue_por  VARCHAR(160) NULL,
    entregue_obs  VARCHAR(255) NULL,
    UNIQUE KEY uk_pa_dossie (projeto_id, lote)
  ) DEFAULT CHARSET=utf8mb4
`;

const CREATE_PA_ENTREGAS = `
  CREATE TABLE IF NOT EXISTS pa_entregas (
    id                 INT AUTO_INCREMENT PRIMARY KEY,
    associado_id       INT NOT NULL,
    protocolo          VARCHAR(30) NOT NULL,
    itens_json         JSON NOT NULL,
    entregue_em        DATETIME NULL,
    recebedor_nome     VARCHAR(160) NULL,
    recebedor_cpf      CHAR(14) NULL,
    forma              ENUM('PRESENCIAL','WHATSAPP','EMAIL','GOVBR') NULL,
    comprovante_doc_id INT NULL,
    status             ENUM('PREPARADA','ENTREGUE','RETIDA_PAGAMENTO') DEFAULT 'PREPARADA',
    UNIQUE KEY uk_pa_entrega_prot (protocolo),
    INDEX idx_pa_entrega_assoc (associado_id)
  ) DEFAULT CHARSET=utf8mb4
`;

const CREATE_PA_EVENTOS = `
  CREATE TABLE IF NOT EXISTS pa_eventos (
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    projeto_id   INT NULL,
    associado_id INT NULL,
    usuario_id   VARCHAR(64) NULL,
    tipo         VARCHAR(40) NOT NULL,
    dados        JSON NULL,
    criado_em    DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_pa_evt_proj (projeto_id, criado_em),
    INDEX idx_pa_evt_assoc (associado_id, criado_em)
  ) DEFAULT CHARSET=utf8mb4
`;

const CREATE_PA_USUARIOS_PERFIL = `
  CREATE TABLE IF NOT EXISTS pa_usuarios_perfil (
    user_sub  VARCHAR(64) PRIMARY KEY,
    perfil    ENUM('ADMIN','OPERADOR','DIRECAO_ASSOCIACAO') NOT NULL,
    criado_em DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`;

// v3.143.0 — Boletos via Asaas (BolePix). Um lançamento pode ter vários boletos
// ao longo do tempo (cancelado → reemitido), mas só UM ativo (PENDENTE/VENCIDO)
// — garantido na aplicação. `externo_id` = id da cobrança no Asaas (pay_…).
const CREATE_PA_BOLETOS = `
  CREATE TABLE IF NOT EXISTS pa_boletos (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    projeto_id      INT NOT NULL,
    associado_id    INT NOT NULL,
    lancamento_id   INT NOT NULL,
    provedor        VARCHAR(20) NOT NULL DEFAULT 'ASAAS',
    externo_id      VARCHAR(40) NOT NULL,
    valor           DECIMAL(10,2) NOT NULL,
    vencimento      DATE NOT NULL,
    status          ENUM('PENDENTE','VENCIDO','PAGO','CANCELADO','ESTORNADO') NOT NULL DEFAULT 'PENDENTE',
    linha_digitavel VARCHAR(80)  NULL,
    nosso_numero    VARCHAR(40)  NULL,
    pix_copia_cola  TEXT NULL,
    url_boleto      VARCHAR(400) NULL,
    url_fatura      VARCHAR(400) NULL,
    pago_em         DATETIME NULL,
    valor_pago      DECIMAL(10,2) NULL,
    pagamento_id    INT NULL,
    enviado_em      DATETIME NULL,
    criado_por      VARCHAR(64) NULL,
    criado_em       DATETIME DEFAULT CURRENT_TIMESTAMP,
    atualizado_em   DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uk_pa_boleto_ext (provedor, externo_id),
    INDEX idx_pa_boleto_lanc (lancamento_id, status),
    INDEX idx_pa_boleto_proj (projeto_id, status, vencimento)
  ) DEFAULT CHARSET=utf8mb4
`;

// v3.147.0 — Caixa do PA: movimentos MANUAIS (saídas e entradas avulsas). As
// entradas dos associados vêm de pa_pagamentos — não são duplicadas aqui.
const CREATE_PA_CAIXA_MOVIMENTOS = `
  CREATE TABLE IF NOT EXISTS pa_caixa_movimentos (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    projeto_id    INT NOT NULL,
    tipo          ENUM('ENTRADA','SAIDA') NOT NULL,
    data          DATE NOT NULL,
    categoria     VARCHAR(60)  NOT NULL,
    descricao     VARCHAR(255) NOT NULL,
    valor         DECIMAL(10,2) NOT NULL,
    forma         VARCHAR(20)  NULL,
    favorecido    VARCHAR(160) NULL,
    criado_por    VARCHAR(64)  NULL,
    criado_em     DATETIME DEFAULT CURRENT_TIMESTAMP,
    excluido_em   DATETIME NULL,
    excluido_por  VARCHAR(64)  NULL,
    INDEX idx_pa_caixa_proj (projeto_id, data)
  ) DEFAULT CHARSET=utf8mb4
`;

// v3.150.0 — Participantes do lote além do titular (cônjuge, filho, amigo…) e
// fotografia dos membros do grupo do WhatsApp do PA (substituída a cada sincronização).
const CREATE_PA_PARTICIPANTES = `
  CREATE TABLE IF NOT EXISTS pa_participantes (
    id                 INT AUTO_INCREMENT PRIMARY KEY,
    associado_id       INT NOT NULL,
    nome               VARCHAR(160) NOT NULL,
    vinculo            VARCHAR(40)  NOT NULL,
    cpf                CHAR(14)     NULL,
    rg                 VARCHAR(80)  NULL,
    nascimento         DATE NULL,
    telefone           VARCHAR(60)  NULL,
    telefone_e164      VARCHAR(20)  NULL,
    email              VARCHAR(160) NULL,
    responsavel_campo  TINYINT NOT NULL DEFAULT 0,
    grupo_whatsapp_manual ENUM('SIM','NAO') NULL,
    obs                VARCHAR(255) NULL,
    ativo              TINYINT NOT NULL DEFAULT 1,
    criado_por         VARCHAR(64) NULL,
    criado_em          DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_pa_part_assoc (associado_id),
    INDEX idx_pa_part_tel (telefone_e164)
  ) DEFAULT CHARSET=utf8mb4
`;
const CREATE_PA_WA_GRUPO_MEMBROS = `
  CREATE TABLE IF NOT EXISTS pa_whatsapp_grupo_membros (
    projeto_id  INT NOT NULL,
    telefone    VARCHAR(20) NOT NULL,
    admin       TINYINT NOT NULL DEFAULT 0,
    visto_em    DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (projeto_id, telefone)
  ) DEFAULT CHARSET=utf8mb4
`;

// v3.143.0 — colunas novas em tabelas já criadas (ALTER idempotente: erro de
// coluna duplicada = já aplicado).
export const PA_ALTERS: ReadonlyArray<{ label: string; sql: string }> = [
  // v3.169.0: marcos oficiais (planilha de quantitativo) + perfil CAMPO com permissões
  { label: 'pa_projetos.marcos_json', sql: 'ALTER TABLE pa_projetos ADD COLUMN marcos_json JSON NULL' },
  // v3.180.0: + AGRIMENSOR no mesmo MODIFY (roda a cada boot — um MODIFY só, para um não desfazer o outro)
  // v3.216.0: + SECRETARIA no mesmo MODIFY
  { label: 'pa_usuarios_perfil +CAMPO +AGRIMENSOR +SECRETARIA', sql: "ALTER TABLE pa_usuarios_perfil MODIFY perfil ENUM('ADMIN','OPERADOR','DIRECAO_ASSOCIACAO','CAMPO','AGRIMENSOR','SECRETARIA') NOT NULL" },
  { label: 'pa_usuarios_perfil.permissoes', sql: 'ALTER TABLE pa_usuarios_perfil ADD COLUMN permissoes JSON NULL, ADD COLUMN criado_por VARCHAR(64) NULL' },
  // v3.168.0: taxa de marcos de concreto (um boleto por associado)
  { label: 'pa_lancamentos.tipo +MARCO', sql: "ALTER TABLE pa_lancamentos MODIFY tipo ENUM('SINAL','BOLETO','AVISTA','AJUSTE','MARCO') NOT NULL" },
  { label: 'pa_projetos.cep_padrao', sql: 'ALTER TABLE pa_projetos ADD COLUMN cep_padrao CHAR(8) NULL' },
  { label: 'pa_projetos.boleto_multa_pct', sql: 'ALTER TABLE pa_projetos ADD COLUMN boleto_multa_pct DECIMAL(5,2) NOT NULL DEFAULT 2.00' },
  { label: 'pa_projetos.boleto_juros_mes_pct', sql: 'ALTER TABLE pa_projetos ADD COLUMN boleto_juros_mes_pct DECIMAL(5,2) NOT NULL DEFAULT 1.00' },
  { label: 'pa_associados.asaas_customer_id', sql: 'ALTER TABLE pa_associados ADD COLUMN asaas_customer_id VARCHAR(40) NULL' },
  { label: 'pa_associados.whatsapp_status', sql: "ALTER TABLE pa_associados ADD COLUMN whatsapp_status ENUM('NAO_VERIFICADO','VALIDO','INEXISTENTE','SEM_TELEFONE') NOT NULL DEFAULT 'NAO_VERIFICADO'" },
  { label: 'pa_associados.whatsapp_numero', sql: 'ALTER TABLE pa_associados ADD COLUMN whatsapp_numero VARCHAR(20) NULL' },
  { label: 'pa_associados.whatsapp_verificado_em', sql: 'ALTER TABLE pa_associados ADD COLUMN whatsapp_verificado_em DATETIME NULL' },
  // v3.144.0: link público do boleto Romatec (/pa/boleto/<token>) — token aleatório, não adivinhável.
  { label: 'pa_boletos.token_publico', sql: 'ALTER TABLE pa_boletos ADD COLUMN token_publico VARCHAR(48) NULL, ADD UNIQUE KEY uk_pa_boleto_token (token_publico)' },
  // v3.144.3: sandbox x produção — ids do Asaas não valem de um ambiente pro outro.
  { label: 'pa_boletos.ambiente', sql: "ALTER TABLE pa_boletos ADD COLUMN ambiente VARCHAR(10) NOT NULL DEFAULT 'sandbox'" },
  { label: 'pa_associados.asaas_ambiente', sql: 'ALTER TABLE pa_associados ADD COLUMN asaas_ambiente VARCHAR(10) NULL' },
  // Tudo emitido até aqui foi no sandbox (única chave usada antes da produção).
  { label: 'asaas_ambiente legado', sql: "UPDATE pa_associados SET asaas_ambiente = 'sandbox' WHERE asaas_customer_id IS NOT NULL AND asaas_ambiente IS NULL" },
  // v3.146.0: perímetro geral do PA (vértices UTM/geográficos, área, memorial).
  { label: 'pa_projetos.perimetro_json', sql: 'ALTER TABLE pa_projetos ADD COLUMN perimetro_json JSON NULL' },
  // v3.150.0: grupo do WhatsApp do PA e marcação manual de quem está no grupo.
  { label: 'pa_projetos.whatsapp_grupo', sql: 'ALTER TABLE pa_projetos ADD COLUMN whatsapp_grupo_id VARCHAR(60) NULL, ADD COLUMN whatsapp_grupo_nome VARCHAR(160) NULL, ADD COLUMN whatsapp_grupo_sync_em DATETIME NULL' },
  { label: 'pa_associados.grupo_whatsapp_manual', sql: "ALTER TABLE pa_associados ADD COLUMN grupo_whatsapp_manual ENUM('SIM','NAO') NULL" },
  // v3.151.0: subdivisão do PA em lotes (parcelas do DXF: vértices/marcos, confrontantes, camadas do desenho).
  // v3.152.0: lote rural (parcela LT-NN da subdivisão) de cada associado — um associado por lote.
  { label: 'pa_associados.parcela', sql: 'ALTER TABLE pa_associados ADD COLUMN parcela VARCHAR(10) NULL, ADD UNIQUE KEY uk_pa_assoc_parcela (projeto_id, parcela)' },
  // v3.154.0: perímetro real da vila (AC-01): área total + núcleo levantado.
  { label: 'pa_projetos.vila_json', sql: 'ALTER TABLE pa_projetos ADD COLUMN vila_json JSON NULL' },
  { label: 'pa_projetos.subdivisao_json', sql: 'ALTER TABLE pa_projetos ADD COLUMN subdivisao_json JSON NULL' },
  // v3.160.0: divisa municipal (linha IBGE + municípios de cada lado) — áreas saem do perímetro salvo.
  // v3.161.0: confirmação de pagamento no WhatsApp. A coluna nasce com NOW() nos pagamentos
  // que já existem (não dispara histórico) e em seguida o padrão vira NULL (pagamento novo = a avisar).
  { label: 'pa_pagamentos.notificacao', sql: 'ALTER TABLE pa_pagamentos ADD COLUMN notificado_em DATETIME NULL DEFAULT CURRENT_TIMESTAMP, ADD COLUMN notificacao_json JSON NULL' },
  // v3.162.0 FIX: "ALTER COLUMN … SET DEFAULT NULL" responde OK mas não troca o padrão CURRENT_TIMESTAMP
  // (MariaDB) — pagamento novo nascia "já avisado" e a confirmação não saía. MODIFY redefine de vez.
  { label: 'pa_pagamentos.notificado_em padrao NULL', sql: 'ALTER TABLE pa_pagamentos MODIFY notificado_em DATETIME NULL DEFAULT NULL' },
  // Recupera os pagamentos que entraram com o padrão errado: marcados no mesmo instante da criação e sem
  // registro de envio (os antigos foram marcados na migração, em outro instante). O vigia envia.
  { label: 'pa_pagamentos.notificacao recupera pendentes', sql: 'UPDATE pa_pagamentos SET notificado_em = NULL WHERE notificacao_json IS NULL AND seed_chave IS NULL AND notificado_em = criado_em AND criado_em >= NOW() - INTERVAL 3 DAY' },
  // v3.170.0: dossiê — etapa da TRT (emitida → paga libera a entrega das vias impressas) e mensagem de conclusão.
  // v3.187.0: dossiê vai primeiro para a revisão do CEO (aprovação antes do envio ao associado)
  // v3.193.0: KML do lote (Organic Maps) enviado junto com o dossiê
  { label: 'pa_dossies.kml', sql: 'ALTER TABLE pa_dossies ADD COLUMN kml_enviado_em DATETIME NULL' },
  // v3.196.0: quem já recebeu o KML pela fila da v3.192.1 (evento) conta como enviado — não reenviar
  { label: 'pa_dossies.kml legado', sql: "UPDATE pa_dossies d SET kml_enviado_em = (SELECT MIN(e.criado_em) FROM pa_eventos e WHERE e.tipo = 'DOSSIE_KML_ENVIADO' AND e.associado_id = d.associado_id) WHERE d.kml_enviado_em IS NULL AND EXISTS (SELECT 1 FROM pa_eventos e2 WHERE e2.tipo = 'DOSSIE_KML_ENVIADO' AND e2.associado_id = d.associado_id)" },
  { label: 'pa_dossies.revisao', sql: 'ALTER TABLE pa_dossies ADD COLUMN revisao_enviada_em DATETIME NULL' },
  { label: 'pa_dossies.trt', sql: 'ALTER TABLE pa_dossies ADD COLUMN trt_numero VARCHAR(40) NULL, ADD COLUMN trt_emitida_em DATETIME NULL, ADD COLUMN trt_emitida_por VARCHAR(160) NULL, ADD COLUMN trt_paga_em DATETIME NULL, ADD COLUMN trt_paga_por VARCHAR(160) NULL, ADD COLUMN conclusao_enviada_em DATETIME NULL' },
  { label: 'pa_projetos.divisa_json', sql: 'ALTER TABLE pa_projetos ADD COLUMN divisa_json JSON NULL' },
  // CEP geral de Açailândia (zona rural) — confirmado pelo CEO em 13/10/2026.
  // v3.188.0: capa do dossiê do lote — novo tipo de documento e nome oficial da associação (também na carteirinha)
  // v3.196.0: + COMPROVANTE_TRT e DOSSIE_ENTREGA (vias assinadas) — um MODIFY só (roda a cada boot)
  { label: 'pa_documentos.tipo +CAPA_DOSSIE_LOTE +COMPROVANTE_TRT +DOSSIE_ENTREGA +PROTOCOLO_ENTREGA', sql: "ALTER TABLE pa_documentos MODIFY tipo ENUM('FOTO_3X4','DOC_IDENTIFICACAO','CERTIDAO','DOC_CONJUGE','COMPROVANTE_SINAL','PROCESSO_FICHA_CONTRATO','PROCESSO_ASSINADO','CARTEIRINHA','MAPA_LOTE','MEMORIAL','TRT','RELATORIO','ORIGINAL','OUTRO','CAPA_DOSSIE_LOTE','COMPROVANTE_TRT','DOSSIE_ENTREGA','PROTOCOLO_ENTREGA') NOT NULL" },
  { label: 'pa_dossies.entrega', sql: 'ALTER TABLE pa_dossies ADD COLUMN trt_doc_id INT NULL, ADD COLUMN comprovante_trt_doc_id INT NULL, ADD COLUMN assinado_doc_id INT NULL, ADD COLUMN assinado_em DATETIME NULL' },
  { label: 'pa_dossies.trt_assinada', sql: 'ALTER TABLE pa_dossies ADD COLUMN trt_assinada_doc_id INT NULL, ADD COLUMN trt_assinada_em DATETIME NULL' },
  { label: 'associacao_nome PA Salete Moreno', sql: "UPDATE pa_projetos SET associacao_nome = 'Associação dos Produtores Rurais do PA Salete Moreno' WHERE codigo = 'PA-SALETE-MORENO' AND (associacao_nome IS NULL OR associacao_nome NOT LIKE '%Produtores Rurais%')" },
  // v3.188.5: aviso "lote demarcado" ao CEO persistente (reenvio automático se a Z-API falhar ou o servidor reiniciar)
  { label: 'pa_campo_lotes.aviso', sql: 'ALTER TABLE pa_campo_lotes ADD COLUMN aviso_enviado_em DATETIME NULL, ADD COLUMN aviso_tentativas INT NOT NULL DEFAULT 0, ADD COLUMN aviso_reservado_em DATETIME NULL, ADD COLUMN aviso_erro VARCHAR(255) NULL' },
  // fechamentos antigos (antes do aviso persistente, mais de 12 h) não disparam aviso retroativo
  { label: 'pa_campo_lotes.aviso legado', sql: "UPDATE pa_campo_lotes SET aviso_enviado_em = concluido_em, aviso_erro = 'anterior ao aviso persistente' WHERE aviso_enviado_em IS NULL AND aviso_tentativas = 0 AND concluido_em < NOW() - INTERVAL 12 HOUR" },
  // v3.190.0: agenda de campo automática (padrão ligada; o CEO pode passar para manual)
  { label: 'pa_projetos.campo_agenda_auto', sql: 'ALTER TABLE pa_projetos ADD COLUMN campo_agenda_auto TINYINT NOT NULL DEFAULT 1' },
  // v3.194.0: bloqueio de lote (o campo não marca os vértices exclusivos dele e ele não fecha)
  { label: 'pa_lotes_producao.bloqueio', sql: 'ALTER TABLE pa_lotes_producao ADD COLUMN bloqueado TINYINT NOT NULL DEFAULT 0, ADD COLUMN bloqueio_motivo VARCHAR(200) NULL, ADD COLUMN bloqueado_em DATETIME NULL, ADD COLUMN bloqueado_por VARCHAR(160) NULL' },
  // v3.215.0: controle de impressão do dossiê (quem marcou e quando) — evita reimprimir
  { label: 'pa_dossies.impresso', sql: 'ALTER TABLE pa_dossies ADD COLUMN impresso_em DATETIME NULL, ADD COLUMN impresso_por VARCHAR(160) NULL' },
  { label: 'cep PA Salete Moreno', sql: "UPDATE pa_projetos SET cep_padrao = '65930000' WHERE codigo = 'PA-SALETE-MORENO' AND cep_padrao IS NULL" },
];

export const PA_MIGRATIONS: ReadonlyArray<{ label: string; sql: string }> = [
  { label: 'pa_projetos', sql: CREATE_PA_PROJETOS },
  { label: 'pa_lotes', sql: CREATE_PA_LOTES },
  { label: 'pa_associados', sql: CREATE_PA_ASSOCIADOS },
  { label: 'pa_lancamentos', sql: CREATE_PA_LANCAMENTOS },
  { label: 'pa_pagamentos', sql: CREATE_PA_PAGAMENTOS },
  { label: 'pa_pagamento_rateio', sql: CREATE_PA_PAGAMENTO_RATEIO },
  { label: 'pa_documentos', sql: CREATE_PA_DOCUMENTOS },
  { label: 'pa_documentos_arquivos', sql: CREATE_PA_DOCUMENTOS_ARQUIVOS },
  { label: 'pa_entregas', sql: CREATE_PA_ENTREGAS },
  { label: 'pa_eventos', sql: CREATE_PA_EVENTOS },
  { label: 'pa_usuarios_perfil', sql: CREATE_PA_USUARIOS_PERFIL },
  { label: 'pa_boletos', sql: CREATE_PA_BOLETOS },
  { label: 'pa_caixa_movimentos', sql: CREATE_PA_CAIXA_MOVIMENTOS },
  { label: 'pa_participantes', sql: CREATE_PA_PARTICIPANTES },
  { label: 'pa_whatsapp_grupo_membros', sql: CREATE_PA_WA_GRUPO_MEMBROS },
  { label: 'pa_campo_pontos', sql: CREATE_PA_CAMPO_PONTOS },
  { label: 'pa_campo_lotes', sql: CREATE_PA_CAMPO_LOTES },
  { label: 'pa_campo_programacao', sql: CREATE_PA_CAMPO_PROGRAMACAO },
  { label: 'pa_acessos', sql: CREATE_PA_ACESSOS },
  { label: 'pa_pesquisa_respostas', sql: CREATE_PA_PESQUISA },
  { label: 'pa_dossies', sql: CREATE_PA_DOSSIES },
  { label: 'pa_lotes_producao', sql: CREATE_PA_LOTES_PRODUCAO },
  { label: 'pa_usuarios_foto', sql: CREATE_PA_USUARIOS_FOTO },
  // v3.196.0: certificado A1 do RT (mesma tabela do módulo de assinatura do CRM — só cria se ainda não existir)
  { label: 'assinatura_certificados', sql: `CREATE TABLE IF NOT EXISTS assinatura_certificados (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, titular VARCHAR(255) NOT NULL, cpf CHAR(11) NULL, emissor VARCHAR(255) NOT NULL, serial VARCHAR(80) NOT NULL,
    valido_de DATETIME NOT NULL, valido_ate DATETIME NOT NULL, pfx_cifrado MEDIUMBLOB NOT NULL, iv VARBINARY(12) NOT NULL, tag VARBINARY(16) NOT NULL,
    ativo TINYINT(1) NOT NULL DEFAULT 1, criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uk_serial (serial)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4` },
  // v3.198.0: protocolo de entrega das vias físicas confirmado pelo associado no WhatsApp
  { label: 'pa_protocolos_entrega', sql: `CREATE TABLE IF NOT EXISTS pa_protocolos_entrega (
    id INT AUTO_INCREMENT PRIMARY KEY, projeto_id INT NOT NULL, lote VARCHAR(10) NOT NULL, associado_id INT NOT NULL,
    numero VARCHAR(40) NOT NULL, token VARCHAR(40) NOT NULL, sem_trt TINYINT(1) NOT NULL DEFAULT 1, trt_numero VARCHAR(40) NULL, itens JSON NOT NULL,
    entregue_em DATETIME NULL, entregue_por VARCHAR(160) NULL, criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, criado_por VARCHAR(64) NULL,
    enviado_em DATETIME NULL, enviado_para VARCHAR(20) NULL,
    confirmado_em DATETIME NULL, confirmado_ip VARCHAR(64) NULL, confirmado_ua VARCHAR(255) NULL, confirmado_obs VARCHAR(500) NULL,
    problema_em DATETIME NULL, problema_obs VARCHAR(500) NULL, hash_conteudo CHAR(64) NULL, doc_id INT NULL, cancelado_em DATETIME NULL,
    UNIQUE KEY uk_pe_token (token), UNIQUE KEY uk_pe_numero (numero), KEY ix_pe_lote (projeto_id, lote)
  ) DEFAULT CHARSET=utf8mb4` },
  { label: 'pa_dossies.vias_entregues', sql: 'ALTER TABLE pa_dossies ADD COLUMN vias_entregues_em DATETIME NULL, ADD COLUMN vias_protocolo VARCHAR(40) NULL' },
  // v3.205.0: lote bloqueado sai do financeiro — guarda o status da parcela para o desbloqueio
  { label: 'pa_lancamentos.status_antes_bloqueio', sql: "ALTER TABLE pa_lancamentos ADD COLUMN status_antes_bloqueio ENUM('A_PAGAR','PARCIAL','PAGO','A_VENCER','VENCIDO') NULL" },
  // v3.203.0: via assinada (A1) enviada no WhatsApp do associado
  { label: 'pa_dossies.via_assinada_envio', sql: 'ALTER TABLE pa_dossies ADD COLUMN via_assinada_enviada_em DATETIME NULL, ADD COLUMN via_assinada_enviada_para VARCHAR(20) NULL' },
  // v3.207.0: município com que a via foi assinada (divisa Açailândia × Itinga) — se mudar, a via fica desatualizada
  { label: 'pa_dossies.assinado_municipio', sql: 'ALTER TABLE pa_dossies ADD COLUMN assinado_municipio VARCHAR(80) NULL' },
  // v3.209.0: nº da TRT que estava no dossiê quando a via foi assinada (a TRT anexada entra no dossiê)
  { label: 'pa_dossies.assinado_trt', sql: 'ALTER TABLE pa_dossies ADD COLUMN assinado_trt VARCHAR(40) NULL' },
];

export async function runPaMigrations(): Promise<void> {
  for (const { label, sql } of PA_MIGRATIONS) {
    try {
      await pool.execute(sql);
      console.log(`[pa-migrations] OK: ${label}`);
    } catch (err) {
      const msg = (err as Error).message || '';
      if (/already exists|Duplicate/i.test(msg)) {
        console.log(`[pa-migrations] ja existe (OK): ${label}`);
      } else {
        console.error(`[pa-migrations] FALHA ${label}:`, msg.slice(0, 200));
      }
    }
  }
  for (const { label, sql } of PA_ALTERS) {
    try {
      await pool.execute(sql);
      console.log(`[pa-migrations] OK: ${label}`);
    } catch (err) {
      const msg = (err as Error).message || '';
      if (/Duplicate column/i.test(msg)) continue;
      console.error(`[pa-migrations] FALHA ${label}:`, msg.slice(0, 200));
    }
  }
}
