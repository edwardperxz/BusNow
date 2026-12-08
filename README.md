# 🚌 BusNow

Rastreador de buses en tiempo real para el sistema de transporte de **David, Chiriquí, Panamá**. Permite a los pasajeros ver rutas, estimaciones de llegada (ETA) y consultar horarios de paradas.

## Arquitectura

- **Frontend**: React Native 0.86 + Expo SDK 57 (web, iOS, Android desde una base de código)
- **Backend híbrido**:
  - **Firebase** — Auth, Firestore, Cloud Functions (callables para ETA, rutas, geocoding)
  - **Supabase** — Dataset de transporte (rutas, paradas, terminales, segmentos de parada)
- **Mapas**: `react-native-maps` en nativo (Google Maps en Android, Apple Maps en iOS); OpenFreeMap + MapLibre GL en web
- **Routing**: OSRM + Nominatim (servicios OSM, sin API keys)
- **Navegación**: Custom (no React Navigation) — `CustomTabNavigator` + registro de pantallas en `appStructure.ts`
- **Estado**: React Query (server state) + Context (settings, auth, búsqueda).

## Estructura del proyecto

```
src/features/<domain>/   — Código por dominio (admin, auth, home, map, routes, settings)
src/components/          — UI compartida y navegación
src/context/             — AuthContext, SettingsContext
src/services/            — Firebase client, Supabase client, callable client
src/config/              — Runtime config, theme, i18n
functions/               — Cloud Functions (TypeScript)
scripts/                 — Scripts de administración (seed datos, crear admin, regenerar polylines)
```

## Roles

| Rol | Descripción |
|---|---|
| `guest` | Anónimo, auto-creado al iniciar la app |
| `passenger` | Usuario que consulta rutas y ETAs |
| `driver` | Conductor que reporta ubicación |
| `admin` | Gestión de rutas y administración |

## Build y publicación

Ver [`BUILD.md`](./BUILD.md) (builds y CI) y [`STORE.md`](./STORE.md) (Google Play y App Store).

## Para el equipo de desarrollo

Toda la documentación técnica y guía de trabajo está en **`CLAUDE.md`** en la raíz del repositorio. Es la fuente de verdad — confía en ese archivo y en el código fuente.

## Créditos

BusNow fue creado por **edwardcode**.
