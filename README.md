# Split Lite

Una app para dividir gastos con amigos, con tu propio servidor. Es una versión simplificada de
[SplitPro](https://github.com/oss-apps/split-pro): la app móvil de
[split-pro-cloud](https://github.com/oss-apps/split-pro-cloud/tree/main/mobile) apuntando a un
backend mínimo que tú alojas.

- `server/`: API tRPC (Node 22 + Prisma + SQLite) y una página de administración para crear cuentas.
- `mobile/`: la app de iOS y Android (Expo). Al iniciar sesión pides la dirección del servidor, el
  usuario y la contraseña. Del mismo código sale la web (instalable en el iPhone), que sirve el
  propio servidor.

No hay registro público: el administrador crea las cuentas desde `/admin`, como en
[openGym](https://github.com/DuarteSantos8/openGym).

## Servidor con Docker

```sh
echo 'ADMIN_PASSWORD=una-contraseña-larga' > .env   # 12 caracteres o más
docker compose up -d
```

Usa la imagen publicada `ghcr.io/nathanredblur/split-lite` (amd64 y arm64). Para actualizar:
`docker compose pull && docker compose up -d`.

El servidor queda en `http://localhost:3000`, con la web en `/`, y la base de datos en
`./data/split-lite.db`. Abre
`http://localhost:3000/admin` (cualquier usuario y la `ADMIN_PASSWORD`) para crear cuentas,
cambiar contraseñas o quitar usuarios.

Para usarlo desde un teléfono, ponlo detrás de un proxy con HTTPS (Caddy, Traefik, nginx,
Cloudflare Tunnel…). Las versiones de la app que se publican solo se conectan a servidores
`https://`; `http://` funciona únicamente en builds de desarrollo, contra tu red local.

## Servidor sin Docker

```sh
cd server
cp .env.example .env      # y cambia ADMIN_PASSWORD
pnpm install              # también genera el cliente de Prisma
pnpm start                # aplica las migraciones y arranca
```

`pnpm dev` arranca con recarga automática. Variables (ver `server/.env.example`):

| Variable                 | Para qué                                                           |
| ------------------------ | ------------------------------------------------------------------ |
| `ADMIN_PASSWORD`         | Protege `/admin`. Obligatoria, 12 caracteres o más.                |
| `PORT`                   | Puerto, `3000` por defecto.                                        |
| `DATABASE_URL`           | Archivo SQLite, `file:./data/split-lite.db` por defecto.           |
| `EXPO_ACCESS_TOKEN`      | Opcional: solo si activas la seguridad de push en tu cuenta Expo.  |
| `TRUST_CF_CONNECTING_IP` | `1` si la única entrada es Cloudflare Tunnel (ver `.env.example`). |
| `WEB_DIR`                | Carpeta de la web, `./web` (relativa a `server/`) por defecto.     |
| `VAPID_SUBJECT`          | Opcional: contacto para Web Push (`mailto:` o `https://`).         |

Las claves de Web Push (notificaciones de la web instalada) se crean solas la primera vez en
`vapid.json`, junto a la base de datos (permisos 0600). Guárdalo con las copias de seguridad: si se
pierde, quien use la web tendrá que volver a activar las notificaciones.

| Ruta          | Qué sirve                                                           |
| ------------- | ------------------------------------------------------------------- |
| `/`           | La web (y cualquier otra ruta que no sea de abajo: rutas de la SPA) |
| `/api/trpc/*` | La API, para la app y la web                                        |
| `/admin`      | Página de administración de cuentas                                 |
| `/health`     | Comprobación de salud                                               |

La imagen de Docker ya trae la web. Para servirla sin Docker, constrúyela antes:
`cd mobile && npx expo export --platform web --output-dir ../server/web`.

Comprobaciones: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`.

## Usar en el iPhone (web)

No hace falta instalar nada desde la App Store: la web se instala como una app.

1. Abre en Safari la dirección del servidor (por ejemplo `https://split.midominio.com`). Tiene que
   ser `https://`.
2. Inicia sesión con tu usuario y contraseña. En la web no se pide la dirección del servidor: es la
   de la página.
3. Toca Compartir → **Añadir a pantalla de inicio** y abre Split Lite desde el icono nuevo.
4. Para las notificaciones, dentro de la app instalada ve a **Cuenta** y activa las notificaciones;
   acepta el permiso que pide iOS. Safari solo deja activarlas desde la app de la pantalla de
   inicio (iOS 16.4 o posterior), no desde una pestaña normal.

En Android y en el ordenador funciona igual desde Chrome (menú → Instalar app).

## App móvil

```sh
cd server && pnpm install   # la app usa el código compartido y los tipos generados del servidor
cd ../mobile && pnpm install
npx expo run:ios            # o run:android; Expo Go no sirve, usa módulos nativos
```

En la pantalla de inicio escribe la dirección del servidor (por ejemplo
`https://split.midominio.com`), tu usuario y tu contraseña. Más detalles en
[mobile/README.md](mobile/README.md).

Las notificaciones push necesitan un proyecto de EAS: ejecuta `npx eas-cli@latest init` en
`mobile/` y define `EAS_PROJECT_ID` al compilar. Sin él la app funciona, pero sin notificaciones.

## Publicar una versión

1. Sube `version` en `server/package.json` y haz commit.
2. `git tag v0.2.0 && git push origin v0.2.0` (el tag tiene que coincidir con esa versión).

El workflow [`release.yml`](.github/workflows/release.yml) construye la imagen y la publica en
GHCR con las etiquetas `0.2.0`, `0.2` y `latest`.

## Qué cambia respecto a SplitPro

- Usuario y contraseña en lugar de email, Google o Apple. Se añade a amigos por su nombre de usuario.
- Sin fotos de recibos, sin formulario de comentarios y sin borrar la cuenta desde la app (eso lo
  hace el administrador).
- La web es la misma app (del código de `mobile/`) servida por el servidor, no la web de SplitPro.
- Se mantienen grupos, saldos, liquidaciones, varios pagadores, gastos recurrentes y
  notificaciones push.

## Licencia

MIT, como [SplitPro](https://github.com/oss-apps/split-pro) y
[split-pro-cloud](https://github.com/oss-apps/split-pro-cloud), de los que parte. Ver
[LICENSE](LICENSE).
