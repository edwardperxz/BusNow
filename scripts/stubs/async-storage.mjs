// Sustituto de `@react-native-async-storage/async-storage` para poder ejecutar el código de la app
// en Node (sondas y pruebas). Solo se usa como almacén de sesión de Supabase, que en Node no hace
// falta persistir.
const memory = new Map();

export default {
  getItem: async (key) => (memory.has(key) ? memory.get(key) : null),
  setItem: async (key, value) => {
    memory.set(key, value);
  },
  removeItem: async (key) => {
    memory.delete(key);
  },
};
