-- Políticas de acceso para la clave pública (anon) de BusNow.
--
-- La app no tiene sesión de Supabase (usa Firebase Auth), así que "anon" es cualquiera que tenga
-- la clave publicada dentro del binario. Solo debe poder leer el catálogo de transporte y aportar
-- datos sin identidad. El panel usa la clave de servicio, que no pasa por RLS.
--
-- Cómo aplicarlo: Supabase → SQL Editor → pegar y ejecutar. Es idempotente.

begin;

-- 1. Partir de cero: quitar las políticas existentes de las tablas de la aplicación.
do $$
declare
  p record;
begin
  for p in
    select policyname, tablename from pg_policies
    where schemaname = 'public'
      and tablename in (
        'routes', 'stops', 'terminals', 'route_stops', 'stop_segments', 'fares', 'schedules',
        'incidents', 'search_logs', 'map_usages', 'place_search_cache',
        'passengers', 'drivers', 'buses', 'active_trips'
      )
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- 2. RLS activo y sin privilegios por defecto para los roles públicos.
do $$
declare
  t text;
begin
  foreach t in array array[
    'routes', 'stops', 'terminals', 'route_stops', 'stop_segments', 'fares', 'schedules',
    'incidents', 'search_logs', 'map_usages', 'place_search_cache',
    'passengers', 'drivers', 'buses', 'active_trips'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- 3. Catálogo de transporte: solo lectura.
do $$
declare
  t text;
begin
  foreach t in array array[
    'routes', 'stops', 'terminals', 'route_stops', 'stop_segments', 'fares', 'schedules'
  ]
  loop
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('create policy "lectura publica" on public.%I for select using (true)', t);
  end loop;
end $$;

-- 4. Incidentes: se ven los vigentes. Se crean con valores acotados; nadie los edita ni borra.
grant select on public.incidents to anon, authenticated;
grant insert (driver_id, route_id, type, lat, lng, description) on public.incidents to anon, authenticated;

create policy "ver vigentes" on public.incidents
  for select using (status = 'active' and expires_at > now());

create policy "reportar" on public.incidents
  for insert with check (
    type in ('traffic', 'obstruction', 'accident')
    and char_length(coalesce(description, '')) <= 500
  );

-- 5. Analítica de búsquedas: solo inserción anónima. El historial del usuario vive en su teléfono.
grant insert on public.search_logs to anon, authenticated;

create policy "registro anonimo" on public.search_logs
  for insert with check (passenger_id is null);

-- 6. Caché de lugares: leer, añadir y refrescar la fecha de uso. No se pueden reescribir
--    coordenadas ni nombres ya guardados.
grant select, insert on public.place_search_cache to anon, authenticated;
grant update (last_used_at) on public.place_search_cache to anon, authenticated;

create policy "leer cache" on public.place_search_cache for select using (true);
create policy "agregar cache" on public.place_search_cache
  for insert with check (provider in ('geoapify', 'nominatim'));
create policy "marcar uso" on public.place_search_cache for update using (true) with check (true);

-- map_usages, passengers, drivers, buses y active_trips quedan sin acceso público.

commit;
