import AsyncStorage from '@react-native-async-storage/async-storage';

// Identificador de dispositivo estable y persistente. Se usa para el límite de uso gratuito y el
// logging de búsquedas, de modo que dos invitados en dispositivos distintos NO compartan contador.
const DEVICE_ID_KEY = '@busnow:device_id';

let cachedDeviceId: string | null = null;

// UUID v4 aproximado basado en Math.random. Suficiente para identificar el dispositivo: se genera
// una sola vez y se persiste; la probabilidad de colisión entre dispositivos es despreciable.
function generateDeviceId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = (Math.random() * 16) | 0;
    const value = character === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

/**
 * Devuelve el id del dispositivo, creándolo y persistiéndolo la primera vez. Nunca lanza:
 * ante un fallo de almacenamiento devuelve el id en memoria de esta sesión.
 */
export async function getDeviceId(): Promise<string> {
  if (cachedDeviceId) {
    return cachedDeviceId;
  }

  try {
    const stored = await AsyncStorage.getItem(DEVICE_ID_KEY);
    if (stored) {
      cachedDeviceId = stored;
      return stored;
    }
  } catch {
    // Se genera uno nuevo abajo.
  }

  const id = generateDeviceId();
  cachedDeviceId = id;
  try {
    await AsyncStorage.setItem(DEVICE_ID_KEY, id);
  } catch {
    // El id en memoria sirve para esta sesión aunque no se pueda persistir.
  }
  return id;
}
