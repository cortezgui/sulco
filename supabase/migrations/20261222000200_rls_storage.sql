-- Sulco — Row Level Security (RLS), privilégios e Storage
--
-- Regra geral:
--   * catálogo: leitura pública (anon + authenticated), escrita apenas admin;
--   * perfis: leitura pública, alteração apenas do próprio dono;
--   * diário, favoritos, curtidas e seguidores: leitura pública, escrita do dono;
--   * listas e itens: privados só para o dono (regra repetida aqui, no banco);
--   * atividades: atividades de lista privada invisíveis para terceiros;
--   * rate limiting: apenas backend (schema private).
--
-- Idempotente: pode ser aplicado mais de uma vez com segurança.

-- ─────────────────────────────────────────────────────────────
-- PRIVILÉGIOS DE TABELA (mínimo necessário)
-- ─────────────────────────────────────────────────────────────
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on public.albums, public.artists, public.album_artists, public.genres, public.album_genres, public.tracks
  to anon, authenticated;

grant select on public.users, public.diary_entries, public.favorites, public.want_to_listen,
  public.lists, public.list_items, public.list_likes, public.follows, public.entry_likes, public.activities
  to anon, authenticated;

-- Perfil: só colunas públicas podem ser lidas (não existe e-mail/senha na tabela).
grant update (display_name, bio, avatar_color, avatar_path, updated_at) on public.users to authenticated;

grant insert, update, delete on public.diary_entries to authenticated;
grant insert, delete on public.favorites to authenticated;
grant insert, delete on public.want_to_listen to authenticated;
grant insert, update, delete on public.lists to authenticated;
grant insert, update, delete on public.list_items to authenticated;
grant insert, delete on public.list_likes to authenticated;
grant insert, delete on public.follows to authenticated;
grant insert, delete on public.entry_likes to authenticated;
grant insert, update, delete on public.activities to authenticated;

grant usage, select on all sequences in schema public to authenticated;

-- ─────────────────────────────────────────────────────────────
-- RLS LIGADA EM TODAS AS TABELAS PÚBLICAS
-- ─────────────────────────────────────────────────────────────
alter table public.meta enable row level security;
alter table public.albums enable row level security;
alter table public.artists enable row level security;
alter table public.album_artists enable row level security;
alter table public.genres enable row level security;
alter table public.album_genres enable row level security;
alter table public.tracks enable row level security;
alter table public.users enable row level security;
alter table public.diary_entries enable row level security;
alter table public.favorites enable row level security;
alter table public.want_to_listen enable row level security;
alter table public.lists enable row level security;
alter table public.list_items enable row level security;
alter table public.list_likes enable row level security;
alter table public.follows enable row level security;
alter table public.entry_likes enable row level security;
alter table public.activities enable row level security;

-- meta: sem políticas = ninguém além do backend/admin acessa.

-- Catálogo: leitura pública, sem escrita para anon/authenticated.
drop policy if exists catalog_read on public.albums;
create policy catalog_read on public.albums for select to anon, authenticated using (true);
drop policy if exists catalog_read on public.artists;
create policy catalog_read on public.artists for select to anon, authenticated using (true);
drop policy if exists catalog_read on public.album_artists;
create policy catalog_read on public.album_artists for select to anon, authenticated using (true);
drop policy if exists catalog_read on public.genres;
create policy catalog_read on public.genres for select to anon, authenticated using (true);
drop policy if exists catalog_read on public.album_genres;
create policy catalog_read on public.album_genres for select to anon, authenticated using (true);
drop policy if exists catalog_read on public.tracks;
create policy catalog_read on public.tracks for select to anon, authenticated using (true);

-- Perfis.
drop policy if exists users_select_public on public.users;
create policy users_select_public on public.users for select to anon, authenticated using (true);
drop policy if exists users_update_own on public.users;
create policy users_update_own on public.users for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Diário e resenhas: leitura pública; escrita só do dono.
drop policy if exists entries_select_public on public.diary_entries;
create policy entries_select_public on public.diary_entries for select to anon, authenticated using (true);
drop policy if exists entries_insert_own on public.diary_entries;
create policy entries_insert_own on public.diary_entries for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists entries_update_own on public.diary_entries;
create policy entries_update_own on public.diary_entries for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists entries_delete_own on public.diary_entries;
create policy entries_delete_own on public.diary_entries for delete to authenticated
  using (user_id = auth.uid());

-- Favoritos.
drop policy if exists favorites_select_public on public.favorites;
create policy favorites_select_public on public.favorites for select to anon, authenticated using (true);
drop policy if exists favorites_insert_own on public.favorites;
create policy favorites_insert_own on public.favorites for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists favorites_delete_own on public.favorites;
create policy favorites_delete_own on public.favorites for delete to authenticated
  using (user_id = auth.uid());

-- Quero ouvir.
drop policy if exists want_select_public on public.want_to_listen;
create policy want_select_public on public.want_to_listen for select to anon, authenticated using (true);
drop policy if exists want_insert_own on public.want_to_listen;
create policy want_insert_own on public.want_to_listen for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists want_delete_own on public.want_to_listen;
create policy want_delete_own on public.want_to_listen for delete to authenticated
  using (user_id = auth.uid());

-- Listas: privadas só para o dono.
drop policy if exists lists_select_visible on public.lists;
create policy lists_select_visible on public.lists for select to anon, authenticated
  using (is_public or user_id = auth.uid());
drop policy if exists lists_insert_own on public.lists;
create policy lists_insert_own on public.lists for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists lists_update_own on public.lists;
create policy lists_update_own on public.lists for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists lists_delete_own on public.lists;
create policy lists_delete_own on public.lists for delete to authenticated
  using (user_id = auth.uid());

-- Itens de lista: seguem a visibilidade e a posse da lista.
drop policy if exists list_items_select_visible on public.list_items;
create policy list_items_select_visible on public.list_items for select to anon, authenticated
  using (
    exists (
      select 1 from public.lists l
      where l.id = list_items.list_id and (l.is_public or l.user_id = auth.uid())
    )
  );
drop policy if exists list_items_insert_own on public.list_items;
create policy list_items_insert_own on public.list_items for insert to authenticated
  with check (
    exists (select 1 from public.lists l where l.id = list_items.list_id and l.user_id = auth.uid())
  );
drop policy if exists list_items_update_own on public.list_items;
create policy list_items_update_own on public.list_items for update to authenticated
  using (
    exists (select 1 from public.lists l where l.id = list_items.list_id and l.user_id = auth.uid())
  )
  with check (
    exists (select 1 from public.lists l where l.id = list_items.list_id and l.user_id = auth.uid())
  );
drop policy if exists list_items_delete_own on public.list_items;
create policy list_items_delete_own on public.list_items for delete to authenticated
  using (
    exists (select 1 from public.lists l where l.id = list_items.list_id and l.user_id = auth.uid())
  );

-- Curtidas em listas: só de listas visíveis.
drop policy if exists list_likes_select_visible on public.list_likes;
create policy list_likes_select_visible on public.list_likes for select to anon, authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.lists l
      where l.id = list_likes.list_id and (l.is_public or l.user_id = auth.uid())
    )
  );
drop policy if exists list_likes_insert_own on public.list_likes;
create policy list_likes_insert_own on public.list_likes for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.lists l
      where l.id = list_likes.list_id and (l.is_public or l.user_id = auth.uid())
    )
  );
drop policy if exists list_likes_delete_own on public.list_likes;
create policy list_likes_delete_own on public.list_likes for delete to authenticated
  using (user_id = auth.uid());

-- Seguidores.
drop policy if exists follows_select_public on public.follows;
create policy follows_select_public on public.follows for select to anon, authenticated using (true);
drop policy if exists follows_insert_own on public.follows;
create policy follows_insert_own on public.follows for insert to authenticated
  with check (follower_id = auth.uid());
drop policy if exists follows_delete_own on public.follows;
create policy follows_delete_own on public.follows for delete to authenticated
  using (follower_id = auth.uid());

-- Curtidas em registros do diário.
drop policy if exists entry_likes_select_public on public.entry_likes;
create policy entry_likes_select_public on public.entry_likes for select to anon, authenticated using (true);
drop policy if exists entry_likes_insert_own on public.entry_likes;
create policy entry_likes_insert_own on public.entry_likes for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists entry_likes_delete_own on public.entry_likes;
create policy entry_likes_delete_own on public.entry_likes for delete to authenticated
  using (user_id = auth.uid());

-- Atividades: atividades de lista privada ficam restritas ao dono (e a listas públicas).
drop policy if exists activities_select_visible on public.activities;
create policy activities_select_visible on public.activities for select to anon, authenticated
  using (
    list_id is null
    or exists (
      select 1 from public.lists l
      where l.id = activities.list_id and (l.is_public or l.user_id = auth.uid())
    )
  );
drop policy if exists activities_insert_own on public.activities;
create policy activities_insert_own on public.activities for insert to authenticated
  with check (
    user_id = auth.uid()
    and (list_id is null or exists (select 1 from public.lists l where l.id = activities.list_id and l.user_id = auth.uid()))
    and (entry_id is null or exists (select 1 from public.diary_entries e where e.id = activities.entry_id and e.user_id = auth.uid()))
  );
drop policy if exists activities_update_own on public.activities;
create policy activities_update_own on public.activities for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (list_id is null or exists (select 1 from public.lists l where l.id = activities.list_id and l.user_id = auth.uid()))
    and (entry_id is null or exists (select 1 from public.diary_entries e where e.id = activities.entry_id and e.user_id = auth.uid()))
  );
drop policy if exists activities_delete_own on public.activities;
create policy activities_delete_own on public.activities for delete to authenticated
  using (user_id = auth.uid());

-- ─────────────────────────────────────────────────────────────
-- STORAGE — bucket público de avatares com escrita restrita à pasta do usuário
-- Limite: 2 MB; tipos: JPEG, PNG, WebP.
-- ─────────────────────────────────────────────────────────────
-- No Supabase a RLS de storage.objects já vem habilitada por padrão e o schema
-- `storage` é gerenciado pelo serviço: desde 2025 o PostgreSQL do Supabase bloqueia
-- `ALTER TABLE storage.objects ...` (inclusive ENABLE ROW LEVEL SECURITY) com
-- "must be owner of table objects" (SQLSTATE 42501). Criar/substituir policies
-- continua permitido, então não há ALTER TABLE aqui de propósito.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists avatars_public_read on storage.objects;
create policy avatars_public_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'avatars');

drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists avatars_update_own on storage.objects;
create policy avatars_update_own on storage.objects for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists avatars_delete_own on storage.objects;
create policy avatars_delete_own on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
