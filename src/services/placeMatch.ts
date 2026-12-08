/**
 * Decide si los buscadores gratuitos acertaron. Ante un lugar poco conocido suelen devolver algo
 * que solo se le parece (el pueblo, una calle cercana) y, como "hay resultados", Google nunca entraba.
 */

interface Candidate {
  structured_formatting: { main_text: string; secondary_text: string };
}

const IGNORED = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'en', 'y']);

const words = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !IGNORED.has(word));

/**
 * Acierto: algún resultado contiene todas las palabras escritas (como comienzo de palabra) y al
 * menos una de ellas está en su nombre, no solo en la dirección.
 */
export function hasGoodMatch(query: string, results: Candidate[]): boolean {
  const wanted = words(query);
  if (wanted.length === 0) return results.length > 0;

  return results.some(({ structured_formatting: { main_text, secondary_text } }) => {
    const name = words(main_text);
    const all = [...name, ...words(secondary_text)];
    return (
      wanted.every((word) => all.some((candidate) => candidate.startsWith(word))) &&
      wanted.some((word) => name.some((candidate) => candidate.startsWith(word)))
    );
  });
}
