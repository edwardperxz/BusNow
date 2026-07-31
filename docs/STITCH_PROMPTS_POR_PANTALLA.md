# Stitch Prompts por Pantalla (BusNow)

Este archivo está preparado para copiar y pegar en Stitch AI.
Cada bloque está pensado para diseñar una sola pantalla.

## Guía rápida de uso

1. Copia un bloque completo.
2. Pégalo en Stitch.
3. Ajusta branding, tono o densidad visual si lo necesitas.
4. Repite por pantalla para construir todo el sistema.

---

## Tokens visuales globales (usar en todas las pantallas)

- Marca: BusNow
- Estilo: moderno, limpio, enfocado en movilidad urbana
- Paleta principal:
  - Primario: #003D2D
  - Secundario fuerte: #163C78
  - Acento: #E09F3E
  - Apoyo: #B76D68
  - Fondo claro: #F5F7FA
  - Blanco: #FFFFFF
- Bordes: redondeados, amigables
- Sombras: suaves, discretas
- Densidad: media, con buena respiración
- Accesibilidad: alto contraste en texto de acciones primarias

---

## Rol Invitado / Pasajero

### Prioridad de navegación (estilo Waze)

- Pantalla principal: Mapa en tiempo real.
- Pantallas secundarias: Rutas, Detalle de ruta, Favoritos, Perfil, Configuración.

### Prompt: Mapa en tiempo real

Diseña una pantalla móvil de “Mapa en tiempo real” para BusNow.
Objetivo: ser la pantalla principal de la app para usuarios pasajeros, permitiendo seguimiento en vivo y decisiones rápidas de movilidad.

Incluye estos bloques:
- Área principal de mapa full width.
- Panel flotante de controles con: ruta activa, cambiar ruta anterior/siguiente, centrar ubicación.
- Tarjeta flotante de ETA con tiempo y distancia.
- Buscador de lugares en la parte inferior con comportamiento tipo bottom sheet.

Estados a considerar:
- Cargando mapa/rutas (overlay de carga).
- ETA calculando.
- ETA con datos obsoletos.

Tono UX:
- Alta claridad espacial.
- Jerarquía visual centrada en mapa, luego ETA y controles.
- Debe sentirse como hub principal de la app (patrón Waze-like).

### Prompt: Rutas (Listado)

Diseña una pantalla móvil de “Rutas” para BusNow.
Objetivo: explorar rápidamente las rutas disponibles y abrir detalle.

Incluye estos bloques:
- Tarjeta resumen de rutas.
- Lista de tarjetas de ruta con nombre, código y datos clave.
- Botón destacado para abrir mock de detalle de ruta.

Estados a considerar:
- Cargando lista (skeleton de tarjetas).
- Lista vacía.
- Error de carga con botón “Reintentar”.

Tono UX:
- Lista clara, escaneable.
- Acciones principales visibles sin ruido.

### Prompt: Detalle de ruta

Diseña una pantalla móvil de “Detalle de ruta” para BusNow.
Objetivo: mostrar recorrido y paradas de una ruta específica.

Incluye estos bloques:
- Header con botón de regreso y nombre de ruta.
- Mapa de la ruta con origen y destino.
- Lista de paradas con orden y hora.
- Barra inferior con acción contextual.

Estados a considerar:
- Cargando detalle (skeleton).
- Error con botón “Reintentar”.

Tono UX:
- Informativo, ordenado, orientado a planificación del viaje.

### Prompt: Favoritos

Diseña una pantalla móvil de “Favoritos” para BusNow.
Objetivo: mostrar y administrar rutas guardadas por el usuario.

Incluye estos bloques:
- Header simple con regreso.
- Lista de favoritos con nombre de ruta y fecha de guardado.
- Acción para quitar favorito.

Estados a considerar:
- Vacío (sin favoritos).
- Login requerido (bloque de acceso).
- Error con botón “Reintentar”.

Tono UX:
- Personal, práctico, minimalista.

    ### Prompt: Perfil

    Diseña una pantalla móvil de “Perfil” para BusNow.
    Objetivo: mostrar datos de cuenta y editar nombre.

    Incluye estos bloques:
    - Header con regreso.
    - Bloque de avatar y etiqueta de rol.   
    - Tarjeta de datos: nombre editable, correo, rol.

    Estados a considerar:
    - Modo edición de nombre.
    - Guardado en progreso.
    - Login requerido.

    Tono UX:
    - Cercano y simple.
    - Énfasis en confianza y control del usuario.

### Prompt: Configuración

Diseña una pantalla móvil de “Configuración” para BusNow.
Objetivo: permitir ajustes de idioma, tema y notificaciones.

Incluye estos bloques:
- Header de ajustes.
- Sección Idioma con cambio rápido.
- Sección Tema con switch claro/oscuro.
- Sección Notificaciones con switch.
- Tarjeta de información de app (versión y copyright).

Estados a considerar:
- Notificaciones cargando permiso.
- Notificaciones no concedidas.

Tono UX:
- Ordenado por secciones.
- Interacciones claras y predecibles.

### Prompt: Iniciar sesión

Diseña una pantalla móvil de “Iniciar sesión” para BusNow.
Objetivo: acceso rápido y sin fricción.

Incluye estos bloques:
- Título de marca y subtítulo.
- Campo correo.
- Campo contraseña.
- Botón principal “Iniciar sesión”.
- Enlace a Registro.
- Enlace “Volver al mapa”.

Estados a considerar:
- Botón loading.
- Error de validación.

Tono UX:
- Directo y amable.
- Priorización de conversión.

### Prompt: Registro

Diseña una pantalla móvil de “Registro” para BusNow.
Objetivo: crear cuenta con elección de rol.

Incluye estos bloques:
- Selector de rol (pasajero, conductor).
- Campo nombre completo.
- Campo correo.
- Campo bus (solo si rol conductor).
- Campo contraseña.
- Campo confirmar contraseña.
- Botón principal “Crear cuenta”.
- Enlace a Iniciar sesión.
- Enlace “Volver al mapa”.

Estados a considerar:
- Validación de campos.
- Loading de creación.

Tono UX:
- Guiado paso a paso.
- Evitar saturación visual.

---

## Rol Conductor

### Prompt: Panel Conductor

Diseña una pantalla móvil de “Panel del Conductor” para BusNow.
Objetivo: operar servicio en ruta y compartir ubicación.

Incluye estos bloques:
- Header con saludo y badge de unidad.
- Tarjeta “Estado del servicio”: en servicio / fuera de servicio.
- Bloque de última ubicación y velocidad.
- Tarjeta “Ruta asignada” con chips seleccionables.
- Botón principal: iniciar o detener servicio.
- Texto de ayuda contextual según estado.
- Botón secundario de cerrar sesión.

Estados a considerar:
- Cargando rutas.
- Error de carga de rutas con reintento.
- Sin rutas disponibles.
- Servicio activo.
- Servicio detenido.

Tono UX:
- Operativo y robusto.
- Mensajes claros para uso en movimiento.

---

## Rol Administrador

### Prompt: Panel Admin (CMS completo)

Diseña una pantalla web/mobile-adaptable de “Panel Admin CMS” para BusNow.
Objetivo: gestionar entidades del sistema y hacer carga masiva.

Incluye estructura principal:
- Header con título, volver y botón actualizar.
- Navegación por secciones: Rutas, Paradas, Usuarios, Buses, Tickets, Ciudades.
- Módulo de importación masiva Excel (en secciones aplicables) con:
  - Descargar plantilla.
  - Seleccionar archivo.
  - Validar y cargar.
  - Descargar reporte.
- Modal o panel de selección de coordenadas en mapa.

Diseña subsecciones:
- Rutas:
  - Formulario crear/editar.
  - Selección de inicio, punto medio, destino en mapa.
  - Tabla de rutas con editar/eliminar.
- Paradas:
  - Selector de ruta.
  - Formulario editar parada.
  - Tabla de paradas por ruta.
- Usuarios:
  - Formulario crear/editar usuario.
  - Selector de rol y ciudad.
  - Tabla de usuarios.
- Buses:
  - Formulario crear/editar unidad.
  - Selector de ruta, ciudad, estado y coordenada.
  - Tabla de buses.
- Tickets:
  - Formulario de asignación y cambio de estado.
  - Tabla de tickets.
- Ciudades:
  - Formulario crear/editar ciudad.
  - Selección de centro en mapa.
  - Tabla de ciudades.

Estados a considerar:
- Carga inicial.
- Error global con reintento.
- Guardado en progreso.
- Importación con resumen de resultados.

Tono UX:
- Productividad alta.
- Densidad informativa controlada.
- Jerarquía clara entre formularios y tablas.

---

## Prompt maestro para generar flujo completo

Diseña un sistema UI/UX completo de BusNow con pantallas para tres perfiles: pasajero, conductor y administrador.
Usa estilo moderno, limpio y orientado a movilidad urbana.
Mantén consistencia entre componentes reutilizados (headers, cards, botones, tablas, estados).

Debes entregar:
- Mapa en tiempo real.
- Rutas y Detalle de ruta.
- Favoritos.
- Perfil.
- Configuración.
- Login y Registro.
- Panel Conductor.
- Panel Admin CMS con secciones (Rutas, Paradas, Usuarios, Buses, Tickets, Ciudades) e importación Excel.

Incluye para cada pantalla:
- Estado base.
- Estado de carga.
- Estado vacío o error.
- Acciones primarias y secundarias.
