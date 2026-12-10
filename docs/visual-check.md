# Probar la web en el navegador

Para workers y verificador. Usa una base de datos desechable y el puerto 3100, para no chocar con
nada (el 3000 y el 8744 pueden estar ocupados en este Mac).

## Antes de S1b (el servidor aún no sirve la web)

Solo se puede mirar la UI sin datos:

```sh
cd mobile && npx expo export --platform web --output-dir "$TMPDIR/split-lite-web"
python3 -m http.server 8790 --bind 127.0.0.1 --directory "$TMPDIR/split-lite-web"
```

## Desde S1b

```sh
cd mobile && npx expo export --platform web --output-dir ../server/web
cd ../server
DATABASE_URL="file:$TMPDIR/split-lite-check.db" ADMIN_PASSWORD=test-admin-password \
  PORT=3100 WEB_DIR=./web pnpm dev
```

`server/web/` está en `.gitignore`. Crea dos cuentas (contraseña `correct-horse`) para probar
amigos, grupos y saldos:

```sh
for u in alice bob; do
  curl -s -o /dev/null -w "$u %{http_code}\n" -u admin:test-admin-password \
    -H 'Origin: http://localhost:3100' \
    --data-urlencode "username=$u" --data-urlencode "name=$u" \
    --data-urlencode 'password=correct-horse' http://localhost:3100/admin/users
done
```

Abre `http://localhost:3100` con chrome-devtools en un contexto aislado por cuenta
(`isolatedContext`), con el viewport de un iPhone (390×844, `emulate` con touch y DPR 3), en
claro y en oscuro.

## Qué mirar

- Consola sin errores ni avisos nuevos (los de `expo-notifications` en web se van en S3).
- Recorrido mínimo: entrar, añadir a `bob` de amigo, crear un grupo, añadir un gasto con varios
  pagadores, ver saldos, liquidar, editar el perfil, cambiar idioma, descargar datos, salir.
- Nada cortado por el notch ni por la barra inferior (safe areas), textos legibles, botones de al
  menos 44 px, foco visible con teclado.
- Recarga en una ruta interna (p. ej. `/groups/1`): debe abrir esa pantalla, no un 404.
- Tras salir, la cookie `split_lite_session` desaparece y `/api/trpc/user.me`
  responde 401.
- Web Push (desde S3): en la cuenta, el interruptor de Notificaciones suscribe el navegador
  (concede el permiso con `Browser.grantPermissions`). FCM responde 410 a las suscripciones de
  Chrome headless, así que para probar `sw.js` entrega el push con CDP
  (`ServiceWorker.deliverPushMessage` con `{"title","body","url"}`) y mira
  `registration.getNotifications()`. Con el user agent de un iPhone (sin modo standalone) el
  interruptor no aparece y se explica cómo añadir la app a la pantalla de inicio.
- Al acabar, para lo que arrancaste (servidor, `http.server`) y borra
  `$TMPDIR/split-lite-check.db*`.
