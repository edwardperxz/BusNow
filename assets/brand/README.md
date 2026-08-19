# Marca BusNow

## Archivos

```
source/lockup-light-source.png   maestro, logo blanco   (no editar)
source/lockup-dark-source.png    maestro, logo verde    (no editar)
lockup-light.png                 generado — logo blanco, recortado al contenido
lockup-dark.png                  generado — logo verde,  recortado al contenido
```

Todo lo que hay fuera de `source/` está **generado**. Para regenerarlo:

```bash
node scripts/generate-brand-assets.js
```

Ese script produce también los iconos de aplicación (`assets/icon.png`,
`adaptive-icon.png`, `adaptive-icon-monochrome.png`, `splash-icon.png`,
`favicon.png`). Nunca edites esos archivos a mano: se sobrescriben.

## Qué versión usar

| Fondo | Versión | Archivo |
|---|---|---|
| Verde de marca, negro, cualquier fondo oscuro | Blanca | `lockup-light.png` |
| Blanco o gris muy claro | Verde | `lockup-dark.png` |

En la app **no elijas el archivo a mano**: usa el componente, que resuelve la
variante y garantiza el aire y el tamaño mínimo.

```tsx
import BrandLogo from '../components/brand/BrandLogo';

<BrandLogo width={156} />                    // resuelve según el tema activo
<BrandLogo surface="dark"  width={120} />    // sobre verde/oscuro
<BrandLogo surface="light" width={120} />    // sobre blanco/claro
```

## Reglas de uso

- **Zona de protección**: aire libre alrededor del logo de al menos el 12% de su
  ancho. `BrandLogo` ya lo reserva (`withClearSpace`, activo por defecto).
- **Tamaño mínimo**: 64 px de ancho. Por debajo el wordmark deja de leerse; usa el
  verde de marca y la tipografía en lugar del logo.
- **El logo es indivisible.** Las letras de BUS y NOW forman la carrocería del
  vehículo: no existe un isotipo. El frente del bus por separado pierde el
  parabrisas —que es un hueco— y deja de leerse como un bus.
- **No recolorear, no rotar, no deformar, no añadir sombras ni contornos.**
- **No usar la versión con fondo** (`BusNow.jpg` / `BusNow Negativo.jpg` del kit de
  marca): en la app el logo siempre va sobre transparencia.
- **No colocarlo sobre fotos ni sobre el mapa**: solo sobre color plano.

## Dónde aparece, y dónde no

Aparece en las superficies con intención de identidad: splash, login y registro,
"Acerca de" en Ajustes, y el pie del menú lateral.

No aparece en el mapa, las cabeceras de navegación, las listas, las tarjetas de
ruta ni la pantalla del conductor. Ahí la marca es el verde `#003D2D` y la
tipografía; repetir el logo lo convertiría en ruido.

## Color

El verde de los maestros es `#003F2A`. El token `primary` del tema claro es
`#003D2D` (`src/styles/colors.ts`) y es el que se usa en fondos e iconos: la
diferencia entre ambos es imperceptible y no justifica tocar el tema.
