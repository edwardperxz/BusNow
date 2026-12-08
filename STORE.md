# Publicación de BusNow en Google Play y App Store

Estado a diciembre de 2026. Las casillas son tareas que solo puede hacer la persona dueña (o que
requieren sus cuentas y decisiones).

## Requisitos técnicos de las tiendas

| Requisito | Fuente | En el repo |
|---|---|---|
| Play: apps nuevas y actualizaciones deben apuntar a API 36 desde el 31-08-2026 | [Android Developers](https://developer.android.com/google/play/requirements/target-sdk) | `targetSdkVersion` 36 |
| App Store: compilar con Xcode 26 o superior y SDK de iOS 26 desde el 28-04-2026 | [Apple, Upcoming Requirements](https://developer.apple.com/news/upcoming-requirements/) | Lo cumple la imagen de EAS para SDK 57 |
| Expo SDK 57: compile/target 36, Android 7+, iOS 16.4+, Xcode 26.4+, Node 22.13+ | [Expo SDK 57](https://docs.expo.dev/versions/v57.0.0/) | `app.json`, CI con Node 22 |

Revisa estas páginas antes de cada envío: las fechas cambian cada año.

## Bloqueos que hay que resolver antes de enviar

- [ ] **Aviso previo de ubicación en segundo plano (código, `src/`).** Hoy el panel del conductor pide
  el permiso del sistema sin mostrar antes un aviso propio. Play lo exige antes del diálogo
  ([política](https://support.google.com/googleplay/android-developer/answer/9799150)). Texto propuesto:
  - es: "BusNow recopila datos de ubicación para compartir la posición del bus con los pasajeros,
    incluso cuando la app está cerrada o no se está usando. Solo ocurre mientras tu servicio está
    activo."
  - en: "BusNow collects location data to share the bus position with passengers even when the app is
    closed or not in use. This only happens while your service is active."
  - Botones: "Aceptar" / "Ahora no".
- [ ] **Revisar la política de privacidad** (`public/privacy.html` y el texto en
  `src/features/settings/content/legal.ts`): validar el contenido (proveedores, plazos) y que
  coincida con las declaraciones de abajo.
- [ ] **Supabase.** Aplicar `supabase/migrations/20261208000000_row_level_security.sql`. El borrado
  de cuenta (Perfil > Eliminar mi cuenta) limpia Firebase; los registros de búsqueda quedan ligados
  solo al identificador del dispositivo y los incidentes pueden conservar el del conductor. Definir
  quién atiende esas solicitudes de borrado y en qué plazo.
- [ ] **Desplegar el backend** (incluida la función `deleteMyAccount`) y las reglas de Firestore antes
  de enviar a revisión.
- [ ] **Runtime de Cloud Functions.** `functions/package.json` pide Node 20, ya retirado o en
  retirada en Google Cloud. Pasar a Node 22 antes de desplegar.
- [ ] **App Check.** La app nativa no tiene proveedor de App Check (solo web con reCAPTCHA). No
  actives `ENFORCE_APP_CHECK=true` en Functions hasta añadirlo, o las apps móviles fallarán.

## Cuentas y credenciales

- [ ] Cuenta de Google Play Console (pago único). Si es **personal** y se creó después del
  13-11-2023, hace falta una prueba cerrada con 12 testers durante 14 días seguidos antes de
  producción ([ayuda](https://support.google.com/googleplay/android-developer/answer/14151465)).
- [ ] Apple Developer Program (cuota anual) y la app creada en App Store Connect (`com.busnow.app`).
- [ ] Acceso al proyecto EAS (`owner` en `app.json`) y secreto `EXPO_TOKEN` en GitHub Actions.
- [ ] Firma: dejar que EAS gestione el keystore y los certificados (`eas credentials`). Guardar copia.
- [ ] Envío: cargar en EAS la clave de cuenta de servicio de Google Play y la API Key de App Store
  Connect. La primera subida del AAB a Play suele hacerse a mano.
- [ ] Clave de **Maps SDK for Android**, restringida a `com.busnow.app` con la SHA-1 de EAS **y** la de
  firma de Play.
- [ ] Nominatim y OSRM públicos tienen políticas de uso que limitan el tráfico de producción.
  Decidir proveedor antes del lanzamiento.

## Variables de entorno de EAS

Cargarlas en los entornos `preview` y `production` (web de Expo > Environment variables, o
`eas env:create`). Los `EXPO_PUBLIC_*` van incrustados en la app: usar visibilidad `plaintext` o
`sensitive` (no `secret`) y nunca poner claves privadas.

| Variable | Necesidad |
|---|---|
| `EXPO_PUBLIC_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_STORAGE_BUCKET`, `_MESSAGING_SENDER_ID`, `_APP_ID` | Obligatorias |
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` (anon, nunca service_role) | Obligatorias |
| `GOOGLE_MAPS_ANDROID_API_KEY` (`sensitive`) | Obligatoria en Android |
| `EXPO_PUBLIC_GEOAPIFY_API_KEY` | Recomendada |
| `EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID` y las opcionales de `.env.example` (URLs, tiempos, tracking, ETA) | Opcionales |
| `EXPO_PUBLIC_DEMO_MODE`, `EXPO_PUBLIC_ENABLE_TEST_FEATURES`, `EXPO_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN` | **No** cargarlas en producción |

## URLs públicas

- [ ] Publicar `public/privacy.html` (política de privacidad) en una URL pública y ponerla en ambas
  fichas. `firebase.json` no configura hosting: hay que elegir dónde alojarla.
- [ ] Publicar `public/delete-account.html` y ponerla en Data safety como URL de borrado de cuenta
  ([requisito de Play](https://support.google.com/googleplay/android-developer/answer/13327111)).
- [ ] URL de soporte (obligatoria en App Store) y comprobar que `soporte@busnow.app` recibe correo.

## Google Play: declaraciones

### Ubicación en segundo plano (App content > Location permissions)

- [ ] Función declarada: "Seguimiento del bus en servicio (conductor)".
- [ ] Justificación propuesta: "Los conductores inician su servicio y la app envía la posición del bus
  para que los pasajeros vean dónde está y cuándo llega. El conductor conduce con la pantalla apagada
  o usando otras apps; sin acceso en segundo plano el bus desaparecería del mapa. Se detiene al
  finalizar el servicio. Los pasajeros nunca son rastreados en segundo plano."
- [ ] Video corto (30 s o menos) en Android: aviso propio, diálogo de permiso, inicio del servicio,
  notificación persistente con la app en segundo plano.

### Servicio en primer plano (App content > Foreground service permissions)

- [ ] Tipo `location`, caso "User-initiated location sharing", con video del conductor iniciándolo
  ([ayuda](https://support.google.com/googleplay/android-developer/answer/13392821)).

### Data safety (propuesta según el código; verificar)

- ¿Recopila datos? Sí. ¿Cifrados en tránsito? Sí (HTTPS). ¿Se puede pedir borrado? Sí (en la app y
  en la página web, una vez publicada).
- ¿Comparte datos? Propuesta: No, tratando a Firebase, Supabase, Google (Maps, Places, Routes) y los geocodificadores
  como proveedores de servicio y la posición del bus como compartida por acción del conductor.
  Revisar los términos de cada proveedor.

| Dato | Recopilado | Opcional | Finalidad |
|---|---|---|---|
| Ubicación precisa y aproximada | Sí (búsquedas, ETA, incidentes, servicio del conductor) | Sí para pasajeros | Funcionamiento, analítica |
| Nombre | Sí, al registrarse | Sí | Funcionamiento, gestión de cuenta |
| Correo | Sí, al registrarse | Sí | Gestión de cuenta |
| ID de usuario | Sí (UID de Firebase) | Sí | Funcionamiento, gestión de cuenta |
| Dispositivo u otros ID | Sí (identificador aleatorio de instalación) | No | Límite de uso de invitado, analítica |
| Historial de búsquedas en la app | Sí (`search_logs`, sin cuenta; con ID de instalación) | No | Funcionamiento, analítica |
| Interacciones en la app | Sí (`map_usages`) | No | Funcionamiento, analítica |
| Otro contenido del usuario | Sí (incidentes, soporte) | Sí | Funcionamiento |

No hay anuncios, SDK de analítica ni de fallos en el código actual.

### Otros formularios

- [ ] Anuncios: No. Clasificación de contenido (IARC). Público objetivo: 13+ (evitar incluir menores
  de 13). Apps de gobierno/finanzas/salud: No. Acceso a la app: dar las credenciales de revisión.

## App Store Connect

### App Privacy (coincide con `ios.privacyManifests` en `app.json`)

Sin seguimiento (no se usa ATT). Propuesta conservadora: todos **vinculados a la identidad** (los
registros de búsqueda y uso no llevan la cuenta, pero sí un identificador de instalación).

| Tipo | Finalidad |
|---|---|
| Name, Email Address, User ID | App Functionality |
| Precise Location, Search History, Product Interaction, Device ID | App Functionality, Analytics |
| Other User Content | App Functionality |

### Revisión

- [ ] Clasificación por edades con el cuestionario actual, categoría Navegación (secundaria: Viajes).
- [ ] Estado de "trader" DSA si se distribuye en la UE.
- [ ] Capturas de iPhone **e iPad** (`supportsTablet: true`). Probar en iPad o desactivarlo.
- [ ] Notas de revisión propuestas (en inglés):

  > BusNow shows public bus routes and live bus positions in David, Chiriqui, Panama. Passengers can
  > use it as guests. Background location is used only by bus drivers: sign in with the driver account
  > below, select the assigned route and start the service. The bus position is then shared with
  > passengers, also with the screen locked, until the driver ends the service. Account deletion:
  > Profile > Delete my account. Local notifications only (arrival alerts); no push.

## Cuentas de prueba para revisión

- [ ] Crear una cuenta de **conductor** con bus y ruta asignados y otra de **pasajero**, con contraseñas
  exclusivas. Ponerlas solo en las consolas, nunca en el repo. No dar cuenta de administrador.
- [ ] Como los revisores no están en Panamá, comprobar que el flujo funciona desde otra ubicación y
  que hay datos visibles en el mapa. El borrado de cuenta de prueba la elimina: tener repuesto.

## Material gráfico

- [ ] Play: icono 512x512, gráfico de funciones 1024x500, mínimo 2 capturas de teléfono (mejor 4-6) y
  de tablet si se quiere destacar en tablets.
- [ ] App Store: capturas iPhone 6,9" y iPad 13". Confirmar tamaños en App Store Connect.
- Pantallas sugeridas: mapa con buses, búsqueda de destino, viaje con ETA, detalle de ruta, aviso de
  llegada, panel del conductor. Sin datos personales reales ni modo demo presentado como real.

## Antes de pulsar "publicar"

- [ ] Probar un build `preview` en un Android real (mapa, permisos, servicio con pantalla apagada,
  notificaciones, sonido de inicio) y uno de iOS en TestFlight.
- [ ] Revisar el correo de Apple tras la primera subida (avisos de privacy manifest o textos de permiso).
- [ ] `eas build --profile production` y después `eas submit --profile production` (Play: track
  interno en borrador).

## Textos de ficha

La descripción incluye el aviso de ubicación en segundo plano que pide Play.

### Español

- **Nombre** (máx. 30): `BusNow: buses en Chiriquí`
- **Subtítulo (App Store, máx. 30):** `Rutas y llegadas en David`
- **Descripción breve (Play, máx. 80):** `Rutas, paradas y llegada estimada de los buses en David, Chiriquí.`
- **Palabras clave (App Store, máx. 100):** `bus,transporte,rutas,paradas,David,Chiriquí,Panamá,horario,llegada,mapa`
- **Descripción:**

```
BusNow te ayuda a moverte en bus por David, Chiriquí.

• Mira las rutas y paradas en el mapa.
• Busca tu destino y descubre qué ruta tomar y dónde bajarte.
• Consulta la posición de los buses en servicio y el tiempo estimado de llegada.
• Recibe un aviso cuando tu bus esté cerca.
• Guarda tus rutas favoritas con una cuenta gratuita.
• Disponible en español e inglés, con modo oscuro.

Puedes probarla como invitado, con un número limitado de consultas.

Para conductores: con una cuenta autorizada, BusNow recopila datos de ubicación para compartir la posición del bus con los pasajeros, incluso cuando la app está cerrada o no se está usando, solo mientras el servicio está activo.

Las posiciones y tiempos son estimaciones y dependen de que haya buses reportando y de tu conexión.
```

### English

- **Name:** `BusNow: Chiriquí buses`
- **Subtitle:** `Routes and arrivals in David`
- **Short description:** `Routes, stops and estimated bus arrivals in David, Chiriquí, Panama.`
- **Keywords:** `bus,transit,routes,stops,David,Chiriqui,Panama,schedule,arrival,map`
- **Description:**

```
BusNow helps you get around David, Chiriquí by bus.

• See routes and stops on the map.
• Search your destination to find which route to take and where to get off.
• Check the position of buses in service and their estimated arrival time.
• Get an alert when your bus is close.
• Save your favorite routes with a free account.
• Available in Spanish and English, with dark mode.

You can try it as a guest, with a limited number of queries.

For drivers: with an authorized account, BusNow collects location data to share the bus position with passengers, even when the app is closed or not in use, only while the service is active.

Positions and times are estimates and depend on buses reporting and on your connection.
```
