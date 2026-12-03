# Fionda d'Acciaio

Giorno 16 di "Videogiochi della mia infanzia" (dicembre 2026, un gioco al giorno). Genere fionda e fisica: tiri
mini-mecha da combattimento con una fionda d'acciaio contro le fortezze che i kaiju hanno costruito su una costa in
tempesta, di notte, tra neon, pioggia e fulmini. Legno, vetro e pietra crollano davvero (fisica a corpi rigidi),
ogni livello ha i suoi kaiju da abbattere e un numero limitato di mecha; 1-3 stelle in base al punteggio, ogni mecha
avanzato vale 10.000 punti.

- **Come si gioca**: trascina (dito o mouse, da qualunque punto dello schermo) per tendere l'elastico, la linea
  tratteggiata mostra la partenza del tiro; rilascia per lanciare. In volo tocca lo schermo (o il bottone a destra
  sul telefono, o Spazio) per l'abilità. R ricomincia, P/Esc pausa, M audio.
- **Mecha** (`MECHA` in `src/sim.ts`): Recluta (pugno a razzo), Sciame (si divide in tre droni, spacca il vetro),
  Saetta (scatto, spacca il legno), Ordigno (esplode quando tocchi o da solo dopo l'urto), Cargo (sgancia una mina
  che cade dritta), Falce (torna indietro come un boomerang), Titano (pesantissimo, schianto verso il basso). Ogni
  mecha nuovo ha la sua scheda la prima volta.
- **Kaiju**: piccolo, medio, grassone, con elmo di pietra o d'acciaio; boss di fine mondo Granchiomante e Re Fulmine
  (corazzati: le macerie li scalfiscono appena, servono colpi diretti ed esplosioni). Bidoni tossici che esplodono.
- **Livelli** (`src/levels.ts`): 2 mondi × 10 (Il Porto, Le Scogliere), il decimo con il boss. Menù missioni con le
  stelle, salvataggio in localStorage (`fionda-acciaio-save`), il mondo 2 si apre finendo l'1-10.
- **Classifica**: quella condivisa della serie (`src/scores.ts`, GAME = `fionda-acciaio`), punteggio = somma dei
  record di tutti i livelli; floor = stelle totali, combo = livelli vinti. Nick facoltativo e pubblico; a podio come
  da spec della serie (`../tools/classifica.md`), chi non ha nick è "Kaiju #TAG". In piccolo sul titolo, intera a
  fine livello (anche sul telefono in orizzontale).

## Codice

- `src/sim.ts`: simulazione pura senza DOM, planck.js a passo fisso 1/60 (deterministica): danni dagli impulsi di
  contatto (moltiplicatori per mecha e materiale), esplosioni, abilità, turni, punteggio, fotografia (`snapshot`) per
  ricostruire il mondo.
- `src/bot.ts`: il bot prova decine di tiri (angolo, potenza, momento dell'abilità) su copie del mondo e sceglie il
  migliore. È un generatore: nel browser si spalma sui fotogrammi.
- `src/render.ts`: canvas 2D, fondale dipinto in parallasse, costa e mare animato, texture dei blocchi generate nel
  codice (con crepe), sprite dipinti, schegge, polvere, esplosioni, pioggia, fulmini, camera che segue il tiro e
  trema, rallentatore sull'ultimo kaiju. Disegno interpolato tra i passi di fisica.
- `src/main.ts`: schermate, input, camera, HUD, salvataggio, bot. `src/audio.ts`: musica synth notturna (diversa per
  menù e mondi), pioggia, tuoni ed effetti, tutto Web Audio.
- Arte: Codex image_gen (`art/raw/all.sh`, prompt in `art/raw/gen.sh`, stile da `art/raw/style.png`), ritagli in
  `public/art` con `tools/art.sh` (uv, chroma key magenta).

```sh
bun install
bun run dev      # build + http://localhost:5373
bun run check    # typecheck
bun run sim      # il bot gioca tutti i livelli senza grafica (bun run sim -- 9 10 per alcuni)
bun run sim -- --stars   # rigenera src/stars.json (soglie) e src/solutions.json (tiri del bot)
bun tools/stable.ts      # ogni livello sta in piedi da solo
bun run art      # ritaglia gli sprite da art/raw
bun run build && bun tools/shots.ts      # screenshot headless in shots/ (classifica finta) [+ itch/screens/01-titolo]
bun run build && bun tools/botcheck.ts   # il bot del browser vince ogni livello (Chromium headless, ×6)
```

Per i test e i video: `?livello=N` (parte dal livello N), `?bot` (gioca da solo con mira calcolata e passa al
livello dopo), `?touch` (barra del telefono da desktop), `?tutti` (tutti i livelli sbloccati), `?shot` (niente HUD),
`?verticale` (niente avviso "gira il telefono"). `window.__fa`: `state()`, `start(n)`, `fire(gradi, potenza)`,
`ability()`, `fast(n)`, `sim()`.

Telefono: in orizzontale il campo è a sinistra e la barra con il bottone dell'abilità a destra; in verticale c'è
l'avviso "Gira il telefono" (con "Gioca lo stesso").
