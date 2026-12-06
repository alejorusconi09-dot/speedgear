-- SpeedGear · esquema de base de datos para Supabase
-- Pegalo en Supabase > SQL Editor > New query y tocá "Run". Se puede correr más de una vez.

create table if not exists public.records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  collection text        not null check (collection in ('params', 'products', 'expenses', 'sales', 'imports')),
  id         text        not null,
  data       jsonb       not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, collection, id)
);

create index if not exists records_collection_idx on public.records (user_id, collection);

alter table public.records enable row level security;

-- Permisos para los usuarios con login (Supabase ya no los da solo en proyectos nuevos).
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.records to authenticated;

drop policy if exists "cada usuario ve sus datos" on public.records;
create policy "cada usuario ve sus datos" on public.records
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists records_touch on public.records;
create trigger records_touch before update on public.records
  for each row execute function public.touch_updated_at();

-- Actualización en tiempo real del panel
do $$ begin
  alter publication supabase_realtime add table public.records;
exception when duplicate_object then null; end $$;

-- Tokens de MercadoLibre: solo los usa el servidor (service role), nunca el navegador.
create table if not exists public.ml_tokens (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  ml_user_id    bigint unique,
  nickname      text,
  access_token  text not null,
  refresh_token text not null,
  expires_at    timestamptz not null,
  updated_at    timestamptz not null default now()
);
alter table public.ml_tokens enable row level security;
-- Sin políticas: el navegador no puede leer ni escribir esta tabla.

-- El servidor de la app (conexión con MercadoLibre) usa la service role para guardar tokens y ventas.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.records, public.ml_tokens to service_role;
