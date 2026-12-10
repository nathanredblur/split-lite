# Historias

Una historia por archivo (`SN.md`). Esta tabla manda en el estado: una fila se marca ☑ cuando la
historia entera está verificada. Dependencias: ids separados por comas, `—` si no hay, o `todas`.

<!-- prettier-ignore -->
| # | Historia | Depende de | Estado |
|---|---|---|---|
| [S1](S1.md) | La app funciona en el navegador, servida por el servidor | — | ☑ |
| [S2](S2.md) | Se instala en el iPhone como app (PWA) | S1 | ☑ |
| [S3](S3.md) | Notificaciones Web Push | S2 | ☐ |
| [S4](S4.md) | Versión 0.2.0 lista para publicar | S1, S2, S3 | ☐ |
