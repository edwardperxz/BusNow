# BusNow — demo web

Rama para enseñar BusNow (portfolio, presentaciones). Al abrirla: elección de idioma (español o
inglés), recorrido guiado, formulario de opinión y, si se quiere, la app para explorarla
(`?app` en la dirección entra directo a la app).

En la app de la demo cambian las fuentes de datos:

- Rutas, paradas, horarios y tarifas: copia local en `src/demo/snapshot.json`.
- Buses: simulados (`src/demo/simulation.ts`). El tiempo de llegada se calcula en el navegador.
- Ubicación del pasajero: fija en David.
- Búsqueda de destinos: solo paradas (por ejemplo "Boquete" o "San Carlitos").
- Sin cuentas ni credenciales: no lee ni escribe en producción y no necesita `.env`.

El mapa usa OpenFreeMap y las caminatas usan routing.openstreetmap.de (servicios públicos).

```bash
npm install
npm run web          # desarrollo
npm run demo:build   # genera dist-demo/ para publicar
```

## Publicar y leer las opiniones

```bash
bash scripts/publish-demo.sh    # crea la base D1 la primera vez y despliega
bash scripts/demo-feedback.sh   # resumen y comentarios recibidos
```

Las opiniones son anónimas (respuesta, cómo se mueve, comentario, idioma y fecha). En desarrollo
con `npm run web` no hay servidor de opiniones: el envío muestra un error.

Para incrustarla en el portfolio:

```html
<iframe src="https://busnow-demo.pages.dev" width="390" height="844" title="BusNow demo"></iframe>
```

Las capturas del recorrido están en `src/demo/tour/screens/`: hay que rehacerlas si cambia la
interfaz.

No fusionar esta rama en `main`.
