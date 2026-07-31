# Mapa y Rutas desde Firestore

Este documento define la forma recomendada de guardar rutas para que el frontend pinte el mapa de manera correcta y consistente.

## Stack Open Source

- Mapa: OpenFreeMap + MapLibre
- Lugares: Nominatim (via Cloud Functions)
- Trazado de rutas: OSRM (via Cloud Functions)

## Modelo recomendado en Firestore

Coleccion: routes/{routeId}

Campos clave:

- name: string
- code: string
- origin: string
- midpoint: string
- destination: string
- isActive: boolean
- geometryPolyline: string
- anchorPoints: RouteAnchorPoint[]
- bounds: { north, south, east, west }

Subcoleccion:

- routes/{routeId}/stops/{stopId}

Campos de stop:

- name: string
- time: string
- coordinates: { latitude, longitude }
- order: number
- isActive: boolean

## Regla de trazado en frontend

La geometria que usa el mapa sigue este orden de prioridad:

1. geometryPolyline
2. anchorPoints ordenados por order
3. stops ordenados por order

Si geometryPolyline existe y es valida, siempre se usa primero.

## Regla de origen/destino en frontend

1. anchorPoints kind=start y kind=end
2. primer/ultima stop por order
3. primer/ultimo punto del path calculado

## Recomendacion operativa

- Mantener anchorPoints con order consecutivo
- Mantener stops con order consecutivo
- No escribir geometryPolyline desde el cliente
- Dejar que Functions regenere geometryPolyline y bounds con OSRM en create/update

Con esto, el trazado se mantiene estable en mapa principal y detalle de ruta.
