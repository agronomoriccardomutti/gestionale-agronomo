-- Calendario Apple (abbonamento webcal): da eseguire UNA SOLA VOLTA in Supabase -> SQL Editor.
-- Crea il bucket pubblico "calendario" e permette a ogni utente collegato di scrivere
-- SOLO il proprio file <id-utente>.ics. Chi non ha il link non può indovinarlo (l'id è casuale).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('calendario', 'calendario', true, 2097152, array['text/calendar'])
on conflict (id) do update
  set public = true, file_size_limit = 2097152, allowed_mime_types = array['text/calendar'];

drop policy if exists "calendario_select_own" on storage.objects;
drop policy if exists "calendario_insert_own" on storage.objects;
drop policy if exists "calendario_update_own" on storage.objects;

create policy "calendario_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'calendario' and name = auth.uid()::text || '.ics');

create policy "calendario_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'calendario' and name = auth.uid()::text || '.ics');

create policy "calendario_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'calendario' and name = auth.uid()::text || '.ics')
  with check (bucket_id = 'calendario' and name = auth.uid()::text || '.ics');
