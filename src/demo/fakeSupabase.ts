// Lo justo del cliente de Supabase para que la app lea la copia local. Las escrituras se descartan.
import { DEMO_TABLES } from './data';

type Row = Record<string, any>;

class Query implements PromiseLike<{ data: any; error: null }> {
  private rows: Row[];
  private one = false;
  private sortKeys: Array<{ column: string; sign: number }> = [];

  constructor(table: string) {
    this.rows = [...(DEMO_TABLES[table] ?? [])];
  }

  select() { return this; }
  eq(column: string, value: unknown) { this.rows = this.rows.filter((row) => row[column] === value); return this; }
  in(column: string, values: unknown[]) { this.rows = this.rows.filter((row) => values.includes(row[column])); return this; }
  order(column: string, options?: { ascending?: boolean }) {
    // Como en Postgres, el primer `order` es el criterio principal y los siguientes desempatan.
    this.sortKeys.push({ column, sign: options?.ascending === false ? -1 : 1 });
    this.rows.sort((a, b) => {
      const key = this.sortKeys.find(({ column: c }) => a[c] !== b[c]);
      return key ? (a[key.column] > b[key.column] ? key.sign : -key.sign) : 0;
    });
    return this;
  }
  range(from: number, to: number) { this.rows = this.rows.slice(from, to + 1); return this; }
  limit(count: number) { this.rows = this.rows.slice(0, count); return this; }
  single() { this.one = true; return this; }
  maybeSingle() { return this.single(); }

  // Filtros y escrituras que solo usan tablas vacías en la demo (incidentes, caché, registros).
  neq() { return this; }
  gt() { return this; }
  gte() { return this; }
  lt() { return this; }
  lte() { return this; }
  is() { return this; }
  or() { return this; }
  not() { return this; }
  ilike() { return this; }
  abortSignal() { return this; }
  insert() { this.rows = []; return this; }
  upsert() { this.rows = []; return this; }
  update() { this.rows = []; return this; }
  delete() { this.rows = []; return this; }

  then<A = { data: any; error: null }, B = never>(
    resolve?: ((value: { data: any; error: null }) => A | PromiseLike<A>) | null,
    reject?: ((reason: unknown) => B | PromiseLike<B>) | null
  ): PromiseLike<A | B> {
    const data = this.one ? this.rows[0] ?? null : this.rows;
    return Promise.resolve({ data, error: null }).then(resolve, reject);
  }
}

export const fakeSupabase = { from: (table: string) => new Query(table) };
