# Orchestrator state

What can't be computed from files: who is working now, what to ask the user, and what is
pending outside the stories. Keep it short.

## Workers
(none)

## Questions



- Probar Web Push de punta a punta en el iPhone (no bloquea): con la PWA instalada, activar notificaciones, que otra cuenta añada un gasto y tocar la notificación. En headless no se puede conceder el permiso.

- Probar la PWA en un iPhone real (no bloquea): añadir a pantalla de inicio, icono, nombre, barra de estado claro/oscuro y notch. Solo puede hacerlo el usuario; S2a se verificó en emulación.

## Friction list

- S5a: `ImportedShare.paid` y `net` se confunden (el saldo es la suma de `net`); falta doc-comment.

- S2a: el icono maskable 512 es el mismo dibujo que el normal (sin zona segura); Android podría recortarlo.

- S1e: el grupo "Trip" de alice muestra "No members in the group yet." estando ella dentro; quizá la lista no cuenta al creador. Sin revisar.
- S1e: el tema claro/oscuro se lee al cargar; cambiarlo con la página abierta no repinta.

## Log

| Date | What | Approx. cost |
| ---- | ---- | ------------ |
| 2026-12-10 12:38 | auto started | — |
| 2026-12-10 | S1a OK 30f90c9 (opus/medium, ctx 23%) | 5h 37→42% |
| 2026-12-10 | S1b OK 0f88ba5 (opus/medium, reused, ctx 32%) | 5h 42→45% |
| 2026-12-10 | S1c OK 2144d43 (opus/medium, ctx 26%) | — |
| 2026-12-10 | S1d OK 9c83630 (opus/medium, ctx 47%) | — |
| 2026-12-10 | S1e OK 61f6e1e (sonnet/medium) — S1 cerrada | — |
| 2026-12-10 | S2a OK 3e043d9 (sonnet/medium) — S2 cerrada | — |
| 2026-12-10 | S3a OK 92bdf3e (opus/medium, ctx 26%) | — |
| 2026-12-10 | S3b OK fda1fa0 (opus/medium) — S3 cerrada | — |
| 2026-12-10 | S4a OK 997e55b (sonnet/medium) — S4 cerrada, track completo | — |
| 2026-12-10 | S5a OK bd0303c (opus/medium, ctx 31%) | — |
| 2026-12-10 | S5b OK a73f7cf + fixes fadacf8 (opus/medium) — S5 cerrada | — |
