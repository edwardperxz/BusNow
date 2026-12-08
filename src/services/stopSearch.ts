/**
 * Búsqueda de destinos entre las paradas propias. Los geocodificadores devuelven el centro del
 * distrito para "Boquete" (a kilómetros de la carretera) y el viaje salía "sin ruta de bus"; la
 * parada con ese nombre es el destino que el pasajero quiere decir.
 */

export interface SearchableStop {
  name: string;
  lat: number | null;
  lng: number | null;
}

export interface StopPrediction {
  place_id: string;
  description: string;
  structured_formatting: { main_text: string; secondary_text: string };
}

const MIN_QUERY_LENGTH = 3;

const normalize = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function matchStops(
  query: string,
  stops: SearchableStop[],
  secondaryText: string,
  limit = 3
): StopPrediction[] {
  const needle = normalize(query);
  if (needle.length < MIN_QUERY_LENGTH) {
    return [];
  }

  const seen = new Set<string>();
  return stops
    .map((stop) => ({ stop, name: normalize(stop.name) }))
    .filter(({ stop, name }) => {
      if (!Number.isFinite(stop.lat) || !Number.isFinite(stop.lng) || !name.includes(needle) || seen.has(name)) {
        return false;
      }
      seen.add(name);
      return true;
    })
    // Las terminales primero: son el destino más probable al escribir el nombre de un pueblo.
    .sort((a, b) => Number(b.name.startsWith('terminal')) - Number(a.name.startsWith('terminal')))
    .slice(0, limit)
    .map(({ stop }) => ({
      place_id: `coord:${stop.lat},${stop.lng}`,
      description: `${stop.name}, ${secondaryText}`,
      structured_formatting: { main_text: stop.name, secondary_text: secondaryText },
    }));
}
