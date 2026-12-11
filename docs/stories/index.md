# Historias

Una historia por archivo (`SN.md`). Esta tabla manda en el estado: una fila se marca ☑ cuando la
historia entera está verificada. Dependencias: ids separados por comas, `—` si no hay, o `todas`.

<!-- prettier-ignore -->
| # | Historia | Depende de | Estado |
|---|---|---|---|
| [S1](S1.md) | La app funciona en el navegador, servida por el servidor | — | ☑ |
| [S2](S2.md) | Se instala en el iPhone como app (PWA) | S1 | ☑ |
| [S3](S3.md) | Notificaciones Web Push | S2 | ☑ |
| [S4](S4.md) | Versión 0.2.0 lista para publicar | S1, S2, S3 | ☑ |
| [S5](S5.md) | Importar un export CSV de Splitwise | — | ☑ |
| [S6](S6.md) | Web nueva con Astro: base, diseño y login | S5 | ☐ |
| [S7](S7.md) | Web Astro: saldos, amigos y grupos | S6 | ☐ |
| [S8](S8.md) | Web Astro: gastos y liquidaciones | S7 | ☐ |
| [S9](S9.md) | Web Astro: actividad, cuenta, PWA y Web Push | S8 | ☐ |
| [S10](S10.md) | La web Astro pasa a `/` y se publica | S9 | ☐ |
