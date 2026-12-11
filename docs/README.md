# Split Lite — punto de entrada

App para dividir gastos con amigos, con servidor propio. `server/` es la API tRPC (Node 22, Prisma,
SQLite) más `/admin`; `mobile/` es la app Expo (iOS/Android). Este track la convierte también en
**webapp instalable (PWA)** servida por el propio servidor, desde el mismo código de `mobile/`.

| Qué                                            | Dónde                                          |
| ---------------------------------------------- | ---------------------------------------------- |
| Historias, estado y dependencias               | `docs/stories/index.md` y `docs/stories/SN.md` |
| Spec por secciones (§N)                        | `docs/spec/index.md`                           |
| Cómo probar la web en el navegador             | `docs/visual-check.md`                         |
| Estado del orquestador                         | `docs/orchestration/state.md`                  |
| Detalles de la app móvil (stores, i18n, links) | `mobile/README.md`                             |

## Entorno

- Node 22, pnpm 10 (`packageManager` de cada `package.json`). Instala en este orden, porque la app
  importa código y tipos generados del servidor: `cd server && pnpm install`, luego
  `cd ../mobile && pnpm install`.
- Servidor: `cd server && ADMIN_PASSWORD=test-admin-password pnpm dev` (puerto 3000, SQLite en
  `server/data/`).
- Comprobaciones (las mismas que corre `verify`):
  - `server/`: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm format:check`.
  - `mobile/`: `pnpm lint`, `pnpm typecheck`, `pnpm test` (`node --test` con `tsx`),
    `pnpm format:check`, y `npx expo export --platform web`.
  - Imagen: `docker build .` (desde S1b el `Dockerfile` está en la raíz).
- Producción: imagen `ghcr.io/nathanredblur/split-lite`, publicada al subir un tag `vX.Y.Z`
  (`.github/workflows/release.yml`). Corre en el Mac de casa detrás de Cloudflare Tunnel como
  `https://split.nathanredblur.dev` (repo local `~/my-projects/home-server`, carpeta
  `split-lite/`). No lo toques desde una entrega. Tras cada release, el orquestador actualiza la
  versión en su `docker-compose.yml` (con copia de `data/` en `data/backups/`), hace
  `docker compose pull && up -d`, comprueba la URL pública y avisa al usuario para validar.

## Reglas

- Servidores de prueba: en un puerto libre (no asumas 3100) y páralos solo por el PID que lanzaste, nunca buscando quién usa el puerto.
- Una entrega = un commit en `main`, mensaje en inglés, imperativo, ≤72 caracteres. Sin
  atribución a Claude. No hagas push: lo hace el orquestador.
- La app nativa (iOS/Android) tiene que seguir compilando y comportándose igual. Lo específico de
  web va en archivos `*.web.ts(x)` junto al nativo, o detrás de `Platform.OS === 'web'` cuando son
  dos líneas. No borres código nativo.
- Textos de UI siempre por i18n (`mobile/src/i18n/locales/en.json` y, al menos, `cloud/es.json`).
- Dependencias nuevas: solo las que pide la spec, versión exacta y actual, y después
  `pnpm audit --audit-level=moderate`.
- Errores con mensaje accionable; nunca los tragues. Tests de comportamiento, colocados
  (`*.test.ts`), que fallen si rompes el código.
- No cambies el esquema de la base de datos fuera de lo que diga la historia; si lo cambias, crea
  la migración con `pnpm db:migrate --name <nombre>` y haz commit de ella.
- Lee la spec (§1) antes de empezar: ahí están las decisiones ya tomadas. Si algo no cuadra,
  pregúntalo al orquestador en lugar de decidir otra arquitectura.
