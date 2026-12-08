// Stub mínimo de React Native para `node:test`: el paquete real usa sintaxis Flow que Node no
// entiende. Solo expone lo que tocan los servicios que se prueban en Node.
export const Platform = {
  OS: 'web',
  select: (options) => options.web ?? options.default,
};
