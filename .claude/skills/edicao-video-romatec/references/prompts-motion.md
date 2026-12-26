# Biblioteca de prompts de animação (Prompt Motion)

- **Fonte:** https://prompt-motion.com. É uma biblioteca pública e gratuita. O site autoriza copiar e adaptar os prompts, desde que o criador de cada um seja citado.
- **Trazida por:** José, em 26/12/2026.
- **O que tem:** os prompts mais úteis, com o texto completo.
- **Como guardar:** o crédito (@criador + link) fica em cada item. Não apague.

## Regras da Romatec (valem por cima de qualquer prompt abaixo)

1. **Renderizar:** HyperFrames, ou HTML com `seek(t)` + Playwright + ffmpeg (o próprio `<build>` dos prompts). **Nunca Remotion**, que é pago para empresa.
2. **Formato:** para Reels, troque `1920x1080` por **1080×1920**. Os prompts quadrados (1440×1440) servem para feed.
3. **Som e voz:**
   - Música: skill `musica-de-fundo` ou Mixkit (grátis). Nada da HeyGen nem da ElevenLabs sem o José.
   - Narração: voz aprovada (edge-tts `pt-BR-FranciscaNeural`).
   - Pronúncia: "Pê-tam" (PTAM), "cúbi" (CUB), "C.N.A.I." (CNAI).
4. **Dados:** troque marca, textos e números pelos reais. Os números dos exemplos ("+22%", "0 keyframes", "Opus 5.5", preços) **saem**. Nunca invente cliente, preço, CRECI ou resultado. Preço só com a condição confirmada pelo José.
5. **Fim do vídeo:**
   - Movimento segue `movimento.md` e `padrao-aprovado.md`.
   - No AvalieImob, use o `rodizio-estilos.md` (estilo diferente dos 2 últimos).
   - Todo vídeo termina com a **vinheta e o selo @avalieimob**.
   - Nome do empreendimento sempre "Condomínio de Chácaras Bom Jardims".
6. **Seguir à risca:** a lista "Banned" de cada prompt combina com o padrão aprovado: nada de partícula, brilho, lens flare ou crossfade genérico.
7. **Ordem de trabalho:** os prompts estruturados (`<inputs>`, `<direction>`, `<structure>`, `<build>`, `<start>`) pedem os insumos e mostram o roteiro e os quadros antes de renderizar. Mantenha essa ordem: o José aprova o roteiro e os quadros, depois renderiza.

## Qual prompt usar

| Vídeo que o José pediu | Prompt |
| --- | --- |
| Apresentar um serviço ou sistema (Romatec, AvalieImob, ZAYRA) em 30 s | 18 (explicativo em 5 cenas) |
| Mostrar o site ou uma tela do sistema em vídeo | 9 (sobrevoo 3D da página) |
| Demonstrar fluxo de app (cliques, telas, botões) | 7 (uma forma que vira cada tela) ou 11 (bolinha que atravessa a UI) |
| Lançamento de empreendimento ou de produto | 12 (filme de produto segundo a segundo) ou 13 (lançamento de 30 s com campos) |
| Marca com um elemento fixo que costura as cenas (o "A" do AvalieImob, o pin do mapa) | 10 |
| Reel só de frases fortes | 17 (tipografia cinética) |
| Corretor falando para a câmera | 28 (corte com legenda e gráfico; ver também a skill `video-use`) |
| Mostrar variedade técnica e estilo | 1 (showreel oficial) |

---

## 1. Showreel (template oficial)
Crédito: Prompt Motion · https://prompt-motion.com/templates/showreel

```
<direction>
A 15-second motion design showreel that proves you are a world-class motion designer. Concept: your pick (e.g. "ink becomes type becomes architecture"). Commit to it and name it in one line before you start. Every shot is made out of the previous one: shapes, type and color transform into the next scene instead of cutting or fading.
One typeface (Geist, Inter or a bold display face from Google Fonts), a palette of at most three colors plus black and white, one consistent camera language.
Show range: kinetic type, shape morphing, a 2D-to-3D moment, a data or UI moment, and an end title. Give each one an equal share of the time.
Banned: particle bursts, glows, lens flares, camera shake, RGB split, crossfades, generic gradients, bouncy easing, holds longer than half a second, anything that looks like a template.
</direction>
<structure>
120 BPM, something happens on every beat.
First bar: hook. Then one technique per bar, each flowing out of the last. Last full bar: the strongest moment. Final half bar: end title, and the final frame matches the first so it loops.
</structure>
<build>
1. One HTML file at 1920x1080. Every style is computed from time inside window.seek(t): no CSS animations, no timers, no state carried between frames.
2. Use spring and exponential easing written as functions of time. Blur follows speed and direction on fast moves.
3. Write a soundtrack in code with the Web Audio API (OfflineAudioContext): a kick on every beat, a riser into the last full bar, a hit on each scene change. Render it to WAV.
4. Render with Playwright at 60fps, 3 subframes per frame blended with ffmpeg tmix for motion blur, then mux the audio.
5. Before the full render, render one frame per beat and look at them. Fix anything cluttered, off the beat, overlapping or hard to read.
</build>
<start>
Tell me the concept and show a beat-by-beat storyboard, then build it without asking me anything else. Give me the final MP4.
</start>
```

## 2. Cena 3D em tempo real (template oficial)
Crédito: Prompt Motion · https://prompt-motion.com/templates/realtime
Troque o tema (a galeria) pelo assunto. Exemplo: as chácaras sobre o mapa.

```
<direction>
Build the Prompt Motion gallery, reimagined as a 3D space of video cards on curved walls, as one self-contained HTML page with three.js.
Style: soft daylight and white space in Prompt Motion's own: black and white, Geist, one orange accent.
The signature shot is the pull back where the corridors of cards resolve into the letters PROMPT MOTION seen from above. Build everything toward it.
Camera: a film camera, not orbit controls. Every shot uses one named move (dolly, crane, orbit, push-in, rack focus), eased in and out, and the camera never passes through geometry.
Light and materials: a key, fill and rim light with soft shadows, an environment map for reflections, fog for depth, physically based materials with varied roughness, ACES tone mapping. Nothing should look like a default material.
Motion: things react to each other (what's hit moves, what's near lights up), driven by springs or simple physics, never linear tweens.
Banned: default materials and lighting, floating text labels, glows on everything, a slowly spinning object as the whole idea, anything that looks like a tech demo.
</direction>
<structure>
Shots, about three seconds each:
1. Macro on the edge of one card in soft light, then rack focus onto its playing video. 2. Dolly back: it's one of hundreds of cards on a gently curved wall; a wave of orange light runs along the wall and each card tilts slightly as it passes. 3. Crane up and over the wall: behind it, more walls form corridors. 4. One card unhinges, swings toward the camera with weight and settles; its text lifts off as 3D type, line by line. 5. The signature shot: pull far back and up. 6. Settle on the wordmark and the URL.
</structure>
<build>
1. One HTML file, three.js from a CDN, no build step. Model everything in code; no downloaded models.
2. Use MeshPhysicalMaterial, a PMREM environment from RoomEnvironment, soft shadows, ACES tone mapping and antialiasing. Add depth of field only on shots that need it.
3. Hold 60fps on a laptop.
4. Add a ?render mode where every frame is computed from time (seeded randomness, no clock), so it can be captured with Playwright into an MP4.
5. Capture one frame per shot, look at it, and fix anything flat, aliased, clipping or hard to read.
</build>
<gotchas>
Set shadow bias, or surfaces get striped acne. Keep near and far planes tight, or distant surfaces flicker. Seed every random number, or the render won't match the preview.
</gotchas>
<start>
Describe the signature shot and the shot list in a few lines, then build it without asking me anything else.
</start>
```

## 7. Uma forma que vira cada tela do app
Crédito: @twoclipping · https://prompt-motion.com/twoclipping-5cba86

```
<inputs>
Ask me for: 8 to 12 UI states I want the shape to become (e.g. button, loader, player, slider, toggle, tabs, chart, command palette, toast), pure black and white or one accent color, and a royalty-free song around 120 BPM (e.g. Mixkit, free for commercial use).
</inputs>
<direction>
Dribbble-level UI motion. One shape, never cut: every state is the same element morphing its size, radius and color while its content swaps with a short blur. A cursor drives every change with real clicks and drags. Light warm-gray canvas, black and white components, one clean UI font (Geist). Springs everywhere, a tiny overshoot at most. The camera zooms so each state fills the frame. The last frame is the first frame, so it loops.
Banned: bouncy easing, particle bursts, glows, gradients on UI chrome, mismatched icon strokes, dead time, anything that looks like a template.
</direction>
<structure>
120 BPM, 7 bars, something happens on every beat.
Button → loader → check → dynamic island → music player with a play/pause morph → scrub the progress bar → it becomes a volume slider that stretches when dragged past max → a toggle flips on the beat → the knob becomes a liquid tab indicator → the tabs open into a chart that draws itself, with a tooltip on hover → it collapses into ⌘K → type to filter → enter → toast → back to the button.
</structure>
<build>
1. One HTML file, square 1440x1440. Every style is computed from time inside seek(t): no CSS transitions, no timers, no state carried between frames.
2. Springs are closed-form step responses. A value that changes target many times is the sum of one spring per change, so it stays a pure function of time.
3. The tab indicator's two edges ride different springs, so the leading edge stretches ahead of the trailing one. Same trick for the toggle knob.
4. Drags are direct manipulation: while the cursor is held, the value is computed from its position. On release it springs back from wherever it was.
5. Analyze the song with numpy for the beat grid and start on a downbeat. Place every UI sound by its measured peak.
6. Render with Playwright: 4 subframes per frame, blended with ffmpeg tmix for motion blur at 60fps.
7. Render one frame per beat before the full render. Fix anything off the grid, cramped or hard to read.
</build>
<gotchas>
Never put will-change on anything the camera scales or the text renders blurry. Text that swaps inside a morphing container needs its own enter and exit timing or it overlaps. Make the last frame identical to the first, cursor position and speed included, or the loop stutters.
</gotchas>
<start>
Ask me for the inputs, then show me the state list on the beat grid before you write any code.
</start>
```

## 9. Sobrevoo 3D de uma página (site ou tela do sistema)
Crédito: @twoclipping · https://prompt-motion.com/twoclipping-d89be5
Bom para o site do AvalieImob, o portal do Bom Jardims ou uma tela do CRM. Capture a tela com Playwright (ou com a skill `romatec-conferir-tela` / `avalieimob-conferir-tela`). Use só dados fictícios.

```
<inputs>
Ask me for: my landing page link, my brand name and logo mark, a two-part closing line (a statement, then a short italic tail), and a 15 second track (optional).
</inputs>
<direction>
A 14.5 second 3D fly-over of my landing page. The page lies flat on a bright studio floor with a soft wide shadow around it and 24px rounded corners. One continuous camera, never a cut: it starts low over the hero and glides backwards down the page at one steady speed while looking up it, rises straight overhead to show the whole page as one strip, dives into the hero and lands it as a card under a two-line title. Focus is razor thin in front of the subject and almost none behind it, so everything near the lens melts. Cards float a little above the page with soft shadows; photos, chips and the testimonial lift off and stand up toward the lens as the camera passes them. Small tiles of my logo lift off beside the hero button and stay with the film until the end card.
Banned: cuts, crossfades, stops or surges in the glide, the camera turning or swinging sideways, zooming in and back out, glows, any text laid over the page before the end card.
</direction>
<structure>
14.5 seconds: flight 0-8.2s, rise 7.75-9.25s, overhead 9.25-9.47s, dive 9.47-9.97s, title card 9.97-14.5s. Every section passes through at the same steady speed, each one sharp as it crosses the middle of the frame and soft below it. The glide eases in from rest, doubles to cruising speed after the hero, and eases off as the footer arrives. The dive lands the hero as a wide card with rounded corners; a badge (logo + brand) fades in, then line 1 one word at a time, then the italic tail, each word rising out of a small blur.
</structure>
<build>
1. Open my link in headless Chromium (Playwright), device scale 2, scroll to the bottom once so lazy images finish. Mark the pieces that lift (cards, mockups, chips, photos, the hero button) with data-layer. Screenshot the full page with them hidden, then each piece alone on a transparent background, and save every piece's page position to a JSON.
2. One WebGL2 film page, every frame computed from time inside seek(t). The page is a textured quad on the floor and each piece its own quad at its height. Use mipmaps and anisotropic filtering or the far text shimmers.
3. Drive the camera from one speed curve integrated into the page position, never from position keys.
4. Depth of field per pixel, stronger in front of the focus than behind it. Keep the focus on whatever crosses the middle of the frame.
5. A lifted piece stands up by turning about its own middle and casts a soft shadow on whatever is under it.
6. Rise: zoom out in log scale with a smooth trapezoid speed. Dive: log scale on a quadratic ease in-out; a rounded-rect mask morphs from the full page to the hero.
7. Render with Playwright on the GPU at 60fps with subframes for motion blur, H.264 MP4. Whooshes on the rise and the dive, a hit on the title card.
</build>
<gotchas>
Pieces that fade out with transparency show whatever is behind them, so fade them into the haze colour first. Keep most lifts tiny and lock the page before timing anything. Before the final render, check that the speed down the page never dips and the zoom never turns into a zoom-in during the flight.
</gotchas>
<start>
Ask me for the inputs, capture my page, then show me stills at 0, 1.6, 2.5, 5, 6.5, 9.3 and 11 seconds before you render.
</start>
```

## 10. Um ponto que costura todas as cenas (elemento fixo da marca)
Crédito: @ultimaxbt · https://prompt-motion.com/ultimaxbt-bbebf5
Para a Romatec: o ponto pode ser o pin do mapa do Bom Jardims ou o "A" do AvalieImob. Os textos do exemplo ("+22%", "Opus 5.5", "0 keyframes") saem e entram fatos confirmados.

```
<inputs>
Ask me for: a short label for the opening toggle, one hero word, a percentage for the graph, the text for the final card, one accent color, and a track with a clear beat.
</inputs>
<direction>
A 2D motion design film. Use a warm off-white canvas, near-black backgrounds, bold typography and one vivid accent. The accent dot connects every scene: it starts in the UI, becomes the dot over a letter, traces a spring graph, grows into a shape and returns on the end card. A cursor makes the opening click feel real. Keep the motion sharp and controlled, with small spring overshoots and no dead time.
Banned: stock footage, gradients, glows, particle bursts, random transitions and motion that isn't connected to an element already on screen.
</direction>
<structure>
Around 15 seconds, with a visual change on every major beat.
Open: a cursor clicks the toggle; the letters bend and move until only the hero word remains, with the dot above the "i".
Spring: the dot jumps onto a graph; its path draws a spring response, overshoots and settles beside the callout.
Shape: the dot grows into a circle that fills the frame; a rounded square rotates inside it, then stretches into a pill; the scene contracts to a single dot.
Type: key words orbit the dot, then open out into a field of tiny dots.
Reveal: the halftone field expands and flips, revealing the final card.
Return: the dot moves back through the scenes; the final frame matches the first so it loops.
</structure>
<build>
1. One HTML file at 60fps. Compute every visual from time inside seek(t).
2. Use closed-form springs for the toggle, the dot and the graph. Draw the graph from the same spring function that moves the dot.
3. Animate letters individually; keep the dot attached to the "i" until it jumps.
4. Make the circle, square and pill different states of the same shape.
5. Place the orbiting words along a circular path, then hand the frame to the halftone grid, whose dot sizes respond to the accent dot.
6. Sync the click, the landing, the graph peak, the shape changes and the final title to measured beats. Render one frame per beat before the full export.
</build>
<gotchas>
The graph and dot must follow the same motion or the spring will feel fake. Keep the accent consistent across every scene. Give outgoing and incoming text separate timing. When a shape fills the screen, scale it past all four corners. Match the first and last frames to avoid a loop stutter.
</gotchas>
<start>
Ask me for the inputs, then show me the beat map and four stills before building the full video.
</start>
```

## 11. Bolinha que atravessa a interface (fluxo de app em loop)
Crédito: @rossaxbt · https://prompt-motion.com/rossaxbt-94583b

```
<inputs>
Ask me for: a target value for the slider, three short notification messages, a reply to type, one accent color and a royalty-free track around 120 BPM.
</inputs>
<direction>
A 10-second 2D UI motion film. Near-black canvas with a faint dot grid, charcoal controls, sharp white text, one accent and a white ball that moves through the entire film. A real cursor makes the opening click feel physical; the ball guides each transition that follows. Move the camera through one continuous layout so every interaction fills the frame.
Banned: hard cuts, stock footage, glows, particle bursts, disconnected transitions, excessive bouncing and blurry text during camera moves.
</direction>
<structure>
Toggle: the cursor clicks a switch; its ball springs free and the camera follows it to a slider. Slider: the ball moves the knob; the fill and a value bubble follow to the target. Notifications: three cards arrive on their own beats. Reply: a "Reply" pill stretches into a text field and a keyboard rises. Keyboard: the ball strikes the keys while the reply appears, lands on Return, and the reply becomes a sent message. Return: the camera pulls back to show everything, the ball returns to the first switch, first and last frames match.
</structure>
<build>
1. One HTML file at 60fps; every visual computed from time inside seek(t).
2. All components in one world; one camera transform with position and log-space zoom.
3. The ball has one continuous route; closed-form springs for landings and a brief squash on impact.
4. The slider fill and number come from the ball's position.
5. Every key press has a fixed time; the reply shows the part typed by that moment.
6. Align every contact with measured beats and give each a subtle UI sound.
7. Render one still per beat, then the full film with Playwright; inspect fast moves and the loop boundary frame by frame.
</build>
<gotchas>
Never let the ball teleport between components. Keep the value bubble attached to the knob. The keys the ball presses must match the text in the field. Match the first and last frames to prevent a loop stutter.
</gotchas>
<start>
Ask me for the inputs, then show me the beat map and four stills before building the full video.
</start>
```

## 12. Filme de produto premium, segundo a segundo (18 s)
Crédito: @brainextends · https://prompt-motion.com/brainextends-e19ac3
O exemplo original é da Spotify. Use só a estrutura: palco escuro arredondado, um player ou barra fixa que liga as cenas, a peça-herói que nunca perde a identidade. Marca, artes e cores são as da Romatec. Não use a marca Spotify.

```
Create a complete, polished motion graphics product film from the following brief. Self-contained: no reference video or supplied assets required.
<deliverables> An 18-second MP4 at true 60 fps, with music and subtle sound effects. Complete editable source. Build, render, inspect, and refine the animation before delivering it. </deliverables>
<art_direction> A premium product film inside a large, nearly black rounded rectangular stage (about 80% of the canvas width and 75% of its height). Outside the stage, a soft atmospheric background in the brand colour. Inside: white primary type, muted grey secondary text, the brand colour for emphasis and controls, one clean sans-serif (Geist or Inter), consistent icon strokes, restrained shadows. Compact, centred compositions with lots of negative space. No outer caption, watermark (except the required brand seal) or progress counter. </art_direction>
<timeline> Write it second by second: about one visual idea per second, each one made from the previous one (icon grows into the identity, interface rises with a slight perspective tilt, cards withdraw into a list, a search types the hero's name, the hero expands, slides aside for its details, fills the stage with the brand colour, zooms toward the camera with motion blur, clears into a two-line statement, the supporting items converge into the logo, the logo settles beside the wordmark and the closing line, hold). </timeline>
<persistent_player> One narrow rounded bar near the bottom of the stage for most of the middle sequence (thumbnail, title, controls, thin progress track). It connects the shots and stays visually secondary. </persistent_player>
<motion_quality> Continuous acceleration and deceleration; critically damped springs, no repeated bouncing. Preserve the hero's identity and position through every handoff with match-position transitions, coordinated scaling, masked reveals and perspective. Outgoing titles leave before incoming ones take the same space. No particles, shockwave rings, lens flares, camera shake, or unrelated stock footage. </motion_quality>
<audio> Commercially usable music around 120 BPM, important entrances aligned with musical events, effects quieter than the music. </audio>
<implementation_and_validation> Deterministic animation driven by absolute time through async window.seek(t). True 60 fps, 3–5 temporal subframes per frame for restrained motion blur, stationary text sharp. Inspect contact sheets and moving playback; verify the full duration; fix defects before delivering. </implementation_and_validation>
```

## 13. Filme de lançamento de 30 s (com campos para preencher)
Crédito: @baran__robin · https://prompt-motion.com/baran-robin-12a52b

```
Create a 30s launch film for [BRAND] using code-driven motion graphics. Use [URL] for logos, colors, product visuals, UI and videos.
STYLE: Premium minimalist design, black backgrounds, bold white typography, brand accents, kinetic text, smooth easing, motion blur, explosive transitions.
TIMELINE:
0–3s: Animate each letter with unique materials. Assemble the wordmark, explode into a moving video wall.
3–7s: Fast zooms, bold headlines, bouncing feature icons. Dive through one icon.
7–11s: Animated product demos. Split typography to reveal footage.
11–16s: Show a key interaction. One click triggers a glowing wave revealing before/after side by side. Spiral visuals into the logo.
16–19s: Transform text into flowers, water and stone. Two fingers tap four tiles on consecutive beats, revealing words.
19–27s: Rapid feature showcases, creative transitions, short action headlines.
27–30s: [SLOGAN], animated logo and URL.
AUDIO: 120 BPM groove, beat-synced cuts and custom SFX.
```

## 17. Tipografia cinética (reel só de frases)
Crédito: @techhalla · https://prompt-motion.com/techhalla-90b8ec
Troque as 6 frases, a paleta (use verde #0C3320 e dourado #C9A84C) e o @ do fim.

```
You are a world-class motion designer doing a 20.00s kinetic identity bumper. Showreel stakes.
DURATION: exactly 20.00 seconds. LOOPABLE: frame 0 == last frame.
FORMAT: one HTML file. 60fps.
PALETTE (strict): background, one main accent, one second accent, white only for primary readable type. No other hues. Accents may misregister (print offset) by 2–4px on impact frames only.
TYPE SYSTEM (use all three): 1) display ultra-condensed black (Archivo Black) — 1–4 words max; 2) urban grotesque (Syne ExtraBold) — secondary hits; 3) mono (IBM Plex Mono Medium) — small labels only. Tracking: display −40 to −80; mono +20.
MESSAGE (locked): six beat hits in order, the last one the @handle. Supporting mono crumbs of ≤18 characters, never full sentences.
NARRATIVE ARC: cold open (first line slams in from below with spring overshoot) → thesis A (letters scramble with a seeded shuffle, then snap on the beat) → thesis B (replaces it through a mask made of the outgoing letterforms) → proof flash (rapid stack; one short typed block crossed by a strikethrough that becomes an underline) → brand lock (the handle centred with a custom bracket mark) → settle and loop.
TECHNIQUES (required): seek(t) pure function of time; closed-form springs stacked per target change; per-glyph spring (y, opacity, blur) with a 125 ms stagger at 120 BPM; print misregistration only on accent frames; mask reveal from the outgoing word's outlines; one orthographic camera with only punch-ins and smash-pans on beats; 4 subframes per frame for motion blur; something lands on every beat for the first 16 beats; export one still per major beat and fix cramped type before the full render.
BANNED: brains, robots, sparkles, soft gradients, bouncy cartoon easing, particle explosions, stock futuristic HUD, long paragraphs, extra slogans, purple/blue neon, glassmorphism.
```

## 18. Explicativo de negócio em 5 cenas (30 s)
Crédito: @alex_prompter · https://prompt-motion.com/alex-prompter-1ea044
É o mais útil para a Romatec. Preencha o colchete com fatos confirmados.

```
Adopt the role of an expert motion designer. Build a 30-second animated explainer for my business as a single HTML page. 5 scenes. The customer's problem, what I do, how it works in 3 steps, one proof point, and my name at the end. Bold text, smooth transitions, my brand colours. My business [DESCRIBE WHAT YOU SELL, WHO IT'S FOR AND YOUR COLOURS]
```

## Prompts curtos (o resultado varia muito; para controle, prefira os estruturados acima)

| # | Uso | Prompt | Crédito |
| --- | --- | --- | --- |
| 3 | Showreel viral (o mais copiado do site) | `make a dynamic 15-second motion graphics video that shows what an incredible motion designer you are, like it's your showreel for a résumé. go all out.` | @stephanlivera · prompt-motion.com/stephanlivera-df17a2 |
| 4 | Showreel de agência | `make a dynamic 30-second motion graphics video that shows what an incredible motion designer you are, create all graphics from scratch as if you were a niche branding agency for startup founders, like it's your showreel for a résumé. go all out.` | @jacksonfall · prompt-motion.com/jacksonfall-54b2ac |
| 6 | Apresentar um produto real com as telas dele | `Make a dynamic 30-second motion graphics video that shows what an incredible motion designer you are, like it's your showreel for a résumé. go all out. Make it a video to introduce [URL]. Use actual product screenshot/logo/assets. Must have music and motion must match the music. Do it like a real professional production video, not like a demo or prototype. Avoid using screenshots as raw; break them down into components/icons so we can animate those too. Make the motions more juicy.` | @HO_BA · prompt-motion.com/ho-ba-f3f0e9 |
| 14 | Teaser da próxima função (a partir do roadmap) | `look at my product roadmap and make a dynamic 15-second motion graphics video that teases the next feature release. go all out and hold nothing back` | @robj3d3 · prompt-motion.com/robj3d3-b18fad |
| 15 | Revelação lenta do logo | `Create an impressive motion design video of a slow-reveal transition that assembles and eventually reveals the [BRAND] logo.` | @tdinh_me · prompt-motion.com/tdinh-me-815acb |
| 19 | Explicar um conceito, cada explicação num estilo | `A video explaining [CONCEPT], where every explanation has a radically different video style, make this self-referential & clever & fast moving.` | @emollick · prompt-motion.com/emollick-8661a8 |
| 20 | Linha do tempo histórica | `make a video highlighting key moments in the history of [TEMA].` | @kloss_xyz · prompt-motion.com/kloss-xyz-fe0c31 |
| 22 | Animação "desenhada à mão" em 1ª pessoa | `make a hand-drawn stop-motion animation; story: you're [MARCA] and explaining yourself in 1st person` | @_nikolajankovic · prompt-motion.com/nikolajankovic-ce4ff4 |
| 25 | Cena ilustrada animada | `4 seasons passing outside a train window, a cozy carriage, a cup of coffee on the table, Grand Budapest Hotel style` | @itsolelehmann · prompt-motion.com/itsolelehmann-e47532 |
| 26 | Tour 3D explicativo | `show me what goes on inside [LUGAR].` | @Sayan_shanky · prompt-motion.com/sayan-shanky-f850d8 |
| 28 | Corte de vídeo de pessoa falando | `Cut a raw talking-head clip into a punchy, fun edit with subtitles, graphics and music` | @sab8a · prompt-motion.com/sab8a-364a5a |

## Prompts deixados de fora

- **8, filme de lançamento estilo keynote com efeito de vidro** (@twoclipping · prompt-motion.com/twoclipping-221cab). É longo demais para guardar aqui; abra o link quando precisar.
- **16, anúncio com estilo de gravura** (@LexnLin · prompt-motion.com/lexnlin-038035). Copia a marca de terceiros.
- **21, 23 e 27**. Estão em chinês e são de teste de modelo.
- **24, jogo dentro de uma pintura**. É um jogo, não um vídeo.
- **29 a 32**. Repetem o prompt viral do item 3.
- **"Derivative concept explainer"**. A página deu erro 404.
