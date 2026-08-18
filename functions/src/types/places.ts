export interface PlacesAutocompleteRequest {
  query: string;
  countryCode?: string;
  location?: string;
  radius?: number;
  /** Token de sesión de Google Places para facturar autocompletado + detalle como una sola sesión. */
  sessionToken?: string;
}

export interface PlaceDetailsRequest {
  placeId: string;
  /** Mismo token usado en el autocompletado, para cerrar la sesión de facturación de Google. */
  sessionToken?: string;
}

export interface ReversePlaceLookupRequest {
  latitude: number;
  longitude: number;
}
