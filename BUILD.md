# Guía de build - BusNow

Expo SDK 57 / React Native 0.86. Requiere Node 22.13 o superior y `eas-cli` con sesión iniciada.
La publicación en tiendas está en [`STORE.md`](./STORE.md).

## Antes del primer build

El archivo `.env` no se sube a EAS. Carga las variables en los entornos `preview` y `production`
(sección "Variables de entorno de EAS" de `STORE.md`). Un build Android `preview` o `production`
falla a propósito si falta `GOOGLE_MAPS_ANDROID_API_KEY`.

## Perfiles (`eas.json`)

| Perfil | Comando | Resultado |
|---|---|---|
| `development` | `npm run build:dev` | Cliente de desarrollo (distribución interna) |
| `preview` | `npm run build:preview` | APK release instalable para pruebas internas |
| `production` | `npm run build:android` / `npm run build:ios` | AAB / IPA para las tiendas |

El número de build (`versionCode` / `buildNumber`) lo gestiona EAS (`appVersionSource: remote`).
La versión visible (`expo.version` en `app.json`) se cambia a mano; `runtimeVersion` la sigue, así
que una actualización OTA solo llega a binarios de la misma versión. Al cambiar dependencias
nativas o permisos, sube la versión y genera un binario nuevo.

## CI

`.github/workflows/ci.yml` ejecuta `tsc`, `npm test` y build y tests de `functions/` con Node 22 en
cada PR y push a `main`. El build EAS de producción solo se lanza a mano
(Actions > CI > Run workflow > `eas_build`) y necesita el secreto `EXPO_TOKEN`.

## Problemas frecuentes

- Mapa Android en blanco o cierre al abrirlo: revisa la clave de Google Maps y que su restricción
  incluya la SHA-1 de la firma de Play (Play Console > Integridad de la app), no solo la de EAS.
- Caché de EAS: `eas build --platform android --profile preview --clear-cache`.
