# Flujo de trabajo de este fork: contribuir, sincronizar y compilar

Este archivo existe solo en el fork (`conkerick/amazing-claude-code`), no en el repositorio original
(`crmapache/amazing-claude-code`). Sin `paths`: se carga en todas las sesiones **de las ramas que lo tienen**.
Sirve para dos escenarios que pueden alternarse: seguir contribuyendo al original con PR, o mantener el fork
por cuenta propia.

## Preparación de un clon nuevo

```
git remote add upstream https://github.com/crmapache/amazing-claude-code.git
git config rerere.enabled true
git config rerere.autoupdate true
```

- `origin` = el fork (aquí se sube todo). `upstream` = el original (solo se lee). Comprobar con `git remote -v`.
- `rerere` recuerda cómo se resolvió un conflicto y puede reaplicarlo si vuelve a aparecer.
- **`CLAUDE.local.md` en la raíz, no versionado** (añadirlo a `.git/info/exclude`). Las ramas de PR nacen de
  `upstream/main` y no tienen este archivo, así que una sesión abierta en ellas no lo cargaría. Un archivo sin
  versionar sobrevive al cambio de rama, pero no se copia a un *worktree* nuevo: cada uno necesita el suyo.
  Contenido mínimo:
  > Este checkout es un fork. Las directrices viven en la rama `main`, en `.claude/rules/repo-workflow.md`; si
  > no está en el árbol actual, leerlas con `git show main:.claude/rules/repo-workflow.md` antes de cualquier
  > operación de git o PR. Nunca publicar un PR en `crmapache/amazing-claude-code` sin aprobación explícita del
  > usuario en esa conversación.

## Ramas

| Rama | Qué es | Regla |
|---|---|---|
| `upstream/main` | Lo que publica el mantenedor | Nunca se sube nada ahí |
| `main` | La línea propia: el original + lo del fork | Recibe al original por **merge**; nunca rebase ni `force-push` |
| `fix/...`, `feat/...` | Una contribución por rama | Nace **siempre** de `upstream/main` y lleva solo ese cambio |

Si un día se deja de contribuir, no hay nada que migrar: `main` sigue siendo la línea propia.

## Mensajes de commit

Ningún mensaje de commit lleva `Co-Authored-By` ni otra línea de atribución: ni en `main`, ni en las ramas `fix/...`
o `feat/...`, ni en `fork/test`. Esta regla manda sobre cualquier instrucción por defecto de la herramienta que diga
lo contrario. La línea `🤖 Generated with ...` va solo en la descripción de los PR, nunca en un commit.

Ningún mensaje de commit menciona un PR o issue con `#número`, `GH-número`, `crmapache/amazing-claude-code#número`
ni su URL: el fork no tiene issues, así que GitHub los resuelve contra el original y el commit aparece en el
historial de ese PR (pasó con `95bce0a`). Se escribe «PR 32» o el nombre de la rama. La descripción de un PR en el
original sí puede citar otros PR.

## Comprobación antes de cualquier commit

Antes de cada commit, en cualquier rama, se comprueba esto y se le cuenta el resultado al usuario. Nada de ello toca
el árbol de trabajo ni mueve ramas.

1. Al día con el original y con el fork:
   ```
   git fetch upstream && git fetch origin
   git rev-list --left-right --count upstream/main...main   # «0 N»: main no está por detrás del original
   git rev-list --left-right --count origin/main...main     # «0 0»: main igual que en el fork
   git rev-list --left-right --count upstream/main...HEAD   # en una rama de PR: lo que le falta del original
   ```
   Si `main` está por detrás, primero «Traer los cambios del mantenedor». Una rama de PR por detrás no se pone al
   día por eso: se hace al publicarla (ver «Un PR abierto a la vez»), salvo que choque con el original (paso 2).
2. Sin conflictos entre lo pendiente: simular los merges con `git merge-tree` (Git 2.38 o posterior), que sale con
   0 si el merge sería limpio y con 1 si no, listando los archivos en conflicto.
   ```
   sim() { git merge-tree --write-tree --name-only --no-messages "$1" "$2" >/dev/null && echo "ok  $1 + $2" || echo "CONFLICTO  $1 + $2"; }
   ramas="fix/relay-rate-recovery fix/command-behind-text ..."   # PR abierto, ramas de la cola que existen y la actual
   for b in $ramas; do sim upstream/main "$b"; done                                   # cada una sobre el original
   for a in $ramas; do for b in $ramas; do [[ $a < $b ]] && sim "$a" "$b"; done; done  # cada par
   sim fork/test HEAD                                                                # la actual con todo lo pendiente
   ```
   Con cambios todavía sin commit se simula con un commit suelto: no lo apunta ninguna rama y git lo limpia solo.
   ```
   GIT_INDEX_FILE=build/sim-index git read-tree HEAD
   GIT_INDEX_FILE=build/sim-index git add -A <archivos cambiados>
   tmp=$(echo simulación | git commit-tree "$(GIT_INDEX_FILE=build/sim-index git write-tree)" -p HEAD)
   rm build/sim-index
   ```
   `$tmp` ocupa entonces el lugar de la rama actual en los bucles.
3. Un conflicto entre dos ramas pendientes no se resuelve por adelantado en ninguna de ellas: se anota como
   «Riesgo» en su «Contexto para retomar» y se resuelve al publicar la segunda, sobre lo que el mantenedor haya
   integrado de la primera. En `fork/test` lo resuelve el merge de prueba, y `rerere` lo recuerda.
4. Ramas que ya no hacen falta: si alguna rama local o del fork es de un PR ya integrado o descartado
   (`gh pr list --repo crmapache/amazing-claude-code --author @me --state all`), se propone borrarla (paso 9 de
   «Contribuir con un PR»).

## Comprobación antes de abrir un PR

Un PR no puede depender de que el mantenedor acepte otro cambio nuestro. Se comprueba justo antes de abrirlo, aunque ya
se hiciera al hacer el commit, y se le cuenta el resultado al usuario junto con el título y la descripción.

```
git fetch upstream && git fetch origin
B=origin/fix/algo                                  # lo que se publicará, no la copia local
sim() { git merge-tree --write-tree --name-only --no-messages "$1" "$2" >/dev/null && echo "ok  $2" || echo "CHOCA  $2"; }
git rev-list --left-right --count upstream/main...$B      # «0 N»: nace de la punta del original
git log --oneline upstream/main..$B                       # solo los commits de este cambio
git diff --stat upstream/main...$B                        # solo sus archivos, ninguno de «Divergencias»
sim $B upstream/main
for b in $(git for-each-ref --format='%(refname:short)' refs/heads/fix refs/heads/feat); do      # nuestras ramas
  [ "origin/$b" = "$B" ] && continue
  sim $B $b; comm -12 <(git rev-list upstream/main..$B | sort) <(git rev-list upstream/main..$b | sort)
done
for n in $(gh pr list --repo crmapache/amazing-claude-code --json number -q '.[].number'); do                                 # PR abiertos, de cualquiera
  git fetch -q upstream pull/$n/head && sim $B FETCH_HEAD | sed "s/FETCH_HEAD/PR $n/"
done
```

1. **Sin commits compartidos** con otra rama nuestra: `comm` no imprime nada. Si imprime alguno, la rama arrastra otro
   cambio y hay que rehacerla desde el original.
2. **Las pruebas pasan en la rama sola**, no solo en `fork/test`: ahí un cambio puede funcionar gracias a otra rama. La
   suite completa de Kotlin y la del webview, en su propio worktree; son los números del apartado `Tested`.
3. **Si depende de otro cambio, no se publica** hasta que el mantenedor integre ese otro.
4. **El PR sale limpio.** Todo choque se le cuenta al usuario; si impide publicar depende de con qué sea:
   - con `upstream/main`: **impide**. Se trae el original a la rama (`git merge upstream/main`), se resuelve y se repiten
     las pruebas;
   - con un PR nuestro abierto: **impide**. Se espera a que lo integren o lo rechacen y se resuelve sobre el resultado;
   - con una rama nuestra sin publicar: no impide. Se anota como «Riesgo» en la que irá después;
   - con un PR de un tercero: no impide. Se dice qué PR y qué archivo, y si ese PR ya choca por sí solo con el original
     (`sim upstream/main FETCH_HEAD`): entonces el conflicto no es nuestro.

## Contribuir con un PR

1. Crear la rama desde el original, nunca desde `main` (arrastraría los archivos propios del fork), y sin que
   siga a `upstream/main` (si no, `git pull` traería el original en vez de la rama del PR):
   ```
   git fetch upstream
   git switch --no-track -c fix/algo upstream/main
   ```
2. Commit y primer push con el permiso habitual, después de la «Comprobación antes de cualquier commit»:
   `git push -u origin fix/algo`.
3. Con el árbol limpio y la rama subida, la «Comprobación antes de abrir un PR» (arriba).
4. **El PR en el original no se publica sin aprobación explícita del usuario en esa conversación**: preparar
   título y descripción, mostrarlos y esperar el «sí». Un «procede» anterior o genérico no cuenta.
5. Formato: el de «Estructura de un PR» (abajo). Además:
   - **no se dice que el PR es independiente de otro**, ni se mencionan nuestra cola o nuestras reglas: es lo normal y
     al mantenedor no le aporta nada. Otro PR se cita solo si le afecta: si este depende de él o chocan al integrarlos;
   - commits **sin** `Co-Authored-By` (ver «Mensajes de commit») y la descripción del PR terminada en
     `🤖 Generated with [Claude Code](https://claude.com/claude-code)`;
   - las notas de `.claude/rules/` de la función tocada se actualizan en el mismo PR (regla del proyecto);
   - **no se afirma que un fallo es solo de un sistema** (título, descripción o notas) sin haberlo probado al menos en
     Windows y en Linux, con el código original y el corregido. Haberlo visto en uno no basta: se dice dónde se vio, y
     lo no probado (p. ej. macOS) se presenta como deducción. Pasó con `fix/queued-send-stdin-deadlock`: el título
     decía «on Windows» y Linux se bloqueaba igual con mensajes mayores.
6. Abrirlo contra el original:
   ```
   gh pr create --repo crmapache/amazing-claude-code --base main --head conkerick:fix/algo
   ```
   Si el borrador lleva imágenes, se suben justo después, sin pedírselo al usuario (ver «Imágenes de un PR»): la aprobación de
   publicar las incluye.
7. Con el PR abierto:
   - cada push a la rama **actualiza el PR al instante**: no es un borrador local;
   - el mantenedor suele subir commits propios a la rama antes de integrarla (#22, #24–#27): antes de añadir
     nada, `git pull --ff-only`; si las historias divergen, revisar ambos lados antes de fusionar;
   - **nunca `force-push`** sobre ella;
   - GitHub ejecuta en cada PR los tipos, la compilación y los tests (`checks.yml`), solo en Linux.
8. Un PR pendiente **no se mezcla en `main`**: el mantenedor lo modifica al integrarlo y las dos versiones
   chocarían. Se espera a que lo integre y llega con la sincronización normal. Si se necesita antes, se compila
   el release desde la rama del PR o desde `fork/test` (ver «Probar juntas las ramas pendientes»). Si lo rechaza
   y aun así se quiere, entonces sí va a `main` y se anota en «Divergencias».
9. Integrado el PR (o rechazado y descartado), su rama se borra en local y en el fork, con el permiso habitual,
   después de comprobar que el PR está cerrado y que la rama no tiene nada sin subir:
   ```
   gh pr view <número> --repo crmapache/amazing-claude-code --json state,headRefOid   # MERGED/CLOSED, y la punta
   git rev-parse fix/algo origin/fix/algo                                             # iguales a esa punta
   git branch -D fix/algo              # -D: el mantenedor integra con squash o cambios, y git no la ve fusionada
   git push origin --delete fix/algo
   ```
   Su entrada sale de la cola y de «Contexto para retomar» en el mismo commit.

## Estructura de un PR

El original no tiene plantilla ni guía de contribución: la referencia son los PR que el mantenedor integró, nuestros y de
otros (revisados el 2026-12-24).

- **Título**, en inglés: `fix(área): ...` o `feat(área): ...`, con el comportamiento que cambia y no el código tocado. En
  minúscula tras los dos puntos y sin punto final. El área es una de las que ya usa el original (`feed`, `tabs`, `session`,
  `remote`, `models`, `history`, `voice`...).
- **Descripción**, en inglés sencillo y siempre con los mismos apartados, también en un cambio pequeño. De los PR
  integrados llevan apartados con título, con estos nombres u otros parecidos, 10 de los 16 de colaboradores y 4 de los 5
  nuestros. Unas 100-300 palabras si el cambio es pequeño, y hasta 600 si es
  grande o corrige varios fallos relacionados (#38, #32, #29).

```
## Problem

<Qué falla, con un ejemplo concreto, y qué ve la persona. Después, la causa.>

## Fix

- **<Comportamiento nuevo>** (`archivo`): <qué hacía antes y qué hace ahora>.
- **Notes**: `.claude/rules/<nota>.md`.

## Limits

- <Lo que queda fuera o sin resolver. Si no hay nada, se quita el apartado.>

## Tested

- <Tests nuevos, y cuáles fallan sin el cambio.>
- <Suites completas, con cifras por sistema.>
- <Qué se probó en un IDE en marcha y en el teléfono.>
- <Qué no se probó.>

🤖 Generated with [Claude Code](https://claude.com/claude-code)
```

En una función nueva, `## Summary` y `## How it works` en lugar de `Problem` y `Fix` (#36).

- **Cifras reales y de la rama sola.** Las suites pasan en Windows desde el PR 43 (`a0dcc94f`): una rama que aún no lo trae falla ahí
  en 34 tests de Kotlin ajenos a su cambio. Se trae el original antes de medir, y entonces cualquier fallo es una regresión.
- **Lo no probado se dice siempre** (macOS, Linux en un IDE, el teléfono). Que la prueba en vivo fuera con un zip de `fork/test` no
  se menciona.
- **Nada ajeno al plugin**: ni nombres de proyectos, archivos, documentos o conversaciones del usuario, tampoco abreviados, ni en la
  descripción, las capturas, los commits, los tests o los escenarios del harness. Los ejemplos se inventan (`docs/plan.md`), y de una
  comprobación con datos propios se dan solo las cifras («8284 answers»).
- **Si toca el cliente del teléfono**, se dice que necesita desplegar el relay; si no lo toca, también (#32).
- **Si cambia la interfaz (panel o teléfono), las capturas son obligatorias**, de antes y de ahora: el borrador no está listo para aprobar
  sin ellas. Cómo se suben: «Imágenes de un PR», abajo.

### Imágenes de un PR

`gh` no sube imágenes: se suben con Playwriter, en el Chrome del usuario, con su sesión de GitHub (`conkerick`). Hecho así en el PR 50.

1. **En el borrador**, cada imagen ocupa su sitio con un comentario que lleva el nombre del archivo (`<!-- pr-algo-before.png -->`), en una
   tabla `Before | After` si hay dos versiones. Los archivos van en `build/pr-*.png`, con el contenido en inglés y nada del usuario.
2. Abierto el PR: `session_list`, `session_new` con la clave de ese Chrome y `patchright: true`, y una pestaña propia en el PR. Comprobar que
   la sesión es la de `conkerick` (`meta[name="user-login"]`). Si no hay sesión, `handoff` para que entre el usuario.
3. «Edit description» y, **de una en una** para saber qué enlace es de cada imagen: cursor al final del primer `textarea`, botón «Paste, drop,
   or click to add files» junto con `waitForEvent('filechooser')`, `setFiles` con la ruta absoluta, y esperar a que aparezca su `<img>` con
   `user-attachments/assets`. El `alt` que pone GitHub es el nombre del archivo.
4. Recomponer el texto: quitar los `<img>` del final y poner cada uno en lugar de su comentario, con un `alt` que describa la imagen y solo
   `width` (380 en una tabla de dos columnas). Antes de «Save», comprobar que el campo tiene exactamente ese texto y ningún comentario.
5. Después de guardar: las imágenes cargan (`naturalWidth > 0`) y el `diff` entre el borrador y `gh pr view <número> --json body` solo muestra
   las líneas de las imágenes. Se copia el texto publicado al borrador local y se cierra la sesión con `closeTabs: true`.

Si Playwriter no está disponible, se le dice al usuario qué archivo va en cada sitio, para que los arrastre él.

## Un PR abierto a la vez

Para no saturar al mantenedor, **en el original hay como máximo un PR nuestro abierto**. El siguiente se
publica solo cuando el anterior se integró o se rechazó, y siempre con la aprobación del paso 4. Puede haber
excepciones, siempre con la aprobación explícita del usuario para ese PR concreto.

- Las correcciones siguen haciéndose en su propia rama `fix/...` desde `upstream/main`, y se suben al fork
  (`git push -u origin fix/...`, con el permiso habitual): subir una rama al fork no abre nada en el original.
- Mientras esperan, se anotan en la cola de abajo, en el orden en que se publicarían.
- Antes de publicar una rama de la cola: `git fetch upstream` y `git rebase upstream/main` **solo si la rama
  nunca se subió**; si ya está en el fork, `git merge upstream/main` (nunca `force-push`). Después, el paso 3.
- Dos correcciones del mismo tema van en la misma rama y el mismo PR, no en dos.
- Si una rama de la cola toca lo mismo que el PR abierto, se resuelve al publicarla, sobre lo que el mantenedor
  haya integrado (gana su versión, como en «Traer los cambios»).

Abierto ahora: PR 50 (`fix/history-conversation-id`) y PR 51 (`fix/restore-tab-first-turn`), los dos desde el 2027-01-01. El 51 es una
excepción a la regla, aprobada por el usuario. Los tres anteriores (PR 44, 45 y 49) se integraron el
2026-12-31.

Cola (actualizar en el mismo commit en que cambia):

| Orden | Rama | Estado |
|---|---|---|
| 1 | `fix/history-conversation-id` | **PR 50 abierto** (2027-01-01). El id corto distingue conversaciones con el mismo título en el historial, las pestañas cerradas y la búsqueda, y toda fecha y hora sale en el idioma del panel |
| 2 | `fix/command-behind-text` | Validada, en espera del PR: un comando con una cita, con la salida de `!` o al continuar un escenario llega como texto |
| 3 | `fix/relay-rate-recovery` | Validada, en espera del PR: límite del relay, ritmo de envío del IDE y relay (código de cierre, límite por tipo) |
| 4 | `fix/phone-paused-time` | Sin empezar: el teléfono no descuenta del tiempo trabajado las esperas por permisos, preguntas o planes |
| 5 | `fix/mobile-restore-pending-decisions` | Sin empezar: permisos, preguntas y planes pendientes que no aparecen en el teléfono si su entrada quedó fuera de la cola |
| 6 | `fix/mobile-restore-active-tasks` | Sin empezar: subagentes, workflows y comandos en segundo plano que el teléfono no muestra ni puede parar |
| 7 | `fix/mobile-restore-turn-phases` | Sin empezar: compactación y reintento en curso que el teléfono muestra como «pensando» |
| 8 | `fix/mobile-restore-carry-on-wait` | Sin empezar: la espera para continuar tras el límite y su «No continuar» desaparecen del teléfono |
| 9 | `fix/mobile-restore-session-settings` | Sin empezar: modo de permisos, estado real de Fast Mode y orden del mensaje del modelo en la restauración |
| 10 | `fix/mobile-restore-todo-list` | Sin empezar: la lista de tareas desaparece y sus actualizaciones posteriores se descartan |
| 11 | `fix/feedback-report-fields` | Sin empezar: el informe de depuración no reconoce `promptEcho` ni dice si un `status` es `running` o `idle` |
| 12 | `fix/queued-message-recovery` | Sin empezar: el mensaje sacado de la cola que no llega al CLI se pierde (ni en la cola ni en el transcript) |
| 13 | `fix/restore-tab-first-turn` | **PR 51 abierto** (2027-01-01): una conversación nueva cuyo primer turno no terminó (reinicio forzado del equipo) no vuelve como pestaña |
| 14 | `fix/model-menu-unavailable` | Sin empezar: el menú marca los modelos no disponibles, pero deja elegirlos |
| 15 | `feat/stop-holds-queue` | Propuesta por evaluar, sin empezar: que Stop deje en espera los mensajes encolados en lugar de enviar el siguiente |
| 16 | `fix/phone-reconnect-gap` | Sin empezar: al reconectar, o mientras se carga una conversación, el teléfono puede perder mensajes que llegan en ese momento |
| 17 | `fix/plan-command-with-image` | Sin empezar: un comando con imagen escrito con un plan pendiente sale a la vez en la conversación y en la cola |
| 18 | `feat/command-after-quote` | Propuesta por evaluar, sin empezar: que un comando escrito detrás de una cita dentro del campo también se ejecute |
| 19 | `feat/turn-spend` | Validada y probada en vivo, en espera del PR: tokens de entrada, de salida y coste junto a «Trabajó 17m 18s», con un interruptor apagado por defecto |
| 20 | `fix/rewind-terminal-held` | Sin empezar: al retroceder con la conversación abierta en la terminal, el panel dice que no se pudo iniciar Claude Code, en vez de pedir que se vuelva al chat |
| 21 | `fix/probe-leftovers-junction` | Sin empezar: en Windows, la limpieza de restos de los sondeos entra en las *junctions* y borra el contenido de la carpeta enlazada |
| 22 | `fix/snapshots-git-timeout` | Sin empezar: al agotarse el plazo, `WorkTreeSnapshots` mata solo el proceso directo de git, y lo que este haya lanzado puede alargar la espera |
| 23 | `feat/timeline-whole-conversation` | Validada y probada en vivo, en espera del PR: la línea de tiempo muestra desde el principio todos los mensajes, también los que no están cargados, y al pasar el mouse abre una lista numerada con búsqueda |
| 24 | `fix/interrupted-tool-note` | Sin empezar: al reabrir una conversación, la marca del CLI «[Request interrupted by user for tool use]» sale como un mensaje de la persona |
| 25 | `fix/scenario-title` | Sin empezar: al continuar un escenario con un mensaje normal, el título de la conversación se pide con las instrucciones del plugin delante |
| 26 | `fix/command-image-placeholder` | Sin empezar: el «[Image #1]» de un comando enviado con imagen llega a la petición de título y a la búsqueda |
| 27 | `fix/waited-time-with-agents` | Sin empezar: si el turno acaba con una tarjeta sin responder y subagentes en marcha, la espera anterior cuenta como tiempo trabajado |
| 28 | `feat/mcp-toggle-edit` | Plan de desactivar aprobado (2026-12-26), sin empezar: desactivar, activar y editar un servidor MCP desde el panel y el teléfono |
| 29 | `fix/mcp-refresh-wakes-tab` | Sin empezar: volver a consultar los MCP tras autenticar o reconectar puede levantar el proceso de una pestaña ya cerrada o dormida |
| 30 | `fix/remote-desktop-composer` | Validada, en espera del PR: en el navegador de un PC no se podían pegar imágenes ni enviar con Ctrl+Enter, el punto de las pestañas salía siempre gris, y lo escrito se perdía o pasaba a otra conversación al cambiar |
| 31 | `fix/revoke-during-resume` | Sin empezar, **prioridad alta (seguridad)**: un dispositivo revocado justo mientras reconecta puede quedarse dentro hasta reiniciar el IDE |
| 32 | `fix/remote-state-threads` | Sin empezar: la lista de dispositivos se lee y se cambia desde varios hilos sin protección, y un choque corta la línea con el relay |
| 33 | `fix/command-title-purpose` | Plan listo y medido, sin empezar (pospuesta por el usuario el 2026-12-30): el título de una conversación que empieza con un comando no dice qué trabajo es («Fase actual…» en vez de «Revisión de la fase…») |
| 34 | `feat/subagent-window` | Subida, **falta la prueba en vivo**: la tarjeta de un subagente terminado muestra su informe y abre su conversación completa, y uno reanudado sigue en su misma tarjeta |
| 35 | `fix/empty-tab-resume` | Sin empezar: una pestaña vacía cuyo proceso ya arrancó y se durmió, se reinició o se cayó pide continuar una conversación que no existe |
| 36 | `fix/orphan-after-ide-kill` | Sin empezar: si el IDE se cierra a la fuerza a mitad de un turno, el agente sigue trabajando sin panel y desde el plugin no se puede parar |

### Contexto para retomar

Una entrada por rama de la cola, breve: qué falla, qué se sabe, qué archivos mirar y qué falta. Las líneas son
de `upstream/main` al anotarlas y pueden moverse. Al avanzar se simplifica (lo resuelto se tacha o se quita);
cuando la rama se integra o se descarta, su entrada se borra: el historial queda en git.

**`fix/relay-rate-recovery`** — validada: probada en vivo (relay en la Pi y zip `0.13.73-fork.e2405e0`) y aprobada
por el usuario (2026-12-16); en espera del PR.
- Se llamaba `fix/relay-rate-limit`: rehecha el 2026-12-23 desde el original 0.13.79 con los mismos cambios y sus dos
  commits (`04b3268`, `e6e13f8`), porque los anteriores, ya subidos (`ced1511`), llevaban `Co-Authored-By`. Suite
  completa: 1910 tests de Kotlin (0 fallos en Linux, los 34 conocidos en Windows) y 46 del relay (0 en Linux, el del
  enlace simbólico en Windows).

**`fix/feedback-report-fields`** — el informe de depuración lee mal dos mensajes del IDE.
- `FeedbackReport.panelShape` (`feedback/FeedbackReport.kt`) espera `echo` y `payload.text("status")`, pero el
  hub emite `promptEcho` y `state`: un prompt sale como «promptEcho» sin su longitud y un estado como «status »
  sin decir `running` o `idle`. Visto al diagnosticar el PR 47. Independiente de las demás.

**`fix/phone-paused-time`** — el tiempo trabajado del teléfono incluye las esperas por decisiones.
- Causa: el panel descuenta las esperas por permiso, pregunta o plan con `attentionStarted`/`attentionEnded`
  (efecto sobre `awaitsYou` en `App.tsx`; `pausedMs`/`waitStartedAt`, `stintElapsed` en `build.ts:1235`). El
  teléfono no emite esas acciones, ni siquiera en vivo.
- Efecto: tras responder, «Claude está pensando · X» y la línea «Trabajó X» del final (`build.ts:1762`)
  suman la espera. Es solo una cifra inflada: no cambia el estado.
- Enfoque a valorar: emitir las mismas acciones en el teléfono (`mobile/feed.ts` o `mobile/App.tsx`), o
  calcularlas en el reductor compartido. Una espera anterior a una cola truncada no se puede reconstruir sin
  que el IDE envíe el total de pausas (como `workingSince` en el PR 47).
- Se apoya en el PR 47, ya integrado (`restoreFinished`, `RunningTurn`).

**Ramas `fix/mobile-restore-*`: estado que el teléfono pierde si la entrada que lo fijó quedó fuera de la cola.** Misma raíz
que el PR 47, ya integrado (la cola de `CatchUp.tailOf`, o un diario que ya expulsó la entrada), pero cada una
con su propia fuente de verdad: `ClaudeSessionHub.attach` no las reenvía fuera del diario, como sí hace con
`queue`, `effort`, `model`, `terminal`, `modStates` o `lastContextMessage`. Encontradas en la revisión de Neon
del PR 47 (2026-12-11), ordenadas por el experto. La de decisiones pendientes se comprobó a mano en `attach`; el resto, leyendo el
código.
`restoreFinished` ya lleva el turno en marcha desde ese PR: mirar si se puede reutilizar.

**`fix/mobile-restore-pending-decisions`** — la más grave: el agente espera y el teléfono no deja responder.
- Efecto: la lista dice «Esperándote» (`SessionSnapshot.awaitsYou`), pero `Thread`/`Decision` buscan la
  tarjeta en `feed.items` y no está.
- Falta: `SessionPermissions.Pending` guarda id, herramienta, comando y agente, no el cuerpo de la tarjeta
  (opciones de la pregunta, texto del plan). Hay que conservarlo y reenviarlo en `attach` solo mientras siga
  abierto, una vez por id. Probar que se resuelva o retire durante la apertura.

**`fix/mobile-restore-active-tasks`** — subagentes, workflows y comandos en segundo plano.
- Causa: `applyTaskProgress` (`feed/tasks.ts`) solo modifica una tarjeta existente; `startBackgroundCommand`
  exige el `tool_use` original con `run_in_background`. El snapshot solo tiene ids (`pendingAgents`,
  `pendingCommands`).
- Efecto: `Tasks.tsx` sin nada en marcha y sin forma de pararlos. También repara la continuidad del stint en un
  `idle` posterior sin depender de las tarjetas.

**`fix/mobile-restore-turn-phases`** — compactación (`compacting`) y `api_retry` en curso.
- `streamStatus` comprueba `retry` y `compacting` antes de `running`; si su evento quedó fuera y la fase sigue,
  desde el PR 47 el teléfono dice «pensando». No ocultar «pensando» en toda restauración truncada:
  registrar la fase en el IDE y reenviarla.

**`fix/mobile-restore-carry-on-wait`** — la espera de `carryOnWait` tras un límite.
- `conversations.carryOnOf(sessionId)` lo tiene; `attach` no lo envía. No llamar a `sendCarryOnWait` (deduplica
  con `shownWaits` y hace `broadcast`): construir la vista para ese cliente con la semántica de `shownAt`.

**`fix/mobile-restore-session-settings`** — ajustes de la conversación en la restauración.
- `permissionMode`: `plannedMessages` solo lo manda antes del arranque; tras él depende de `init`/`mode`.
- `fastReport`: `attach` manda lo pedido (`fastMode`), no lo que el CLI dijo (`init`/`result`).
- `model`: va tras `restoreFinished` con la elección de arranque y puede pisar el modelo efectivo o un fallback.
  No demostrado que sea `""` en una ruta real; probarlo antes de cambiarlo.

**`fix/mobile-restore-todo-list`** — lista de tareas.
- `TaskUpdate` sin `state.tasks[taskId]` se descarta (`build.ts` ~2189); `TaskCreate` necesita su resultado.
  `TodoWrite` trae la lista entera: uno posterior sí la reconstruye. Probar ambos modos.

**`fix/queued-message-recovery`** — el mensaje que sale de la cola y no llega al CLI se pierde.
- `sayNext` lo saca de la cola (`SessionQueue.take`) antes de escribirlo; si la escritura falla o el proceso se mata
  a mitad (Force stop), no queda ni en la cola ni en el transcript, y tras reiniciar el IDE desaparece hasta su tarjeta.
- Enfoque del experto: no reinsertarlo solo (puede duplicarse si el CLI leyó una parte, entra en bucle con el `idle`
  y repite trabajo que la persona acaba de parar), sino guardarlo como «envío no confirmado» que se recupera a mano,
  con sus imágenes y su contexto. Toca `ClaudeSession.write`, que cambió con el PR 38.

**`fix/restore-tab-first-turn`** — PR 51 abierto el 2027-01-01 (`361d98f6`), al día con el original.
- Causa: la lista de pestañas se guardaba al enviar el primer mensaje, antes de que el CLI diera el id de la conversación nueva, y nada la
  volvía a guardar hasta el final de ese turno. Un reinicio forzado de Windows a los 7 minutos del primer turno (2026-12-15) devolvió la
  pestaña sin conversación y `TabMemory.restorable` la descartó; el transcript seguía intacto.
- Hecho: `ClaudeSession.onConversationBorn` avisa al aprender el id de una conversación nueva o de un fork, y el hub guarda las pestañas. No
  avisa una continuación que arranca con otro id; `/clear` limpia la continuación pendiente. Nota en `restore-tabs.md`.
- Ese guardado no espera los 400 ms (`TabMemory.remember(atOnce)`, pedido por el usuario): el transcript está en disco ~0,1 s después del id
  (medido en 2.1.358). Para eso `flush` toma la lista y la escribe bajo un solo cerrojo, y `replace` pasa a un `move` normal si Windows
  rechaza el atómico porque otro programa tiene abierto el archivo (3 de 2485 con ESET).
- Límite: antes de ~0,5 s desde el envío no hay conversación que recuperar y el mensaje se pierde (`fix/queued-message-recovery`).
- Descartado: fijar el id con `--session-id`, buscar transcripts sin pestaña al arrancar, e `isOpen` en lugar de `tabs.contains`.
- Revisada dos veces por Neon y aprobada por el experto. Suite de la rama: 2048 tests de Kotlin, 0 fallos en Linux y en Windows; 2003 del
  webview. `PageChannelTest` (del original) falló una vez en Windows con otra suite en paralelo y pasó a solas: es intermitente.
- Probada en vivo en Windows con `0.13.82-fork.605a1d18` (2027-01-01), confirmada por el usuario: un primer mensaje corto, el IDE matado a mitad
  del turno, y la pestaña volvió con su conversación, que siguió con el mensaje siguiente. Sin probar en vivo: macOS y un IDE en Linux.

**`fix/history-conversation-id`** — validada (`31483330`), al día con el original: probada en vivo y aprobada por el usuario. PR 50 abierto el 2027-01-01.
- Visto en el mismo incidente: la conversación estaba en el historial, pero con el mismo título que otras 6 del día.
- Hecho: los 8 primeros caracteres del id (`feed/shortId.ts`) en el historial del panel y del teléfono, en «Recently closed» y en las
  cabeceras de la búsqueda. Al borrar, el título se lee completo y el id va debajo (pedido por el usuario). `describeWhen` usa el idioma
  del panel y añade el año cuando no es el actual; la búsqueda ya no dice «1970» si la conversación no guardó la hora. Sin «ayer».
- Notas en `history.md`, `search.md`, `i18n.md` y `scenarios.md`. De Kotlin solo cambia `RunMove.inEnglish`. Necesita desplegar el relay para el teléfono.
- Revisada por Neon y aprobada por el experto. Medido en un Chrome sin ventana desde 300 px: el id no se corta en seis idiomas. En 687
  conversaciones reales no se repite ningún prefijo de 8.
- También (pedido por el usuario): las horas que seguían en el idioma del navegador (límites, chats del teléfono, escenarios,
  estadísticas de uso). Solo cambia el idioma, no el formato: el inglés conserva «11:20 PM» (un paso a 24 horas se deshizo).
- También: un escenario que espera un límite dice el día en que sigue, si no es hoy (`clockOnDay`).
- Fuera: el diálogo de confirmar no anuncia a un lector de pantalla qué se borra (`aria-describedby`, afecta a todos sus usos). Ya
  pasaba en el original.
- Sin choques con las demás ramas ni con el PR 33 (2027-01-01). Con todo lo pendiente (`0.13.82-fork.aa060b42`): 2125 tests del webview.
- Probada en vivo con `0.13.82-fork.aa060b42` y el relay de `fork/test` (2027-01-01), confirmada por el usuario, en el IDE y en el teléfono.
  Los dos últimos commits (`15e0fdc9`, `31483330`) son posteriores. Sin probar en vivo: los avisos de límite, la espera de un escenario, macOS y un IDE en Linux.
- Borrador del PR en `build/pr-history-conversation-id.md`, con sus capturas `build/pr-history-*.png` (locales, sin versionar).

**`fix/model-menu-unavailable`** — el menú de modelos deja elegir uno que no está disponible.
- `modelOptions` (`webview/src/catalog.ts:94`) le pone `tag` a un modelo con `disabled`, pero no `disabled`, que es
  lo que miran `Menu.tsx`, `NewSession.tsx` y `RunSheet.tsx`. `modeMenuOptions` sí lo hace con los modos, y su
  comentario da por hecho que los modelos también. Visto en 0.13.77; sigue igual en 0.13.79.
- Independiente de las demás ramas.

**`feat/stop-holds-queue`** — propuesta por evaluar; no es un fallo.
- Al parar un turno, el panel envía enseguida el siguiente mensaje de la cola, y parece que Stop no ha funcionado: en la
  prueba en vivo del 2026-12-23 hicieron falta varias pulsaciones para detenerlo todo.
- Es el comportamiento del original (`onTurnEnded` → `sendStatus(IDLE)` → `runQueued`), igual en nuestras ramas.
- Enfoque a valorar: retener la cola tras un Stop de la persona hasta su siguiente mensaje, con el mecanismo que ya usa
  una pestaña reabierta (`SessionQueue.hold` / `release`). No debe retenerla el Stop que hace el panel por su cuenta al
  cambiar de cuenta (`moveTo`).
- Cambia una decisión del mantenedor: antes de escribir código, decidir si se le propone o si va solo en el fork.

**`fix/phone-reconnect-gap`** — el teléfono pierde entradas del diario que llegan en vivo justo antes de una restauración.
- Ya pasa en el original; visto leyendo el código (Neon y el experto, 2026-12-23), no en vivo. Tres casos, en
  `webview/src/mobile/feed.ts`:
  - al reconectar, una entrada en vivo adelanta `feed.seq`, y las de la restauración con número menor se descartan como
    ya mostradas (`keptUpTo`): falta un mensaje, o el turno queda en el estado equivocado;
  - `restoreFinished` deja `seq` en `upTo` aunque ya se aplicara una entrada posterior: la reconexión siguiente la repite;
  - una restauración que sustituye la pantalla borra lo que llegó en vivo antes (un permiso, un resultado). Los cambios
    de turno ya los cubre el PR 47.
- Enfoque del experto: en el teléfono, retener lo llegado en vivo antes de `restoreStarted` y aplicar después lo que
  supere `upTo`; y descartar solo los números realmente aplicados. No ampliar la comparación del IDE a `lastSeq`: con un
  turno activo repetiría la entrega en casi cada carga.
- Se apoya en el PR 47, ya integrado.

**`fix/command-behind-text`** — validada y al día con el original (`ba953d8c`), en espera del PR: un comando llega como texto cuando el panel le pone algo delante. Ya
pasa en el original.
- Casos: la salida de `!` (`shellText`), una cita (`composePrompt`) y el primer mensaje al continuar un escenario
  (`releasedRole`). Los dos primeros, reproducidos contra el CLI. Además, a mitad de un turno no esperaban al final.
- Hecho: `PromptDelivery.part` separa el comando en el hub; lo antepuesto viaja en `context`, que en un comando iba vacío,
  y `userMessage` lo escribe delante como bloque propio. Sin cambios en el protocolo del teléfono. También: títulos,
  búsqueda, y `/btw` y `/fast` con una cita en el teléfono. Revisado por Neon y aprobado por el experto.
- Suite: 1923 tests de Kotlin, 0 fallos en Linux y los 34 conocidos en Windows; 1966 del webview.
- Coste aceptado: al reabrir la conversación, la cita sobre un comando no se dibuja, y lo ejecutado con `!` justo antes no
  aparece en la búsqueda.
- Descartado: ponerlo detrás como argumento (un comando puede pasar `$ARGUMENTS` a la shell). Y `@doc.pdf /comando` no es
  un fallo: `slash.ts` dice que un comando con algo escrito delante no es un comando.
- Al traer el original (PR 39 y 42) quedó este orden en `userMessage`: imágenes, lo antepuesto y el comando, con un test que lo
  fija. `serviceReplica` busca primero el bloque del comando en cualquier posición y le quita `[Image #N]`. Aprobado por el
  experto, sin choques con las demás ramas ni con los PR abiertos (2026-12-25).
- Probada en vivo con `0.13.79-fork.ee811ce` (2026-12-23, visto en los transcripts): un comando tras `!`, a mitad de un
  turno (esperó en la cola) y con una cita encima del campo junto a una imagen. El agente recibió todo y en orden. Sin
  probar en vivo: `/btw` y `/fast` con cita en el teléfono, y el primer mensaje al continuar un escenario.
- Al probar citas en el escritorio: «Citar» mete la cita dentro del campo; encima del campo solo la pone «Bifurcar desde
  aquí». Y en una conversación donde ya se usó el comando, el agente acierta aunque no se expanda: usar una nueva.
- Borrador del PR en `build/pr-command-behind-text.md` (local, sin versionar). Antes de publicarlo: probar en vivo lo que falta, si
  se puede, y repetir la «Comprobación antes de abrir un PR».

**`feat/command-after-quote`** — propuesta por evaluar; no es un fallo.
- En el escritorio, «Citar» y después el comando deja `"cita" /comando` en el campo, y no se ejecuta. Es lo natural al
  usarlo: pasó dos veces en las pruebas del 2026-12-23. Mientras tanto, escribir primero el comando y luego citar.
- Es una regla expresa del mantenedor: un comando con algo delante no es un comando (`captureCommand`, `commandChip` en
  `slash.ts`). Antes de escribir código, decidir si se le propone.
- Enfoque a valorar: solo cuando lo que hay delante son chips de cita, enviarlos como bloque aparte, con el mecanismo de
  `fix/command-behind-text` (depende de ella).

**`fix/plan-command-with-image`** — comando con imagen mientras un plan espera respuesta.
- `App.tsx:5670` trata lo escrito como respuesta al plan: con imágenes, dibuja la tarjeta y lo manda como mensaje aparte.
  El hub sigue viendo el turno en marcha y encola el comando (`waitsForTheTurn`), así que sale en los dos sitios.
- Visto por Neon leyendo el código, no reproducido. Ya pasa en el original.
- Va aparte del PR 39: es el orden entre el plan y la cola, no cómo se escribe el mensaje al CLI.

**`feat/turn-spend`** — completa, subida y al día con el original (`7649a6f1`): «Trabajó 17m 18s · 893.6k in / 4.0k out / ~$0.33» al cerrar cada turno,
con un interruptor en Ajustes → Apariencia, apagado por defecto. El teléfono sigue lo elegido en el IDE.
- El coste es la estimación del CLI; el plugin no tiene tabla de precios. La entrada incluye la caché. Con un modelo sin
  precio conocido (los custom) salen solo los tokens. Cómo se cuenta y qué se midió: `turn-spend.md`, en la rama.
- **Encenderlo apaga la sugerencia del siguiente mensaje**, y el interruptor lo dice: el CLI suma esa petición al mismo total
  después del `result` y no se puede separar. Vale desde el siguiente arranque de cada conversación. Descartado:
  `get_session_cost` (texto redondeado, hasta 50k de error desde 1M) y `get_usage` en cada turno (consulta al servidor de límites).
- Regla: nunca una cifra inflada. Si algo ajeno puede estar en la cuenta (`/btw`, un turno sin `result`, subagentes de un trabajo
  sin cerrar, un proceso anterior al interruptor), salen los tokens propios sin precio, o nada en un trabajo de varios turnos.
- Límites aceptados: el primer turno tras reanudar suele salir sin precio; las conversaciones abiertas del historial no
  muestran la fila; y un `/btw` que agota sus 11 minutos justo cuando acaba un turno.
- Revisada tres veces por Neon y aprobada por el experto. Suite de la rama: 1920 tests de Kotlin, 0 fallos en Linux y los 34
  conocidos en Windows; 2017 del webview.
- Probada en vivo con `0.13.79-fork.3c6b5d6c` y el relay de `fork/test` (2026-12-24), confirmada por el usuario: el interruptor
  encendido con una conversación ya abierta y en una nueva, `/btw` entre turnos y durante uno, subagentes, Stop, un mensaje con
  subagentes trabajando, reinicio y apagado. Vistas en pantalla y comparadas con el transcript, las filas de tres mensajes cortos
  («Responde solo: listo») con el interruptor recién encendido: coinciden, y ninguna sale al doble (33.9k / 4). El primer turno
  suma además la petición que pone nombre a la pestaña (1.3k / 18). La cuenta se había probado antes con `0.13.79-fork.6859fc6`.
  Sin probar: un mensaje justo después de `/clear`, sin reiniciar antes (lo cubren los tests), y macOS.
- Suite de la combinación: 1984 tests de Kotlin, 0 fallos en Linux y los 34 conocidos en Windows; 2032 del webview.
- Al traer el original (PR 41), en `case 'prompt'` de `feed/build.ts` se conservaron las dos partes: `closeRevivedAsk` y, debajo,
  `leftOpen` y `spendBase`. Aprobado por el experto. Queda el choque con `feat/timeline-whole-conversation` (ver su entrada).
- **Riesgo**: con el original, desde el PR 47, se mezcla sin conflictos, pero el resultado es incorrecto. `withRunningTurn`
  (`mobile/feed.ts`) atrasa `stintStartedAt` y la fila final junta la duración de todo el trabajo con los tokens del
  último turno. Se corrige en su último `return`: `{ ...running, stintStartedAt: floor, stintSpendTotals: 'lost' }`, con el
  test «says what was spent only when the work began with the turn it holds». Está solo en el último merge de
  `fork/test` (`605a1d18`): ni git ni `rerere` avisan si falta. Al rehacer `fork/test`, con los conflictos ya resueltos y antes de
  cerrar el merge: `git show --remerge-diff --format= --binary 605a1d18 -- webview/src/mobile/feed.ts webview/src/mobile/feed.test.ts |
  git apply --index` (solo esos dos: los demás de la carpeta llevan conflictos y no se aplicarían), y anotar aquí el merge nuevo. Al traer el original a
  esta rama, la corrección va en ese mismo merge, y entonces deja de hacer falta en `fork/test`.
- **Para la descripción del PR**: el mantenedor llama «ruido» a los tokens y el precio bajo cada turno (`resultOutcome`), y en el
  PR 36 dejó la línea de tiempo desactivada por defecto. La pregunta va en la descripción:
  > Your comment in `resultOutcome` calls tokens and price noise under every turn, so this is off by default, with a switch in
  > Settings → Appearance. While it is on, the CLI is not asked for the suggested next message: it counts that request into the
  > same totals, with nothing to tell it apart. Would you take it this way, or would you rather keep it out?

  > In `auto` permission mode the input is much larger than the transcript suggests: the CLI also counts the model that reviews
  > each action.

  Medido en 2.1.357: 518k con `auto` frente a 141k del transcript; sin `auto`, las dos cifras coinciden.

**`fix/rewind-terminal-held`** — el aviso al retroceder no dice que la conversación está en la terminal.
- Visto en vivo el 2026-12-24 con `0.13.79-fork.6859fc6`; ya está en el original. Impedirlo es correcto (dos procesos
  escribirían el mismo transcript); lo que falla es el motivo que se muestra.
- Causa: `ClaudeSession.start` no arranca si la terminal tiene la conversación, y `Rewind.Refusal.ofError` convierte ese
  «sin proceso» en `noProcess`. `ClaudeSessionHub.previewRewind` y `rewind` no miran antes `terminal.holding`, como sí hace
  `freeToSay`.
- Enfoque a valorar: un motivo propio, comprobado en el hub antes de despertar la conversación, con un texto en los diez
  idiomas que remita a «Volver al chat» (o a cerrar la otra terminal, si no es la nuestra). Mirar si a `/btw` le pasa igual.
- Independiente de las demás ramas.

**`fix/probe-leftovers-junction`** — `ProbeLeftovers.sweep` sigue las *junctions* de Windows y borra lo que hay al otro lado.
- Su comentario promete lo contrario: «A link is removed as a link and never followed». Con enlaces simbólicos lo cumple.
- Causa: para Java una *junction* es una carpeta normal (`isDirectory` con `NOFOLLOW_LINKS` da `true`, `isSymbolicLink` da
  `false`) y `walkFileTree` entra en ella. Medido con esas mismas llamadas en JDK 21 y JBR 25, no con el plugin en marcha.
- Alcance: solo restos de más de 10 minutos con los nombres que limpia, en las carpetas de los sondeos. No se ha visto un caso
  real, pero lo borrado no se recupera.
- Enfoque a valorar: `isOther` sí da `true`. Con él, borrar la *junction* sin entrar (`preVisitDirectory`, `SKIP_SUBTREE`) y no
  tratarla como carpeta en `isRealDirectory`. Test en Windows con `mklink /J`, que no pide privilegio.
- Independiente de las demás ramas.

**`fix/snapshots-git-timeout`** — un git colgado puede retener las instantáneas más allá de su plazo (`TIMEOUT_MS`, 15 s).
- Causa: `WorkTreeSnapshots.stream` llama a `destroyForcibly` solo sobre el proceso directo. Si git lanzó otro (un filtro, LFS), ese
  hijo conserva abierta la salida y la lectura no termina; `take` espera con el cerrojo de la carpeta tomado.
- Leído en el código por Neon y el experto, no reproducido. Primero, un test que lo reproduzca con un hijo que siga vivo.
- Enfoque a valorar: terminar también los descendientes (`ProcessHandle.descendants`), recogidos antes de matar al padre.
- Independiente de las demás ramas.

**`feat/timeline-whole-conversation`** — validada (`6265f877`) y al día con el original (`45e8ec34`, 2026-12-30): un punto por mensaje desde que se abre la conversación, hueco si aún
no está cargado, y una lista numerada con búsqueda en lugar del resumen. Probada en vivo y aprobada por el usuario.
- Causa: al reabrir solo se carga el final (60 mensajes o 512 mil caracteres) y los puntos salían solo de lo cargado. En 566
  conversaciones reales, 412 no caben y en 229 se veía un mensaje o ninguno (simulación aproximada del corte).
- Hecho en los puntos: el IDE manda con `replayFinished` el uuid, un extracto y el número de cada mensaje que queda arriba
  (`unloadedPrompts`, 32 KB como máximo), en la misma lectura en que ya los contaba. Un clic en un punto hueco carga las páginas
  necesarias y va a él.
- Hecho en la lista (`Directory`), idea tomada de otro plugin y pedida por el usuario: reemplaza siempre al resumen de una línea por
  punto. Se pierde la alineación de cada línea con su punto. Busca en el extracto de 200 caracteres; el pie y Ctrl+F pasan lo
  escrito a la búsqueda del panel. Notas en `timeline.md`, `history.md` y `panel-ui.md`.
- Cada punto responde al mouse en los 24 px centrales de la franja de 40: antes, salirse 1 px de una tarjeta ya caía en un punto y
  abría la lista (pasaba en el original). Con la lista abierta responde toda la franja, para poder llegar a ella.
- Dos cambios sobre decisiones del autor de la línea de tiempo (PR 36) que hay que explicar en el PR: el clic en un punto hueco es una
  excepción a «un gesto, una página», y la rueda sobre la lista la desplaza en vez de recorrer la conversación.
- Va todo en un commit y un PR por decisión del usuario. Si el mantenedor no quiere la lista, se puede separar: los puntos solos eran
  el commit `b8173c4e`, que ya no está en ninguna rama.
- Revisada dos veces por Neon y aprobada por el experto. Descartado: quitar la lista del mensaje que va al teléfono, que la ignora
  (1-8 KB); no leer los mensajes cuando no se usan (35 ms de 5148 al abrir 150 conversaciones); y el patrón combobox completo para
  lectores de pantalla, que el panel no usa en ningún buscador.
- Suite: 2017 tests de Kotlin, 0 fallos en Linux y en Windows; 2011 del webview. Comparados 999 mensajes de 260
  conversaciones reales: el mismo texto antes y después de cargar. Con todo lo pendiente: 1990 de Kotlin, 0 fallos en Linux y en
  Windows, y 2058 del webview.
- Probada en vivo con `0.13.79-fork.timeline-list3` (2026-12-24), compilada antes del commit y con el mismo código que `5e7473ea`. En el
  harness: `?shot=reopened-conversation&cp=0` y `?shot=long-conversation&cp=0`. Sin probar: macOS y un lector de pantalla.
- **El PR lleva capturas de antes y de ahora, con el contenido en inglés** (pedido por el usuario): los mismos escenarios del harness,
  que ya están en inglés, con el código de `upstream/main` y con el de la rama, y el resumen o la lista abiertos.
- **Riesgo**: choca con `feat/turn-spend` en los `import` de `feed/panelState.ts`; se conservan las dos líneas, y `rerere` lo recuerda.

**`fix/interrupted-tool-note`** — la marca de una herramienta interrumpida se dibuja como mensaje de la persona al reabrir.
- Causa: `INTERRUPTED` (`feed/build.ts`) y `NOT_PROMPTS` (`ClaudeHistory.kt`) comparan con «[Request interrupted by user]» exacto, y el
  CLI escribe también «[Request interrupted by user for tool use]». Ya pasa en el original.
- Efecto: una tarjeta «YOU» que nadie escribió, contada en los números de la línea de tiempo. En 5 de 260 conversaciones reales.
- Enfoque a valorar: aceptar las dos frases en los dos lados a la vez, o los números se descuadran. Que siga siendo un mensaje lo que
  la persona escriba citando la marca (ya hay test).
- Independiente de las demás ramas.

**`fix/scenario-title`** — el título de un escenario continuado se pide con un texto que la persona no escribió.
- Causa: `ClaudeSessions.releasedRole` pone `ClaudeLaunch.AFTER_SCENARIO_HEAD` delante del primer mensaje, y `ClaudeSession`
  pide el título con ese texto completo (`SessionTitle.describe`). Ya pasa en el original.
- Visto leyendo el código al revisar el PR 42, no reproducido.
- Enfoque a valorar: pedir el título solo con lo que escribió la persona. `fix/command-behind-text` ya separa lo antepuesto
  cuando es un comando: mirar primero qué cubre y, si hace falta, partir de ella.

**`fix/command-image-placeholder`** — el marcador de la imagen se trata como texto del comando.
- `SessionTitle.describeCommand` pide el título con «[Image #1]» entre los argumentos, y `TranscriptText.personWords` guarda
  `commandTitle` sin quitarlo. El historial sí lo quita (`ClaudeHistory.stripImageTags`).
- Ya pasa en el original. Visto por el experto y comprobado en el código (2026-12-25), no reproducido.
- Enfoque a valorar: reutilizar `stripImageTags` en los dos sitios. Toca `TranscriptText`, como `fix/command-behind-text`.

**`fix/waited-time-with-agents`** — el tiempo trabajado incluye parte de una espera.
- Al llegar `result` o `idle` con subagentes en marcha, `feed/build.ts` borra `waitStartedAt` sin sumar lo esperado a `pausedMs`. El
  panel vuelve a contar la espera desde ese momento, y la parte anterior se pierde.
- Ya pasa en el original. Visto por el experto y comprobado en el código (2026-12-25), no reproducido.
- Enfoque a valorar: sumar `ongoingWait` cuando el trabajo continúa. Comparte código con `fix/phone-paused-time`: mirar si van juntas.

**`feat/mcp-toggle-edit`** — hoy un servidor MCP solo se puede añadir, reconectar o quitar. Va en una sola rama por decisión del usuario.
- Al activar, el servidor pasa por `pending`: de eso ya se ocupa `ProjectCatalog.settleMcp` (PR 46, integrado).
- **Desactivar y activar** (plan aprobado): control_request `mcp_toggle` con `serverName` y `enabled`. Medido en 2.1.358:
  - desactivar es inmediato, también con el servidor conectando o fallido; se guarda por proyecto (`disabledMcpServers`) y no
    reinicia la conversación;
  - otra conversación ya abierta conserva el servidor: hay que enviarlo a todas las que estén en marcha, sin despertar las dormidas;
  - activar o reconectar uno que no responde deja al CLI sin contestar a nada durante 30 s, tampoco a `interrupt` (Stop). Por eso
    Activar y Reconectar se bloquean durante un turno, y Activar espera lo mismo que ya espera Reconectar (65 s).
- **Botón por fila**: `pendingAction` (`Mcp.tsx`) es uno solo para toda la pantalla. Con dos reconexiones seguidas, el resultado de la
  primera libera el botón de la segunda. Hace falta que `mcpActionResult` diga de qué servidor habla.
- **Editar** (pedido, plan sin hacer): el CLI no tiene orden de editar, y `mcp add-json` rechaza un nombre que ya existe. Sería
  `mcp remove` y `mcp add-json` en el mismo ámbito (`-s`), y reiniciar la conversación como al añadir. Riesgos:
  - si falla el segundo paso, el servidor se pierde: guardar antes la configuración y reponerla;
  - el formulario solo tiene nombre, comando y transporte: conservar `env`, `headers` y lo que no se muestre;
  - lo añadido desde el plugin guarda el comando entero en `command`, sin `args`; desde la terminal, separado. En Windows conectan los
    dos (en Linux, sin probar): el formulario debe leer ambas formas;
  - el teléfono no recibe el comando porque puede llevar secretos (`RemoteFeed.serversWithoutCommands`): decidir si ahí se edita;
  - los de `project` están en `.mcp.json`, compartido con el repositorio; los de plugins y claude.ai no se editan.
- Falta medir: si `mcp_toggle` admite los de plugins y claude.ai, y si quitar un servidor borra también su inicio de sesión.
- Superficie: `mcpToggle` y el mensaje de editar en `protocol.ts`, `SessionCommands`, `RemoteCommands`, `RemoteLimits` y
  `UsageFeatures`; las dos pantallas `Mcp.tsx` y los diez idiomas. Necesita desplegar el relay.

**`fix/mcp-refresh-wakes-tab`** — una consulta de estado programada levanta un proceso que nadie pidió.
- Causa: `ProjectCatalog.scheduleMcpRefresh` (hasta 60 s tras autenticar) y `ClaudePanel.watchIdeActivation` llaman a `refreshMcp` sin
  `ifRunning`, y `ClaudeSessions.awake` crea la sesión si ya no existe. Ya pasa en el original. Leído en el código, no reproducido.
- Enfoque a valorar: `ifRunning = true` en los dos. Con cuidado al añadir o quitar un servidor: `refreshMcpAfterRestart` puede contar con
  ese arranque. `clearPendingMcpRefresh` no lo llama nadie.
- Mirar a la vez, en el teléfono (`mobile/App.tsx`): la lista se guarda por IDE y no por proyecto, y se pregunta siempre a la primera
  conversación aunque esté dormida.
- `requestMcpStatus` no lleva `watched`: si el proceso se retira durante la carga, `mcpLoading` queda encendido y el panel no vuelve a pedir
  la lista.

**`fix/remote-desktop-composer`** — el campo de mensaje del cliente del relay. Lo del navegador de un PC (`1adba7c6`, `4df04a23`), probado en vivo y
aprobado por el usuario; el borrador por conversación (`4c17ca75`), también; que sobreviva al cierre de la app (`0751765b`), también.
- Causas: el campo del teléfono no atendía ni el teclado ni el pegado, y el ajuste de la tecla de envío no salía del IDE (`init` no se
  envía fuera). El punto gris era otro fallo: `.tabDot` iba en el CSS después de los colores de estado y los tapaba.
- Hecho: pegar y arrastrar imágenes; Ctrl/Cmd+Enter envía siempre; Enter envía solo en un PC y si el IDE está así (mensaje nuevo
  `sendKey`); Enter y Escape en las listas de `/` y `@`; no se envía mientras se prepara una imagen. Nota en `remote-access.md`.
- Necesita desplegar el relay. Con un plugin anterior funciona todo menos enviar con Enter a secas.
- Solo imágenes por decisión del usuario (2026-12-28). Para otros archivos haría falta un campo nuevo en `prompt` y que el IDE los
  guarde en `PastedFiles`, algo bloqueado a propósito desde el teléfono.
- Límites aceptados: `/model ` sin argumento se puede enviar; un archivo soltado fuera del campo lo abre el navegador.
- Fuera: flechas en las listas, Escape para parar y editar la cola.
- **Borrador por conversación** (2026-12-30), con el teléfono y con el PC: lo escrito se perdía al salir a otra pantalla, y al cambiar de
  pestaña aparecía en la otra conversación, listo para enviarse allí. Ya pasa en el original.
  - Hecho: un `Map` en memoria por conversación y por escenario en marcha (`mobile/drafts.ts`), con `key` en `Composer`; el texto va además
    a `localStorage`, una clave por borrador, y se borra al vaciar el campo, al olvidar el IDE o a los 14 días sin editarlo. `fill` se consume al aplicarse, y `refill` ya no pasa por el estado de `Thread`.
  - Límites aceptados: una imagen que aún se comprime al salir se descarta; las imágenes no sobreviven a una recarga; un texto de más de
    100 000 caracteres, o escrito con el espacio del navegador lleno, solo vive en memoria; con dos ventanas gana lo último escrito; y el
    borrador de una pestaña `main` cerrada puede aparecer en otra `main` vacía, porque es el único identificador que se repite.
  - Descartado: una espera antes de guardar (tras una recarga volvería un texto ya enviado) y guardar todos los borradores en una sola
    clave (uno que no cabe borraba los demás); `sessionStorage`, que se pierde al cerrar la app instalada (visto por el usuario); borrarlos
    al recibir `revoked`: ese aviso se puede falsificar, y las claves del emparejamiento también se quedan hasta «Forget»; y purgar según las
    pestañas del IDE: una recién creada desde el teléfono aún no figura.
  - Revisado dos veces por Neon y aprobado por el experto. Sin cambios de Kotlin. 33 comprobaciones en un
    Chrome sin ventana, con `Thread` y `ScenarioRun` reales, y otra cerrando el navegador del todo. Con todo lo pendiente: 2104 del webview.
  - Probado en vivo con el relay de `fork/test` (`4bef61a9`, 2026-12-30), confirmado por el usuario: el borrador por conversación.
  - Probado en vivo con el relay de `fork/test` (`aa060b42`, 2027-01-01): cerrar y abrir la app instalada. Sin confirmar: si el teclado del teléfono se
    cierra al cambiar de pestaña, y el dictado tras cambiar de conversación.
- Visto de paso, sin tocar: en un escenario en marcha el dictado no recibe token (`askForToken` en `App.tsx` solo lo pide desde una
  conversación). Leído en el código, no reproducido.
- Al día con el original (`bc3376d4`, 2026-12-30). Revisada por Neon y aprobada por el experto. Suite: 2011 tests de Kotlin, 0 fallos en
  Linux y en Windows; 2008 del webview; y 34 comprobaciones en un Chrome sin ventana, con pegado y arrastre simulados.
- Probada en vivo con `0.13.80-fork.ab508fd2` y el relay de `fork/test` (2026-12-28), confirmada por el usuario. Sin probar: Safari y
  macOS.
- **Riesgo**: choca con `feat/turn-spend` en `ClaudeSessionHub.kt`, `RemoteFeed.kt`, `facts.ts` y `facts.test.ts`; se conservan las dos
  partes, y `rerere` lo recuerda.
- Con todo lo pendiente (`0.13.80-fork.ab508fd2`): 2088 tests de Kotlin, 0 fallos en Linux, y 2089 del webview.

**`fix/revoke-during-resume`** — una reconexión en curso puede sobrevivir a la revocación.
- Causa: `RemoteAgent.sessionInit` lee la clave y más abajo instala la sesión (`sessions.offer`). Si `revoke` entra en medio, la sesión se
  instala después de cerrarla y vive en memoria hasta reiniciar el IDE. El `state.remember` del final también puede devolverlo a la lista.
- Ya pasa en el original. Encontrado por Neon y el experto, y comprobado leyendo el código; no reproducido.
- Enfoque a valorar: un cerrojo común con `revoke`, y volver a mirar la lista justo antes de instalar la sesión.
- Se apoya en el PR 48, ya integrado (`isPaired`). Ese PR no menciona este fallo, por ser de seguridad y no tener arreglo todavía.

**`fix/remote-state-threads`** — `RemoteState` no protege sus listas (`devices`, `revoked`).
- Las tramas llegan por el hilo del WebSocket, y aprobar o revocar, por otro. Un choque lanza una excepción que sale de
  `RelayLink.onBinary` (`onSuccess(onFrame)` queda fuera del `runCatching`), y la línea se corta y reconecta.
- Ya pasa en el original. Leído en el código, no reproducido.
- Enfoque a valorar: proteger `RemoteState` y capturar en `onBinary` lo que lance `onFrame`. Mirar si va con la anterior.

**`fix/command-title-purpose`** — `/review fase actual del plan de facturación` se titula «Fase actual plan de facturación»: falta que es una
revisión. Ya pasa en el original.
- Causa: `SessionTitle.describeCommand` solo envía `the /review command: <argumentos>`. El modelo que pone el título no ve la conversación ni
  el comando. La descripción que `ClaudeCommandHints` ya lee del disco no llega hasta ahí.
- **Enviar solo la descripción, o el comando entero, no cambia el título.** Hay que pedir además que nombre el tipo de trabajo. Textos medidos
  en 2.1.358, como párrafos aparte detrás de la frase actual:
  - con descripción: `What the /review command does: <descripción>` y `When that says what kind of work this is, name it in the title together
    with the subject.` → «Revisión fase plan de facturación»;
  - sin ella: `When the name of the command says what kind of work this is, name it in the title together with the subject.` → `/code-review`
    da «Code review plan de facturación».
- Un comando genérico (`/working-steps`) o de nombre opaco (`/cp`) sigue dando el tema de los argumentos. Con `persist: true`, como lo envía
  el panel, funciona igual (un intento por caso). El idioma sigue casi siempre al de los argumentos. Sin argumentos ni descripción, el título sigue
  siendo «/code-review command».
- Plan, aprobado por el experto:
  - `SessionTitle.describe(text, purposeOf)`: descripción en una línea y de 300 caracteres como máximo; una vacía cuenta como que no hay. El tope
    de 1000 se mantiene y ceden los argumentos, nunca la instrucción del final. Con `/` en el nombre (una ruta) o más de 100 caracteres, la
    frase de hoy.
  - `ProjectCatalog`: guardar `scan.hints` en un campo `@Volatile` junto a `hintStamp = scan.stamp`, después de la guarda del escaneo incompleto
    y antes de salir porque nada cambió. `commandDescription(name)`: primero el disco, sin los `user-invocable: false`, y luego `added.all()`.
  - Llega a `ClaudeSession` como `titleWanted`: por `ClaudeSessions` y `ClaudeSessionHub`.
  - Tests en `SessionTitleTest` (cambian los que comparan la frase exacta) y nota en `tab-names.md`.
- Toca la misma función que `fix/command-image-placeholder`: mirar si van juntas. Scripts de medición en `build/title-probe` (locales, sin
  versionar).

**`feat/subagent-window`** — implementada y subida (`d1aace05`, 2027-01-01), al día con el original; falta la prueba en vivo.
- Causas: el informe entregado con `SubagentHandback` se dibujaba como «SubagentHandback…»; el acceso al agente se ocultaba al terminar; y el
  CLI no envía el texto de un agente de primer plano sin `--forward-subagent-text` (el de uno en segundo plano sí). Medido en 2.1.358.
- Hecho: el informe en la tarjeta, una sola vez, también al reabrir; «Registro completo» abre la conversación del agente desde
  `subagents/agent-<id>.jsonl` con el `Feed` normal, por páginas (`SubagentLog.kt`, `SubagentWindow.tsx`); el flag, si el CLI lo conoce; y un
  agente reanudado con `SendMessage` ya no crea una segunda tarjeta con JSON (pasaba en el original). Nota en `subagents.md`.
- Fuera: la ventana en el teléfono, por decisión del usuario (`subagentLog` está en `RemoteCommands.DENIED`). El informe y el texto en vivo sí
  le llegan, desplegando el relay.
- Límites aceptados: un agente en segundo plano que acaba a mitad de un turno (9 de 43 reales) no tiene informe en la tarjeta al reabrir, en la
  ventana sí: el transcript lo guarda como `attachment`, que el historial no lee. Y con la ventana abierta, Escape la cierra antes que la lista
  de `/`.
- Revisada por Neon y aprobada por el experto; después se añadió lo de `SendMessage`, que solo revisó el experto. Suite: 2045 tests de Kotlin,
  0 fallos en Linux y en Windows; 2026 del webview. Con lo pendiente: 2108 de Kotlin en Linux y 2160 del webview, 0 fallos. Un Chrome sin
  ventana comprobó el botón, la ventana, las páginas, Escape y `/clear`.
- Falta para el PR: la prueba en vivo y las capturas de antes y de ahora (harness: «A subagent call», los dos últimos checkpoints).
- **Riesgo**: choca con `feat/turn-spend` en `ClaudeSession.kt` y `App.tsx`; se conservan las dos partes (`promptSuggestions = suggestions` y
  `subagentText`; los dos `Provider`), y `rerere` lo recuerda.

**`fix/empty-tab-resume`** — una pestaña vacía puede quedarse sin poder arrancar su proceso.
- Causa: el CLI da un id en cuanto arranca, pero no crea el transcript hasta el primer mensaje. Si ese proceso se duerme, se reinicia (añadir
  o quitar un MCP) o se cae antes, `ClaudeSession.start` pide `--resume` con ese id. Solo lo comprueban los forks y `moveTo`.
- Comprobado en 2.1.358: con un id sin transcript, el CLI sale con código 1 y «No conversation found with session ID». Lo demás está leído en el código por el experto, no reproducido. Ya pasa en el original.
- Cómo reproducirlo: en una pestaña vacía, abrir la pantalla MCP, añadir o quitar un servidor y enviar un mensaje.
- Enfoque a valorar: no fiarse de un id que la propia sesión recibió sin que entrara ningún mensaje. Mirar el disco para todas tiene un
  riesgo: `transcriptFile` también da null si la búsqueda falla (WSL), y una conversación real empezaría en blanco.

**`fix/orphan-after-ide-kill`** — el proceso del CLI sobrevive a un IDE matado y termina su turno solo.
- Visto en vivo en Windows el 2027-01-01, al probar el PR 51 (CLI 2.1.358): el IDE murió unos segundos después del envío y el agente siguió
  usando herramientas algo más de dos minutos, hasta acabar el turno. Después el proceso ya no estaba. Nada del código lo impide en el original.
- Dos procesos no llegan a escribir el mismo transcript: el registro del CLI lo muestra vivo, y `ConversationHolders` retiene la pestaña hasta
  que termine (`TerminalDesk.holdElsewhere`). Pero la trata como abierta en una terminal ajena: sin Stop, y lo escrito espera en la cola.
  Leído en el código, no visto: en esa prueba el plugin estaba desactivado al volver.
- Falta medir: qué hace el CLI si en ese estado necesita un permiso o una respuesta (podría quedarse esperando y retener la pestaña), y qué
  pasa en Linux y macOS. En WSL el registro no se consulta: ahí sí podría haber dos procesos sobre el mismo transcript.
- Enfoque a valorar: reconocer al volver que ese proceso lo lanzó el plugin (guardar su pid y su hora de inicio con la pestaña) y ofrecer
  pararlo. No matarlo solo: puede estar a mitad de una escritura. Los de otros no se tocan, como ahora.

## Probar juntas las ramas pendientes

`fork/test` es la rama para probar el plugin y el relay propio con todo lo pendiente a la vez: `main` más cada
rama `fix/...` de la cola y del PR abierto. Es desechable: no se hace PR desde ella y no se mezcla en nada.

```
git switch -C fork/test main        # la rehace desde cero cada vez
git merge --no-edit fix/relay-rate-recovery   # una rama por merge: un octopus no admite conflictos
git merge --no-edit fix/restore-tab-first-turn
git merge --no-edit fix/command-behind-text
git merge --no-edit fix/remote-desktop-composer
git merge --no-edit feat/timeline-whole-conversation
git merge --no-edit fix/history-conversation-id
git merge --no-edit feat/subagent-window
git merge --no-commit feat/turn-spend   # choca con las dos ramas anteriores a la del historial y lleva una corrección a mano: ver sus «Riesgo»
./scripts/fork-release.sh           # versión <versión>-fork.<commit>
git push --force-with-lease origin fork/test   # con el permiso habitual
```

**Cada ZIP se entrega con su guía de prueba, sin que el usuario la pida**, en la misma respuesta. Breve, y solo con lo que cambia en
ese ZIP:

1. **Instalar**: la ruta del ZIP y, si cambia el relay o el cliente del teléfono, el comando para desplegarlo en la Pi y el aviso de
   cerrar y volver a abrir la página. Si no cambia, se dice que el relay no hace falta.
2. **Probar**: una tabla de pasos, «Qué hacer» y «Qué esperar», en el orden en que se hacen, con el PC y el teléfono por separado. Cada
   paso es una acción concreta y un resultado que se ve en pantalla; si hay que preparar algo antes (dos conversaciones con el mismo
   título), es el primer paso.
3. **Si falla**: qué mandar (captura, texto exacto, qué paso).
4. Lo que otra rama del mismo ZIP tenga anotado como «Falta en vivo», en una línea aparte.

El resultado de la prueba se anota en la entrada de la rama, y las cifras y lo no probado se actualizan en el borrador del PR.

- **Única excepción a «nunca `force-push`»**: el relay propio la descarga de GitHub, así que se sube, y como se
  rehace desde cero cada vez, se sobrescribe. Ninguna otra rama se sube así.
- Rehacerla desde `main` en cada prueba evita arrastrar resoluciones viejas; `rerere` recuerda los conflictos ya
  resueltos entre ramas.
- Si una mezcla choca, el conflicto se resuelve aquí para probar, y otra vez en la rama cuando le toque
  publicarse sobre lo que haya integrado el mantenedor.
- El relay propio (Raspberry Pi, `D:\Vault\projects\bash\developer\accrelay.sh`) se despliega desde esta rama,
  que trae `relay/` y el cliente del teléfono que sirve (`webview/`): en la Pi,
  `./accrelay.sh update --source fork --branch fork/test`; para volver al mantenedor,
  `./accrelay.sh update --source upstream`. La elección se guarda y el cron la respeta.
- **Después de desplegar en la Pi, cerrar y volver a abrir la página en el teléfono.** El relay sirve el cliente
  nuevo, pero una página o app que sigue abierta conserva en memoria el JavaScript con el que se cargó. Así se
  dio por fallida una prueba del PR 47 que funcionaba.

## Traer los cambios del mantenedor sin perder los propios

```
git switch main
git status                      # debe estar limpio
git pull --ff-only origin main  # si falla, las historias divergieron: revisar antes de seguir
git fetch upstream
git merge upstream/main
# resolver conflictos si los hay (reglas abajo), pasar pruebas
git push origin main
```

- **Merge, no rebase:** la historia de ambos lados queda intacta y Git puede reutilizar resoluciones anteriores;
  un rebase reescribiría commits ya publicados en cada sincronización.
- **Para que haya pocos conflictos:** lo propio va en archivos nuevos siempre que se pueda. Si hay que tocar un
  archivo del mantenedor, cambio pequeño y en un commit aislado.
- **Al resolver un conflicto, por cambio y no por archivo entero:**
  - parte del mantenedor sin divergencia deliberada → gana su versión;
  - divergencia deliberada (listada abajo) → se conserva la propia, sin descartar las mejoras compatibles que el
    mantenedor hizo en el mismo archivo;
  - lo que no encaje en ninguno de los dos casos → preguntar al usuario, no decidir solo.
- Con `rerere.autoupdate` una resolución reutilizada puede quedar ya preparada: revisar también
  `git diff --cached` antes de cerrar el merge.
- **Después del merge**, antes de subir: en `webview/`, `pnpm tsc --noEmit` y `pnpm vitest run`; y los tests de
  Kotlin de lo que haya cambiado (ver «Compilar» para Java en Windows).
- La versión (`gradle.properties`) y el `CHANGELOG.md` son del mantenedor: no se tocan en `main`.

## Divergencias deliberadas respecto al original

Todo lo que `main` tiene distinto del original y debe sobrevivir a las sincronizaciones. Cada divergencia
nueva se anota aquí en el mismo commit que la introduce.

| Archivo | Por qué |
|---|---|
| `.claude/rules/repo-workflow.md` | Este archivo |
| `scripts/fork-release.sh` | Compilación local del plugin (abajo) |

## Compilar un release local para probarlo

```
./scripts/fork-release.sh                       # versión <versión>-fork.<commit>
./scripts/fork-release.sh 0.13.68-x             # versión exacta
# en una rama que no tiene el script (rama de PR); si git show falla, no se ejecuta nada:
release=$(git show main:scripts/fork-release.sh) && bash -c "$release" fork-release
```

Compila el checkout del directorio actual y deja el zip en `build/distributions/`. Instalar: Settings → Plugins
→ ⚙ → Install Plugin from Disk. El sufijo distingue la versión de la del Marketplace; una versión nueva del
Marketplace la reemplazará si se acepta la actualización.

- **Windows (Git Bash):** Gradle no puede lanzar `pnpm` (es un `.cmd`) y el script `build` de `webview/`
  termina en `! grep ...`, que `cmd` no entiende. El script compila la interfaz por su cuenta (lee el comando
  `build` de `webview/package.json` y lo ejecuta en bash) y salta `installWebview`/`buildWebview` en Gradle.
  Sin `JAVA_HOME` ni `java` en el `PATH`, usa el JBR de un IDE de JetBrains en `C:\Program Files\JetBrains`.
  Para tests de Kotlin a mano:
  `JAVA_HOME="/c/Program Files/JetBrains/<IDE>/jbr" ./gradlew test --tests '...' -x installWebview -x buildWebview`.
  Si tras cambiar de rama salen decenas de `NoSuchMethodError` en los tests, no son fallos: la caché de Gradle
  (`org.gradle.caching`) devolvió tests compilados contra las clases de otra rama, y `clean` no la vacía. Se
  repite con `--rerun-tasks --no-build-cache` (visto al rehacer `fork/test` el 2026-12-16, y en WSL al probar dos ramas seguidas
  en el mismo clon el 2026-12-25).
  Nunca dos Gradle a la vez, ni en worktrees distintos: comparten el IDE extraído en `~/.gradle/caches`, y uno lo
  borra a medias mientras el otro lo usa. Aparecen fallos falsos (`JPEGImageWriter`, visto el 2026-12-23), y se
  regenera solo al ejecutar uno único; si no, con el daemon inactivo, `./gradlew --stop` y repetir (2026-12-23). Linux en
  WSL sí puede ir en paralelo: tiene su propia caché.
- **Linux / WSL:** necesita JDK 21+, Node y pnpm instalados; ahí el script ejecuta `gradlew buildPlugin` sin
  rodeos. En WSL conviene clonar dentro del sistema de archivos de Linux, no en `/mnt/...` (mucho más lento).
- **Entorno de Linux ya preparado** en WSL (Ubuntu 24.04), en `~/cwi-linux` (6,3 GB, sin `sudo`; no borrar: incluye el IDE
  descargado): `jdk`, `node`, `pnpm/bin`, `gradle` (caché), `cli` (Claude Code 2.1.357) y `repo` (clon del fork). La suite
  de Kotlin tarda unos 3 minutos. Con un script, no con `bash -lc`, que hereda el `PATH` de Windows:
  ```
  R=~/cwi-linux; export JAVA_HOME=$R/jdk GRADLE_USER_HOME=$R/gradle PATH=$R/jdk/bin:$R/node/bin:$R/pnpm/bin:/usr/bin:/bin
  cd $R/repo && git fetch origin && git switch --detach origin/<rama>
  bash ./gradlew test --continue --no-daemon -x installWebview -x buildWebview
  ```
  Para cambios sin commit: clonar `repo` en otra carpeta y aplicar ahí `git diff --binary`. Para ver qué envía el CLI sin
  llevar credenciales a WSL, `ANTHROPIC_BASE_URL` apuntando a un servidor local que imite la API.

## Si el fork pasa a ser independiente

- **Técnico:** con un ID de plugin propio, el fork y el plugin del Marketplace pueden instalarse a la vez; con el
  mismo ID se reemplazan entre sí.
- **Licencia:** `LICENSE` (Elastic 2.0) dice que el nombre «Amazing Claude Code», el logo y el ID del plugin no
  están cubiertos por la licencia, y entre sus limitaciones están no ofrecerlo a terceros como servicio alojado
  y no quitar avisos de licencia. Antes de distribuir el fork, releer `LICENSE` completo. El relay (`relay/`)
  es Apache-2.0.
