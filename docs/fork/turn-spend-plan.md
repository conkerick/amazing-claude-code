# Plan pendiente de `feat/turn-spend`

Acordado el 2026-12-24, sin empezar. Solo del fork: no va en la rama ni en su PR. Qué hace hoy la función está en
`.claude/rules/turn-spend.md` de la rama; su estado, en `repo-workflow.md`.

**Este archivo se borra al terminar de implementarlo** (paso 10).

## Qué se quiere

| Línea | Hoy | Con el interruptor encendido | Apagado (por defecto) |
|---|---|---|---|
| El agente termina el trabajo | Tiempo, tokens y gasto | Igual que hoy | Solo el tiempo |
| La persona lo para | Tiempo, tokens y gasto hasta ahí | Igual que hoy | Solo el tiempo |
| Intermedia, con subagentes aún trabajando | Tiempo, tokens y gasto | **Solo el tiempo** | Solo el tiempo |
| El CLI se cierra sin dar un `result` | Solo el aviso | Igual que hoy | Solo el aviso |

- Dentro de la cifra: el hilo principal, los subagentes y la revisión de cada acción en modo `auto`.
- Fuera de la cifra: la sugerencia del siguiente mensaje. Hoy se cuela en la línea del turno siguiente.
- Hoy no hay interruptor: las cifras salen siempre.

## El fallo que hay que corregir primero

La sugerencia (`--prompt-suggestions`, el texto gris del campo) es otra petición al acabar el turno, con toda la conversación
como entrada. El CLI la suma a `modelUsage` después del `result`, así que `countSpend` la carga al **turno siguiente**.

Medido en 2.1.357 con el mismo mensaje («Responde solo: listo»), modo de permisos normal:

| | Crecimiento de `modelUsage` | `usage` del propio turno |
|---|---|---|
| Con sugerencias | 58.1k / 77 | 28.9k / 4 |
| Sin sugerencias | 28.9k / 4 | 28.9k / 4 |

- Visto en vivo con `0.13.79-fork.6859fc6`: «listo» marcó 75.4k / 54; en el transcript, 37.7k / 4.
- No se nota en el primer turno de un proceso, ni cuando el turno siguiente empieza solo (no hay sugerencia entre medias).
- Mientras no se corrija, con las sugerencias desactivadas en los ajustes la cifra sale bien.

### Enfoque

Pedir `get_session_cost` entre turnos y tomar esa cifra como punto de partida del siguiente. Probado: justo tras el `result`
devuelve el mismo total que él, y después de la sugerencia ya la incluye.

- La respuesta es un texto para personas (`Usage by model: … 71.7k cache read … ($0.1248)`): tokens redondeados a 0.1k y precio a
  cuatro decimales. El formato puede cambiar con el CLI.
- Si no se entiende o no llega: solo los tokens del propio turno, sin precio. Nunca una cifra inflada.

### Por decidir con el experto, antes de escribir código

1. Si hay una vía más sólida que leer ese texto.
2. Qué pasa si la persona escribe antes de que acabe la sugerencia: **sin medir**. Ver si el CLI la cancela y cuánto cobra.
3. Quién la pide y cuándo: al llegar `prompt_suggestion`, o antes de escribir el mensaje. No siempre llega una sugerencia aunque se
   haya pedido, y el envío del mensaje no debe esperar por esto.

## Pasos

1. `git fetch upstream` y `git merge upstream/main` en `feat/turn-spend` (ya subida: nunca rebase). Al escribir esto le faltaban
   5 commits; el PR 36 trae el interruptor que sirve de modelo.
2. Consultar al experto las tres cuestiones de arriba y medir la segunda.
3. Dejar fuera la sugerencia.
4. Quitar las cifras de las líneas intermedias. La del Stop las conserva aunque queden subagentes trabajando.
5. Añadir el interruptor:
   - en Ajustes → Apariencia, apagado por defecto. Modelo: `ClaudePreferences.timeline`, de la preferencia a `Appearance.tsx`;
   - textos en los diez idiomas;
   - solo decide si se dibuja. Se cuenta siempre: al encenderlo aparecen también las cifras de los turnos ya hechos;
   - el teléfono sigue lo elegido en el IDE, sin interruptor propio. El de la línea de tiempo no llega al teléfono: esta parte es nueva.
6. Tests y notas (`turn-spend.md`, `appearance.md`, `prompt-suggestions.md`).
7. Suites completas en Windows (solo los 34 fallos conocidos) y en Linux (ninguno).
8. Revisión del experto, enseñar el diff y esperar el permiso para el commit.
9. Con permiso, añadirla a `fork/test` con un merge encima, generar el zip y subir.
10. Borrar este archivo y, en el mismo commit de `main`, sus menciones en `repo-workflow.md` (la cola, la entrada de la rama y
    `docs/fork/` en «Divergencias», si queda vacía). Antes, pasar a esa entrada lo que siga haciendo falta: la pregunta para el PR.

## Casos límite que deben tener test

- Un mensaje después de una sugerencia: solo lo suyo.
- Un mensaje escrito mientras la sugerencia está en curso.
- `get_session_cost` sin respuesta, con error o con un texto distinto.
- Stop con subagentes en segundo plano: cifra hasta ahí, y la línea final incluye lo anterior.
- Cuenta perdida a mitad del trabajo (parada forzada, cambio de proceso): la línea final sale sin cifras.
- Interruptor encendido a mitad de una conversación.

## Dónde mirar

- `webview/src/feed/build.ts`: `countSpend`, `startCount`, `COUNT_LOST`, `case 'result'` (`stintOver`) y `case 'prompt_suggestion'`.
- `webview/src/feed/turnSpend.ts`: `spendStart`, `spendSince`. Se dibuja en `components/items/Rows.tsx`.
- `ClaudeSession.kt`: `control` (peticiones al CLI) y el envío del mensaje. `ClaudeSessionHub.kt`: `sendProcessStarted`.
- `mobile/feed.ts`: `withRunningTurn` y la corrección a mano que describe el «Riesgo» de la rama en `repo-workflow.md`.

## Comprobado en vivo (2026-12-24)

- Coinciden con el transcript: tras retroceder, tras volver de la terminal y el turno que cierra el trabajo de los subagentes.
- También vistos: Stop, modelo custom (tokens sin precio) y teléfono.
- El modo `auto` suma mucho (518k frente a 141k del transcript): es el modelo que revisa cada acción. Es gasto real.
- Comparado con CC GUI 0.7.2: no cuenta los subagentes y repite mensajes en las líneas intermedias. No sirve de referencia ahí,
  pero acertó en «listo», que es donde falla la nuestra.

## Antes del PR

El mantenedor llama «ruido» a los tokens y el precio bajo cada turno (`resultOutcome`), y no hay issues ni discusiones donde
consultarle. La pregunta va en la descripción:

> Your comment in `resultOutcome` calls tokens and price noise under every turn, so this is off by default, with a switch in
> Settings → Appearance. Would you take it this way, or would you rather keep it out?

> In `auto` permission mode the input is much larger than the transcript suggests: the CLI also counts the model that reviews
> each action.
