# Componentes actuales por rol y pantalla

Objetivo: darte una vista clara, no técnica, de qué piezas visuales existen en cada pantalla y para qué sirven en la experiencia.

## Navegación global

Estas piezas están presentes en casi toda la app y conectan las pantallas.

- CustomTabNavigator
  - Es el orquestador principal.
  - Decide qué pantalla mostrar según el rol y el estado de sesión.
  - Controla el acceso a Panel Conductor y Panel Admin.
- HamburgerButton
  - Botón flotante para abrir el menú lateral.
- HamburgerMenu
  - Menú lateral con accesos directos.
  - Cambia opciones según perfil: invitado, pasajero, conductor o admin.
- ScreenShell
  - Contenedor visual base para varias pantallas.
  - Aporta consistencia de fondo, márgenes y estructura visual.

---

## Rol Invitado o Pasajero

### Pantalla Inicio

Ruta: src/screens/HomeScreen.tsx

Componentes:

- HomeHero
  - Bloque principal de bienvenida y mensaje de estado del servicio.
- TransitStats
  - Tarjetas con resumen rápido (buses activos, rutas, tiempo promedio).
- QuickActions
  - Atajos para ir a Mapa, Rutas o flujo de conductor.
- TipsCard
  - Recomendación o consejo breve para mejorar uso de la app.
- HomeSkeleton
  - Vista temporal mientras carga información.

### Pantalla Mapa en tiempo real

Ruta: src/screens/MapScreen.shared.tsx

Componentes:

- OpenFreeMapView
  - Mapa principal donde se ven rutas y buses.
- MapLoadingState
  - Capa visual de carga mientras se preparan datos del mapa.
- MapControlsPanel
  - Controles de mapa: ruta activa, cambio de ruta, centrar ubicación.
- MapEtaCard
  - Tarjeta con tiempo estimado y distancia.
- OpenSourcePlacesSearch
  - Buscador de lugares para elegir destino.
- GooglePlacesSearchInteractive
  - Implementación actual del buscador (alias usado por OpenSourcePlacesSearch).

### Pantalla Rutas

Ruta: src/screens/RoutesScreen.tsx

Componentes:

- RoutesSummaryCard
  - Resumen general de la oferta de rutas.
- RouteCard
  - Tarjeta individual de cada ruta con su información clave.
- RoutesListState
  - Estado de lista: vacío o error con reintento.
- RoutesListSkeleton
  - Estado de carga con placeholders.
- RouteDetailScreen
  - Se abre desde aquí para ver una ruta en detalle.

### Pantalla Detalle de ruta

Ruta: src/screens/RouteDetailScreen.tsx

Componentes:

- RouteDetailHeader
  - Cabecera con título y regreso.
- RouteStopsMapView
  - Vista de mapa enfocada en la ruta seleccionada.
- RouteStopsList
  - Lista de paradas de esa ruta.
- RouteDetailBottomBar
  - Barra inferior de acciones/contexto.
- RouteDetailSkeleton
  - Carga visual mientras llega el detalle.

### Pantalla Favoritos

Ruta: src/screens/FavoritesScreen.tsx

Componentes:

- Header simple de favoritos
  - Título y vuelta atrás.
- Lista de favoritos
  - Muestra rutas guardadas por el usuario.
- Estado vacío
  - Mensaje cuando no hay favoritos.
- Estado login requerido
  - Llamado a iniciar sesión para poder guardar/ver favoritos.
- Estado error con reintento
  - Mensaje de fallo y botón para recargar.

### Pantalla Perfil

Ruta: src/screens/ProfileScreen.tsx

Componentes:

- Header de perfil
  - Título y regreso a ajustes.
- Bloque avatar y rol
  - Identidad visual del usuario y su rol.
- Bloque de datos personales
  - Nombre editable, email y rol.
- Estado login requerido
  - Mensaje y acción para iniciar sesión.

### Pantalla Configuración

Ruta: src/screens/SettingsScreen.tsx

Componentes:

- SettingsHeader
  - Cabecera de ajustes y botón de regreso.
- SettingsSectionCard
  - Tarjeta contenedora por categoría (idioma, tema, notificaciones).
- SettingsOptionRow
  - Fila de opción configurable.
- SettingsAppInfoCard
  - Información de versión y marca.

### Pantallas de acceso

#### Iniciar sesión

Ruta: src/screens/LoginScreen.tsx

Componentes:

- AuthScreenLayout
  - Estructura visual de pantalla de acceso.
- AuthTextInput
  - Campos de correo y contraseña.
- AuthPrimaryButton
  - Acción principal para entrar.
- Enlaces secundarios
  - Ir a registro o volver al mapa.

#### Registro

Ruta: src/screens/RegisterScreen.tsx

Componentes:

- AuthScreenLayout
  - Estructura visual de registro.
- RoleSelector
  - Selección de tipo de cuenta al crear usuario.
- AuthTextInput
  - Campos de datos de registro.
- AuthPrimaryButton
  - Acción principal para crear cuenta.
- Enlaces secundarios
  - Ir a login o volver al mapa.

---

## Rol Conductor

### Panel Conductor

Ruta: src/screens/DriverScreen.tsx

Componentes:

- Header del conductor
  - Identifica al conductor y su unidad.
- Tarjeta Estado del servicio
  - Indica si está en servicio o fuera de servicio.
  - Muestra última ubicación y velocidad cuando aplica.
- Tarjeta Ruta asignada
  - Permite elegir la ruta a operar.
  - Incluye estado de carga/error y reintento.
- Botón principal de operación
  - Iniciar servicio o detener servicio.
- Mensaje de ayuda contextual
  - Explica qué ocurre para pasajeros según estado actual.
- Botón cerrar sesión
  - Cierra sesión del conductor.

### Pantalla DriverLogin (existente, no integrada al flujo principal actual)

Ruta: src/screens/DriverLoginScreen.tsx

Componentes:

- Formulario visual de login de conductor
  - Correo y contraseña.
- Acción iniciar como conductor
  - Botón destacado.
- Enlace volver al mapa
  - Retorno rápido a experiencia general.

Nota: esta pantalla existe en el código, pero el flujo principal actual de autenticación usa LoginScreen y RegisterScreen.

---

## Rol Administrador

### Panel Admin (CMS)

Ruta: src/screens/AdminScreen.tsx

Estructura principal:

- Cabecera de panel
  - Título del panel, regreso y acción de actualizar datos.
- Selector de secciones
  - Cambia entre entidades: rutas, paradas, usuarios, buses, tickets y ciudades.
- AdminExcelImportPanel
  - Carga masiva por Excel para entidades administrativas.
  - Incluye descarga de plantilla, validación y reporte de resultados.
- CoordinatePickerMap
  - Selección de coordenadas en mapa para campos de ubicación.

Subsecciones del CMS:

- Sección Rutas
  - Formulario crear/editar ruta.
  - Botones para elegir inicio, punto medio y destino en mapa.
  - Tabla de rutas con acciones editar/eliminar.
- Sección Paradas
  - Selector de ruta activa.
  - Formulario de edición de parada.
  - Tabla de paradas por ruta con acciones editar/eliminar.
- Sección Usuarios
  - Formulario crear/editar usuario.
  - Selector de rol y ciudad.
  - Tabla de usuarios con acciones editar/eliminar.
- Sección Buses
  - Formulario crear/editar unidad.
  - Selector de ruta, ciudad, estado y coordenada.
  - Tabla de buses con acciones editar/eliminar.
- Sección Tickets
  - Formulario editar ticket (asignación y estado).
  - Tabla de tickets con acciones editar/eliminar.
- Sección Ciudades
  - Formulario crear/editar ciudad.
  - Selección de centro geográfico en mapa.
  - Tabla de ciudades con acciones editar/eliminar.

---

## Mapa de acceso por rol

- Invitado
  - Mapa, Rutas, Inicio.
  - Puede ver Login/Registro.
- Pasajero autenticado
  - Mapa, Rutas, Inicio, Favoritos, Perfil, Configuración.
- Conductor autenticado
  - Todo lo base de usuario más Panel Conductor.
- Admin autenticado
  - Todo lo base de usuario más Panel Admin (CMS).

---

## Sugerencia para usar este documento en Stitch AI

Para diseñar cada pantalla con mayor fidelidad, puedes usar esta estructura:

1. Pantalla y rol objetivo.
2. Objetivo principal de la pantalla en una frase.
3. Componentes listados en este documento.
4. Prioridad visual de cada bloque (alto, medio, bajo).
5. Estados clave a diseñar: carga, vacío, error, éxito.
6. Acciones primarias y secundarias.

Con esto, Stitch puede generar propuestas más cercanas al comportamiento real de BusNow.
