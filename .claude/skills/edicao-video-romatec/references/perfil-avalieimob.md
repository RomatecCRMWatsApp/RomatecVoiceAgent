# Perfil AvalieImob (vídeos de divulgação)

Ler só quando o vídeo for do AvalieImob. Não repetir aqui preço ou número que muda: buscar na fonte.

## Fontes de dados (conferir antes de falar ou escrever qualquer número)
- Preços e dias de teste: `backend/services/planos.py` (fonte única; o site, a cobrança e o robô leem dela).
  Rodar `tests/test_planos_fonte_unica.py` ajuda a achar texto fixo divergente.
- Módulos que existem de fato: `CLAUDE.md` do repositório (histórico de versões). Não anunciar o que não existe
  (o próprio CLAUDE.md lista frases já removidas por prometerem demais: "mais completa do Brasil",
  "conformidade total", "IA treinada na NBR", "80% dos PTAMs", cálculo automático de VLF, bancos parceiros).
- Contato: o WhatsApp e os registros do responsável técnico vêm do dono; não inventar CRECI/CNAI/CFT.

## Marca
- Cores: verde profundo `#0C3320`, dourado `#C9A84C`, creme `#F3F1E6`.
- Logo: monograma "A" verde sobre quadrado dourado (`frontend/public/icon-512.png`; geometria em `frontend/src/components/brand/BrandMark.jsx`); banner `frontend/public/brand/og-banner.png`.
  Não redesenhar o logo.
- Tipografia: títulos Playfair Display (serifa), texto Inter.

## Onde os vídeos ficam
- Arquivos: `frontend/public/video/apresentacoes/` (nome original, capa `.jpg` do quadro de 1,5 s via ffmpeg).
- Aba Divulgação do painel (`DivulgacaoPage`) lista os vídeos (`VIDEOS`) com mensagem pronta e link com UTM.
- Toda entrega que vai para a `main` segue o versionamento do CLAUDE.md (build-number, `releases.json` com
  `publico: "interno"` para material de divulgação).

## Regras de conteúdo
- Apresentadora/mascote gerada por IA leva o aviso na tela ("Apresentadora virtual (IA)").
- Nada de "garantido", "aprovado pelo banco", "valida no cartório" ou norma inventada.
- Prazo de teste e preço: exatamente os de `planos.py` no dia da gravação; se mudar depois, o vídeo precisa ser refeito.
- Nada publicado sem o "pode" do dono.
