export type AdminImportSection = 'routes' | 'stops' | 'users' | 'buses' | 'cities';

export interface ImportColumnDefinition {
  key: string;
  label: string;
  required: boolean;
  example: string;
  description: string;
}

export const ADMIN_IMPORT_SECTION_LABELS: Record<AdminImportSection, string> = {
  routes: 'Rutas',
  stops: 'Paradas',
  users: 'Usuarios',
  buses: 'Buses',
  cities: 'Ciudades',
};

export const ADMIN_IMPORT_SCHEMAS: Record<AdminImportSection, ImportColumnDefinition[]> = {
  routes: [
    { key: 'name', label: 'Nombre completo', required: true, example: 'Ruta Corredor Norte', description: 'Nombre comercial de la ruta' },
    { key: 'code', label: 'Codigo', required: true, example: 'RN01', description: 'Codigo unico interno de la ruta' },
    { key: 'origin', label: 'Origen', required: true, example: 'Albrook', description: 'Punto inicial visible para pasajeros' },
    { key: 'midpoint', label: 'Punto medio', required: true, example: 'El Dorado', description: 'Punto de referencia intermedio' },
    { key: 'destination', label: 'Destino', required: true, example: 'San Miguelito', description: 'Punto final visible para pasajeros' },
    { key: 'frequency', label: 'Frecuencia', required: true, example: 'Cada 15 min', description: 'Frecuencia operacional de salida' },
    { key: 'fare', label: 'Tarifa', required: true, example: '0.35', description: 'Tarifa de la ruta' },
    { key: 'status', label: 'Estado', required: true, example: 'active', description: 'active | limited | maintenance' },
    { key: 'color', label: 'Color', required: false, example: '#1976D2', description: 'Color hexadecimal para UI' },
    { key: 'startLat', label: 'Latitud inicio', required: true, example: '8.9732', description: 'Rango permitido -90 a 90' },
    { key: 'startLng', label: 'Longitud inicio', required: true, example: '-79.5349', description: 'Rango permitido -180 a 180' },
    { key: 'midLat', label: 'Latitud punto medio', required: true, example: '9.0112', description: 'Rango permitido -90 a 90' },
    { key: 'midLng', label: 'Longitud punto medio', required: true, example: '-79.5321', description: 'Rango permitido -180 a 180' },
    { key: 'endLat', label: 'Latitud destino', required: true, example: '9.0351', description: 'Rango permitido -90 a 90' },
    { key: 'endLng', label: 'Longitud destino', required: true, example: '-79.5044', description: 'Rango permitido -180 a 180' },
  ],
  stops: [
    { key: 'routeCode', label: 'Codigo de ruta', required: true, example: 'RN01', description: 'Debe existir previamente en rutas' },
    { key: 'name', label: 'Nombre de parada', required: true, example: 'Parada El Dorado', description: 'Nombre visible en la app' },
    { key: 'time', label: 'Hora', required: true, example: '06:45', description: 'Formato HH:MM (24 horas)' },
    { key: 'latitude', label: 'Latitud', required: true, example: '9.0111', description: 'Rango permitido -90 a 90' },
    { key: 'longitude', label: 'Longitud', required: true, example: '-79.5320', description: 'Rango permitido -180 a 180' },
    { key: 'order', label: 'Orden', required: true, example: '1', description: 'Posicion de la parada en la ruta' },
    { key: 'isActive', label: 'Activa', required: false, example: 'true', description: 'true | false' },
  ],
  users: [
    { key: 'name', label: 'Nombre completo', required: true, example: 'Luis Herrera', description: 'Nombre del usuario' },
    { key: 'email', label: 'Correo electronico', required: true, example: 'luis.herrera@empresa.com', description: 'Correo unico por usuario' },
    { key: 'role', label: 'Rol', required: true, example: 'driver', description: 'passenger | driver | admin' },
    { key: 'cityId', label: 'Ciudad', required: true, example: 'panama-city', description: 'Debe existir en coleccion cities' },
    { key: 'isActive', label: 'Activo', required: false, example: 'true', description: 'true | false' },
    { key: 'password', label: 'Contrasena temporal', required: false, example: '<contraseña-temporal>', description: 'Minimo 8 caracteres para nuevos usuarios' },
  ],
  buses: [
    { key: 'busId', label: 'ID de bus', required: true, example: 'bus-rn01-01', description: 'Identificador unico de la unidad' },
    { key: 'busLabel', label: 'Etiqueta', required: true, example: 'Unidad 01', description: 'Nombre operativo visible en panel' },
    { key: 'routeCode', label: 'Codigo de ruta', required: true, example: 'RN01', description: 'Debe existir en rutas' },
    { key: 'cityId', label: 'Ciudad', required: true, example: 'panama-city', description: 'Debe existir en cities' },
    { key: 'status', label: 'Estado', required: true, example: 'active', description: 'active | inactive | paused' },
    { key: 'isActive', label: 'Activo', required: false, example: 'true', description: 'true | false' },
    { key: 'latitude', label: 'Latitud', required: true, example: '8.9933', description: 'Rango permitido -90 a 90' },
    { key: 'longitude', label: 'Longitud', required: true, example: '-79.5197', description: 'Rango permitido -180 a 180' },
  ],
  cities: [
    { key: 'cityId', label: 'ID de ciudad', required: false, example: 'panama-city', description: 'Si viene vacio, se genera desde el nombre' },
    { key: 'name', label: 'Nombre de ciudad', required: true, example: 'Ciudad de Panama', description: 'Nombre visible en panel y app' },
    { key: 'state', label: 'Provincia / Estado', required: false, example: 'Panama', description: 'Subdivision administrativa' },
    { key: 'country', label: 'Pais', required: false, example: 'Panama', description: 'Pais asociado a la ciudad' },
    { key: 'isActive', label: 'Activa', required: false, example: 'true', description: 'true | false' },
    { key: 'centerLat', label: 'Latitud centro', required: true, example: '8.9824', description: 'Rango permitido -90 a 90' },
    { key: 'centerLng', label: 'Longitud centro', required: true, example: '-79.5199', description: 'Rango permitido -180 a 180' },
  ],
};

export type ParsedExcelRow = Record<string, string | number | boolean | null>;

export interface ParsedExcelPayload {
  fileName: string;
  rows: ParsedExcelRow[];
  errors: Array<{ rowNumber: number; message: string }>;
  missingColumns: string[];
}
