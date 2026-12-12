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

## Contribuir con un PR

1. Crear la rama desde el original, nunca desde `main` (arrastraría los archivos propios del fork), y sin que
   siga a `upstream/main` (si no, `git pull` traería el original en vez de la rama del PR):
   ```
   git fetch upstream
   git switch --no-track -c fix/algo upstream/main
   ```
2. Commit y primer push con el permiso habitual: `git push -u origin fix/algo`.
3. Antes de abrir el PR, con el árbol limpio y tras `git fetch upstream`, `git diff --stat upstream/main...HEAD`
   debe listar solo el cambio, y ningún archivo de «Divergencias» (abajo).
4. **El PR en el original no se publica sin aprobación explícita del usuario en esa conversación**: preparar
   título y descripción, mostrarlos y esperar el «sí». Un «procede» anterior o genérico no cuenta.
5. Formato: el de los PR de terceros que el mantenedor integró hechos con Claude (#23, #24, #22):
   - título `fix(área): ...` / `feat(área): ...` en inglés, que describa el comportamiento;
   - descripción corta: problema con un ejemplo concreto, qué se cambió y dónde, una línea `Tested:` con los
     números reales (tsc, vitest, tests de Kotlin) y lo que **no** se probó (p. ej. «not clicked through in a
     running IDE»); si es independiente de otro PR abierto, decirlo;
   - commits con `Co-Authored-By: Claude ...` y la descripción terminada en
     `🤖 Generated with [Claude Code](https://claude.com/claude-code)`;
   - las notas de `.claude/rules/` de la función tocada se actualizan en el mismo PR (regla del proyecto).
6. Abrirlo contra el original:
   ```
   gh pr create --repo crmapache/amazing-claude-code --base main --head conkerick:fix/algo
   ```
7. Con el PR abierto:
   - cada push a la rama **actualiza el PR al instante**: no es un borrador local;
   - el mantenedor suele subir commits propios a la rama antes de integrarla (#22, #24–#27): antes de añadir
     nada, `git pull --ff-only`; si las historias divergen, revisar ambos lados antes de fusionar;
   - **nunca `force-push`** sobre ella.
8. Un PR pendiente **no se mezcla en `main`**: el mantenedor lo modifica al integrarlo y las dos versiones
   chocarían. Se espera a que lo integre y llega con la sincronización normal. Si se necesita antes, se compila
   el release desde la rama del PR o desde `fork/test` (ver «Probar juntas las ramas pendientes»). Si lo rechaza
   y aun así se quiere, entonces sí va a `main` y se anota en «Divergencias».

## Un PR abierto a la vez

Para no saturar al mantenedor, **en el original hay como máximo un PR nuestro abierto**. El siguiente se
publica solo cuando el anterior se integró o se rechazó, y siempre con la aprobación del paso 4.

- Las correcciones siguen haciéndose en su propia rama `fix/...` desde `upstream/main`, y se suben al fork
  (`git push -u origin fix/...`, con el permiso habitual): subir una rama al fork no abre nada en el original.
- Mientras esperan, se anotan en la cola de abajo, en el orden en que se publicarían.
- Antes de publicar una rama de la cola: `git fetch upstream` y `git rebase upstream/main` **solo si la rama
  nunca se subió**; si ya está en el fork, `git merge upstream/main` (nunca `force-push`). Después, el paso 3.
- Dos correcciones del mismo tema van en la misma rama y el mismo PR, no en dos.
- Si una rama de la cola toca lo mismo que el PR abierto, se resuelve al publicarla, sobre lo que el mantenedor
  haya integrado (gana su versión, como en «Traer los cambios»).

Cola (actualizar en el mismo commit en que cambia):

| Orden | Rama | Estado |
|---|---|---|
| — | `fix/phone-answer-closed-tab` | PR #32 abierto |
| 1 | `fix/relay-rate-limit` | Esperando: límite del relay, ritmo de envío del IDE y relay (código de cierre, límite por tipo) |
| 2 | `fix/remote-turn-state` | Esperando: «En marcha» y «Claude está pensando» en el teléfono para un turno cuyo inicio quedó fuera de la cola |
| 3 | `fix/revived-question-answered` | Sin empezar: una pregunta revivida tras reiniciar el IDE no se cierra en el teléfono |
| 4 | `fix/phone-paused-time` | Sin empezar: el teléfono no descuenta del tiempo trabajado las esperas por permisos, preguntas o planes |
| 5 | `fix/mobile-restore-pending-decisions` | Sin empezar: permisos, preguntas y planes pendientes que no aparecen en el teléfono si su entrada quedó fuera de la cola |
| 6 | `fix/mobile-restore-active-tasks` | Sin empezar: subagentes, workflows y comandos en segundo plano que el teléfono no muestra ni puede parar |
| 7 | `fix/mobile-restore-turn-phases` | Sin empezar: compactación y reintento en curso que el teléfono muestra como «pensando» |
| 8 | `fix/mobile-restore-carry-on-wait` | Sin empezar: la espera para continuar tras el límite y su «No continuar» desaparecen del teléfono |
| 9 | `fix/mobile-restore-session-settings` | Sin empezar: modo de permisos, estado real de Fast Mode y orden del mensaje del modelo en la restauración |
| 10 | `fix/mobile-restore-todo-list` | Sin empezar: la lista de tareas desaparece y sus actualizaciones posteriores se descartan |
| 11 | `fix/feedback-report-fields` | Sin empezar: el informe de depuración no reconoce `promptEcho` ni dice si un `status` es `running` o `idle` |

### Contexto para retomar

Una entrada por rama de la cola, breve: qué falla, qué se sabe, qué archivos mirar y qué falta. Las líneas son
de `upstream/main` al anotarlas y pueden moverse. Al avanzar se simplifica (lo resuelto se tacha o se quita);
cuando la rama se integra o se descarta, su entrada se borra: el historial queda en git.

**`fix/relay-rate-limit`** — hecha y subida; desplegada en la Pi y en el zip con `fork/test` (último probado:
`0.13.73-fork.2b3dd3c`).
- Falta: que el usuario confirme la prueba (cambio rápido de conversación sin lentitud, sin «Rechazado»).
  Desde las 18:04 del 2026-12-11, sin cortes en `idea.log`.

**`fix/remote-turn-state`** — el teléfono no muestra «En marcha»/Parar ni «Claude está pensando · X» con el
agente trabajando.
- Causa: la puesta al día del teléfono es la cola del diario (`CatchUp.tailOf`, 300 entradas / 1 MB); si el
  `status: running` o el `prompt` que abrió el turno quedó fuera, el teléfono cree que está en reposo.
- Hecha y subida (`5421f00`, `6234905`), aprobada por el experto: `SessionSnapshot.runningSeq`; `restoreFinished` lleva
  `runningSeq`/`runningSince`/`workingSince` solo al teléfono con cola truncada; `mobile/feed.ts` reinyecta
  el turno donde estaba su apertura (`applyHeld`). El snapshot se aplica bajo el lock del diario, `attach` lee
  en un solo corte y `/clear` es atómico. Tras la revisión de Neon: una restauración cortada que se cerró por
  silencio pide la siguiente vez desde 0 (`resumeSeq`), y un `promptEcho` no steering reinicia `workSince`.
  Después de la prueba en vivo (`6234905`): al volver a abrir una conversación, el teléfono espera su propia
  restauración y no aplica restos de una anterior (`awaitingRestore`). Nota en `remote-access.md`.
  Descartado: reinsertar la entrada (duplica el mensaje en la paginación), anteponer un `status` (rompe el
  reloj del trabajo) y el panel local (otra ruta de restauración).
- Probada en vivo con `0.13.73-fork.2b3dd3c`: funciona. El fallo visto al volver a una conversación era el
  teléfono con el JavaScript anterior en memoria. Falta probar `6234905` (cambios rápidos A → B → A).
- Riesgo: el PR #32 también cambia `attach`; conflicto probable.

**`fix/feedback-report-fields`** — el informe de depuración lee mal dos mensajes del IDE.
- `FeedbackReport.panelShape` (`feedback/FeedbackReport.kt`) espera `echo` y `payload.text("status")`, pero el
  hub emite `promptEcho` y `state`: un prompt sale como «promptEcho» sin su longitud y un estado como «status »
  sin decir `running` o `idle`. Visto al diagnosticar `fix/remote-turn-state`. Independiente de las demás.

**`fix/revived-question-answered`** — una pregunta respondida sigue «esperando» en el teléfono, y cada
respuesta extra le llega al agente como mensaje nuevo.
- Causa: tras reiniciar el IDE, la pregunta en la que acabó el reinicio revive como tarjeta (`revivedAsk`,
  `webview/src/feed/build.ts:989`). Sin proceso que la espere, `SessionPermissions.answerAsk` (`:313`) la
  manda como mensaje, pero no la recuerda (`remember`) ni avisa `askResolved`: el teléfono no se entera y
  una segunda respuesta vuelve a enviarse. Visto en `idea.log`: dos `No question waiting for an answer`
  con el mismo id.
- Enfoque propuesto: en esa rama de `answerAsk`, si el mensaje se entregó, `remember` + `askResolved
  "answered"`. Requiere saber si `hub.prompt(..., intoOpenTab = true)` entregó (pestaña cerrada → no marcar).
- No tocar: que `revivedAsk` reviva aunque la conversación siguiera tras el reinicio es decisión del
  mantenedor.
- Riesgo: el PR #32 cambia esa misma línea de `answerAsk` (`intoOpenTab`).

**`fix/phone-paused-time`** — el tiempo trabajado del teléfono incluye las esperas por decisiones.
- Causa: el panel descuenta las esperas por permiso, pregunta o plan con `attentionStarted`/`attentionEnded`
  (efecto sobre `awaitsYou` en `App.tsx`; `pausedMs`/`waitStartedAt`, `stintElapsed` en `build.ts:1235`). El
  teléfono no emite esas acciones, ni siquiera en vivo.
- Efecto: tras responder, «Claude está pensando · X» y la línea «Trabajó X» del final (`build.ts:1762`)
  suman la espera. Es solo una cifra inflada: no cambia el estado.
- Enfoque a valorar: emitir las mismas acciones en el teléfono (`mobile/feed.ts` o `mobile/App.tsx`), o
  calcularlas en el reductor compartido. Una espera anterior a una cola truncada no se puede reconstruir sin
  que el IDE envíe el total de pausas (como `workingSince` en `fix/remote-turn-state`).
- Depende de `fix/remote-turn-state` (`restoreFinished`, `RunningTurn`).

**Ramas 5 a 10: estado que el teléfono pierde si la entrada que lo fijó quedó fuera de la cola.** Misma raíz
que `fix/remote-turn-state` (la cola de `CatchUp.tailOf`, o un diario que ya expulsó la entrada), pero cada una
con su propia fuente de verdad: `ClaudeSessionHub.attach` no las reenvía fuera del diario, como sí hace con
`queue`, `effort`, `model`, `terminal`, `modStates` o `lastContextMessage`. Encontradas en la revisión de Neon
de `fix/remote-turn-state` (2026-12-11), ordenadas por el experto. La de decisiones pendientes se comprobó a mano en `attach`; el resto, leyendo el
código.
Todas dependen de `fix/remote-turn-state` si reutilizan `restoreFinished`.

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
  con `fix/remote-turn-state` el teléfono dice «pensando». No ocultar «pensando» en toda restauración truncada:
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

## Probar juntas las ramas pendientes

`fork/test` es la rama para probar el plugin y el relay propio con todo lo pendiente a la vez: `main` más cada
rama `fix/...` de la cola y del PR abierto. Es desechable: no se hace PR desde ella y no se mezcla en nada.

```
git switch -C fork/test main        # la rehace desde cero cada vez
git merge --no-edit fix/phone-answer-closed-tab   # una rama por merge: un octopus no admite conflictos
git merge --no-edit fix/relay-rate-limit
git merge --no-edit fix/remote-turn-state
./scripts/fork-release.sh           # versión <versión>-fork.<commit>
git push --force-with-lease origin fork/test   # con el permiso habitual
```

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
  dio por fallida una prueba de `fix/remote-turn-state` que funcionaba.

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
- **Linux / WSL:** necesita JDK 21+, Node y pnpm instalados; ahí el script ejecuta `gradlew buildPlugin` sin
  rodeos. En WSL conviene clonar dentro del sistema de archivos de Linux, no en `/mnt/...` (mucho más lento).

## Si el fork pasa a ser independiente

- **Técnico:** con un ID de plugin propio, el fork y el plugin del Marketplace pueden instalarse a la vez; con el
  mismo ID se reemplazan entre sí.
- **Licencia:** `LICENSE` (Elastic 2.0) dice que el nombre «Amazing Claude Code», el logo y el ID del plugin no
  están cubiertos por la licencia, y entre sus limitaciones están no ofrecerlo a terceros como servicio alojado
  y no quitar avisos de licencia. Antes de distribuir el fork, releer `LICENSE` completo. El relay (`relay/`)
  es Apache-2.0.
