# §1 — Webapp (PWA) desde el código de `mobile/`

## Por qué

Para dos iPhones, una app nativa obliga a pagar Apple Developer o a renovar la firma cada 7 días
(AltStore/SideStore, y sin push). Una PWA añadida a la pantalla de inicio no caduca, se actualiza
sola al desplegar y, desde iOS 16.4, recibe Web Push sin cuenta de pago.

Comprobado el 2026-12-09: `npx expo export --platform web` ya compila todas las pantallas sin
cambios (`react-native-web` y `react-dom` ya son dependencias) y la pantalla de login se ve bien
en Chrome. Lo nativo está en ~25 de 144 archivos.

## Decisiones tomadas

### §1.1 Un solo código, overrides por plataforma

- Se sigue usando `mobile/` con Expo Router. Lo que no existe en web se resuelve con archivos
  `nombre.web.ts(x)` junto al nativo (Metro los elige solo) o con `Platform.OS === 'web'` si son
  dos líneas.
- Salida web: `web.output: 'single'` en `app.config.ts` (SPA: un `index.html` y los bundles en
  `_expo/static/`). Nada de render en servidor.
- Equivalentes web:

  | Nativo                                                | Web                                                                 |
  | ----------------------------------------------------- | ------------------------------------------------------------------- |
  | `expo-secure-store` (token)                           | Nada: la sesión es una cookie `HttpOnly` (§1.2)                     |
  | Preferencias en almacenamiento seguro/MMKV            | `localStorage`, mismas claves `splitlite.*`                         |
  | `@expo/ui` menu, segmented-control, datetime-picker   | Componentes web propios, accesibles (teclado y lector de pantalla)  |
  | `expo-glass-effect`                                   | Fondo sólido con los tokens de `src/theme/tokens.ts`                |
  | `expo-haptics`                                        | No hace nada                                                        |
  | `expo-symbols`                                        | Los iconos de `@expo-google-fonts/material-symbols`, ya instalados  |
  | `expo-file-system` + `expo-sharing` (descargar datos) | Descarga con `Blob` + `<a download>`                                |
  | Compartir invitación                                  | `navigator.share` si existe, si no copiar al portapapeles con aviso |
  | `expo-notifications`                                  | Web Push (§1.4)                                                     |

### §1.2 Sesión web por cookie, mismo origen

- La web se sirve desde el mismo origen que la API, así que no hay CORS ni dirección de servidor
  que pedir: en web la pantalla de login no muestra el campo "Servidor" y usa
  `window.location.origin`.
- `auth.login` acepta una opción para pedir cookie (p. ej. `{ ..., session: 'cookie' }`). En ese
  caso el servidor crea la misma `Session` de siempre, pero responde con
  `Set-Cookie: split_lite_session=<token>; HttpOnly; SameSite=Strict; Path=/; Max-Age=<vida de la sesión>`
  más `Secure` salvo en `http://localhost`, y **no** devuelve el token en el cuerpo.
- `createTRPCContext` acepta el bearer (app nativa) o, si no hay, la cookie. `auth.logout` borra
  la sesión y expira la cookie.
- CSRF: con sesión por cookie, toda petición que no sea GET tiene que traer `Origin` y debe
  coincidir con el host. `isSameOrigin` de `server/src/server/admin/routes.ts` acepta que falte
  `Origin`; para la cookie hace falta la variante estricta (extrae una función común con test).
  Con bearer no se exige.
- El cliente web llama a la API en `/api/trpc` con `credentials: 'same-origin'` y guarda en
  `localStorage` solo los datos no secretos del usuario (nombre, moneda), nunca el token.

### §1.3 El servidor sirve la web

- Orden de rutas en `server/src/index.ts`: `/api/trpc/*`, `/health`, `/admin*`, luego archivos
  estáticos de la web, y como último recurso `index.html` (rutas de la SPA). `/` deja de
  redirigir a `/admin`.
- Carpeta de la web: variable `WEB_DIR` (por defecto `./web`, relativa a `server/`). Si no existe,
  el servidor arranca igual y `/` responde 404 con un mensaje que dice cómo construirla.
- Caché: `/_expo/static/**` con `Cache-Control: public, max-age=31536000, immutable`;
  `index.html`, `manifest.webmanifest` y `sw.js` con `no-cache`. Tipos MIME correctos. Sin
  path traversal (`..`, rutas absolutas, symlinks fuera de `WEB_DIR`): con test.
- Sin dependencias nuevas para esto: `node:fs`/`node:path` bastan.
- Imagen: el `Dockerfile` pasa a la raíz del repo, multi-stage:
  1. etapa `web` con `FROM --platform=$BUILDPLATFORM` (no se emula con QEMU): instala `server/`
     (genera tipos de Prisma) y `mobile/`, y ejecuta `expo export --platform web`;
  2. etapa final igual que hoy (`server/`, solo deps de producción) más la web copiada a
     `/app/web`.
     Actualiza `.dockerignore`, `docker-compose.yml` (raíz), `.github/workflows/release.yml`
     (`context: .`) y los README.

### §1.4 PWA y Web Push

- Instalable en iOS: `manifest.webmanifest` (`name`, `short_name`, `display: standalone`,
  `start_url: /`, `theme_color`/`background_color` de los tokens, iconos 192/512 y maskable),
  `apple-touch-icon` 180×180, `<meta name="apple-mobile-web-app-capable">`,
  `apple-mobile-web-app-status-bar-style`, `viewport-fit=cover` y safe areas respetadas. Los
  iconos salen de `mobile/assets/icon.png`.
- Service worker `sw.js` mínimo: **sin caché offline** (siempre red, para que un despliegue se vea
  al momento). Solo `push` → `showNotification` y `notificationclick` → enfocar o abrir la ruta
  que trae la notificación.
- Servidor: dependencia `web-push` (versión exacta actual). Claves VAPID generadas solas la
  primera vez y guardadas junto a la base de datos (en la carpeta de `DATABASE_URL`, archivo
  `vapid.json`, permisos 0600), para que no haga falta configurar nada. El `subject` VAPID sale
  de la variable opcional `VAPID_SUBJECT` (`mailto:` o `https:`), por defecto
  `https://github.com/nathanredblur/split-lite`. Documéntala en `.env.example` y el README.
- Modelo nuevo `WebPushSubscription` (`endpoint` único, `p256dh`, `auth`, usuario y sesión, fechas),
  ligado a la sesión como `DevicePushToken`: se borra al cerrar sesión. Procedimientos para leer la
  clave pública, registrar y quitar una suscripción.
- `notificationService` envía a los tokens de Expo **y** a las suscripciones web, con el mismo
  título, cuerpo y ruta. Una suscripción que responde 404/410 se borra.
- Cliente: el permiso se pide solo tras pulsar un botón (iOS lo exige). En iOS dentro de Safari
  (no instalada), en lugar del botón se explica cómo "Añadir a pantalla de inicio". El ajuste de
  notificaciones de la cuenta funciona igual que en nativo.

## Fuera de alcance

- Modo sin conexión, caché de datos en el service worker.
- Quitar o cambiar la app nativa.
- Cloudflare Access, cambios en `/admin` (salvo el reordenamiento de rutas de §1.3).
