---
name: imagem-para-prompt-json
description: Recebe uma imagem de referência e devolve um "código JSON" estruturado com toda a estética da cena (tipo, proporção, cenário, iluminação, paleta, sujeito, câmera, textura, humor), pronto para colar em gerador de imagem/vídeo (Google Flow, ChatGPT/DALL-E, Buzzy/Seedream, Midjourney). Depois recria a MESMA estética trocando o sujeito ("coloque esse JSON nessa outra pessoa/produto"). Usar quando o José mandar uma imagem e pedir "extrai o JSON dessa imagem", "faz o mesmo prompt", "pega a estética dessa foto", "recria essa cena com outra pessoa".
---

# Imagem → prompt JSON (estética reutilizável)

Procedimento que o José viu num reel (@edusites, 31/12/2026): a pessoa manda uma foto, pede "extrai o código JSON dessa imagem", e o ChatGPT devolve um JSON que descreve toda a composição visual. Esse JSON vira um **prompt reutilizável**: cola num gerador e recria a MESMA estética (iluminação, paleta, enquadramento, clima) trocando só o sujeito. É descrição estruturada da cena, não cópia da pessoa.

## O que a skill faz

1. **Lê a imagem** que o José mandar (ou um caminho/arquivo).
2. **Analisa a composição** olhando a imagem de verdade (não adivinha): tipo de foto, proporção, cenário, iluminação, paleta de cores, sujeito, roupa, pose, câmera/lente, textura e humor.
3. **Devolve o JSON** no schema de `references/schema-estetica.json`, em um bloco ` ```json ` pronto pra copiar.
4. **Se o José pedir a variante** ("coloca nessa outra mulher", "nesse produto", "num homem"), devolve um 2º JSON com `subject` trocado e TODO o resto (scene/lighting/palette/camera/mood) mantido — é o passo 2 do reel.

## Como responder (passo a passo)

1. Abra a imagem com a ferramenta Read (visão). Se vier como arquivo no chat, use o caminho que o harness informar.
2. Olhe cada bloco do schema e preencha com o que **realmente aparece** na foto. Campo que não dá pra ver fica com `"indefinido"` — nunca inventar logradouro, marca ou identidade de pessoa real.
3. Escreva os valores **em inglês** (os geradores entendem melhor): "elegant home office", "warm golden hour light", "clean girl aesthetic". Exceção: se o José pedir em português, responda em português.
4. Entregue o JSON num bloco de código, com uma linha curta em PT-BR antes ("Estética extraída — cole no Flow/ChatGPT/Buzzy:") e nada depois.
5. Pergunte de ação no fim: "Quer que eu troque o sujeito (ex.: por um homem / por um produto) mantendo a mesma estética?"

## Schema (resumo — completo em references/schema-estetica.json)

```json
{
  "image_type": "photorealistic lifestyle photograph",
  "aspect_ratio": "4:5",
  "scene": {
    "location": "elegant feminine home office",
    "setting_details": "wooden desk, laptop, pink tumbler, notebook, plants",
    "style": "clean girl aesthetic, cozy luxury",
    "background": "soft blurred shelves with books and decor",
    "lighting": "warm natural ambient golden-hour light, soft shadows",
    "color_palette": ["cream", "off-white", "beige", "soft pink", "gold", "warm brown"],
    "atmosphere": "calm, productive, aspirational"
  },
  "subject": {
    "description": "young adult brunette woman",
    "appearance": "natural, elegant, approachable",
    "hair": "dark brown, loose natural waves",
    "wardrobe": "striped knit sweater, delicate gold jewelry",
    "makeup": "soft natural makeup, pink lips",
    "pose": "seated at desk, hand near laptop, slight smile toward camera",
    "expression": "confident and friendly"
  },
  "camera": {
    "angle": "eye-level, slight three-quarter",
    "lens": "50mm look, shallow depth of field",
    "focus": "sharp on subject, soft bokeh background",
    "framing": "waist-up portrait"
  },
  "render": {
    "texture": "realistic skin, natural hair strands, fabric detail",
    "quality": "high detail, photorealistic, no artifacts",
    "mood": "productive, feminine, elegant"
  },
  "negative": "no text overlays, no watermark, no distortion, no extra fingers"
}
```

## Trocar o sujeito (passo 2 do reel)

Quando o José mandar outra imagem/pessoa e disser "põe o JSON nessa", ou pedir "faz com um homem / com um corretor / com esse imóvel":
- Mantenha `scene`, `camera`, `render`, `color_palette`, `lighting` do JSON original.
- Reescreva só o bloco `subject` (ou troque por `product`/`property` quando for objeto/imóvel).
- Entregue o JSON novo. Assim a estética fica igual e só o protagonista muda.

## Regras da casa (AvalieImob / Romatec)

- **Nunca** descrever a identidade de pessoa real reconhecível (nome, "a Fulana", rosto específico). Descreva genérico: "young adult woman", "middle-aged man". Impersonação é proibida.
- **Nunca** inventar endereço, marca, placa ou dado real que não esteja visível na foto — use `"indefinido"`.
- A skill só **gera o prompt (JSON)**. Gerar a imagem/vídeo é noutra ferramenta:
  - **Google Flow** (flow.google.com) é do José, pago — ele usa por conta.
  - Dentro da nossa casa, cena gerada por IA sai pela skill **buzzy-video** (paga por crédito) — sempre com prévia do custo e "sim" do José antes de gastar; cena gerada NUNCA passa por foto real de empreendimento.
- Se a foto for de cliente/empreendimento real, extraia só a ESTÉTICA (luz, paleta, enquadramento); não reproduza a obra como se fosse outra.
- **Supervisório compartilhado:** essa skill serve às 4 plataformas (Romatec CRM, AvalieImob, ZAYRA, Romatec_Dev) — mesmo procedimento em todas.

## Exemplo de uso

José: *[manda foto de uma sala de estar iluminada]* "extrai o JSON dessa imagem"
→ Claude abre a foto, preenche o schema com o que vê (location: "modern living room", lighting: "soft daylight from large window", palette: ["warm grey","beige","walnut"]...), devolve o bloco JSON + "Quer que eu troque o sujeito mantendo a estética?"
