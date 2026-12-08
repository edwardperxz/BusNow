// Hook de resolución para correr las pruebas del frontend (`node:test` + `--experimental-strip-types`).
// Además de cargar JSON (ver abajo), hace dos cosas:
//   1. Los imports del código fuente son estilo TypeScript ("../supabaseTransport", sin extensión) y
//      el resolutor ESM de Node exige extensión explícita: aquí se reintenta añadiendo `.ts`/`.tsx`.
//   2. Sustituye por stubs los módulos NATIVOS de React Native que Node no puede cargar, para poder
//      probar en Node servicios que arrastran esas dependencias (p. ej. `supabaseTransport`, que
//      llega hasta AsyncStorage a través del cliente de Supabase).
const STUBS = {
  'react-native': new URL('./stubs/react-native.mjs', import.meta.url).href,
  '@react-native-async-storage/async-storage': new URL('./stubs/async-storage.mjs', import.meta.url).href,
};

export async function resolve(specifier, context, nextResolve) {
  const stub = STUBS[specifier];
  if (stub) {
    return { url: stub, shortCircuit: true };
  }
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (!specifier.startsWith('.') && !specifier.startsWith('/')) {
      throw error;
    }
    for (const suffix of ['.ts', '.tsx', '/index.ts', '/index.tsx']) {
      try {
        return await nextResolve(specifier + suffix, context);
      } catch {
        // sigue probando
      }
    }
    throw error;
  }
}

// Metro importa JSON sin `with { type: 'json' }` (las traducciones); Node lo exige.
export async function load(url, context, nextLoad) {
  if (url.endsWith('.json')) {
    const loaded = await nextLoad(url, { ...context, importAttributes: { type: 'json' } });
    return { format: 'module', source: `export default ${loaded.source}`, shortCircuit: true };
  }
  return nextLoad(url, context);
}
