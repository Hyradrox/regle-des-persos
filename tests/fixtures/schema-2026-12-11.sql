-- =====================================================================================
-- Règle des persos : base de données (Supabase / PostgreSQL)
--
-- Mode d'emploi : Supabase > SQL Editor > New query > coller tout ce fichier > Run (bouton vert,
-- ou Ctrl+Entrée ; Ctrl+S ne fait qu'enregistrer le texte). Le script peut être relancé sans risque.
--
-- Principes :
--   - chaque compte (créé par l'administrateur dans Authentication > Users) a un profil ;
--   - toute la famille peut LIRE les données de tous (tops, listes, duels) ;
--   - chacun ne MODIFIE que ses propres données ;
--   - les règles du jeu sont appliquées ICI, par des fonctions, et pas seulement par le site :
--       * un personnage n'appartient qu'à une seule personne (clé primaire sur character_id) ;
--       * top 1, 3 ou 5 par anime ;
--       * un personnage mis en jeu dans un duel est bloqué jusqu'à la fin du duel ;
--       * le jeu du duel est tiré au sort par la base (impossible de relancer la roue) ;
--       * le gagnant déclaré doit être confirmé par l'autre joueur, puis le personnage du perdant
--         passe au gagnant.
--   - les erreurs renvoient un code court (deja_pris, en_jeu…) traduit en français par le site.
-- =====================================================================================

-- ---------------------------------------------------------------------------------------
-- Profils
-- ---------------------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 30),
  avatar_url text check (avatar_url is null or (avatar_url ~ '^https://s4\.anilist\.co/[^\s"''<>]+$' and char_length(avatar_url) <= 500)),
  created_at timestamptz not null default now()
);

-- Droit de choisir l'ordre des anime (Explorer, Défilé). Sans lui : les plus populaires d'abord.
-- Accordé par l'administrateur (SQL Editor ou Table Editor, voir docs/HEBERGEMENT.md) ; un membre
-- ne peut pas se l'accorder (seuls le pseudo et l'avatar sont modifiables, voir les droits plus bas).
alter table public.profiles add column if not exists can_sort boolean not null default false;

-- Un profil pour chaque compte créé (pseudo provisoire : début de l'adresse e-mail).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(nullif(split_part(new.email, '@', 1), ''), 'Membre'), 30))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Comptes créés avant ce script.
insert into public.profiles (id, display_name)
select id, left(coalesce(nullif(split_part(email, '@', 1), ''), 'Membre'), 30) from auth.users
on conflict (id) do nothing;

-- Images : uniquement celles d'AniList.
create or replace function public.valid_image(u text)
returns boolean
language sql
immutable
set search_path = ''
as $$ select u ~ '^https://s4\.anilist\.co/[^\s"''<>]+$' and char_length(u) <= 500 $$;

-- Images du menu : {"defile": "https://s4.anilist.co/…", …}, au plus 12 sections, images AniList.
create or replace function public.valid_menu_images(m jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(m) <> 'object' then false
    else (select count(*) from jsonb_object_keys(m)) <= 12
      and not exists (
        select 1 from jsonb_each(m) as e
        where e.key !~ '^[a-z]{1,20}$' or jsonb_typeof(e.value) <> 'string' or not public.valid_image(e.value #>> '{}')
      )
  end
$$;

-- Bannière : une image AniList, ou une scène d'épisode (miniature fournie à AniList par la
-- plateforme de streaming, hébergée par Crunchyroll).
create or replace function public.valid_banner(u text)
returns boolean
language sql
immutable
set search_path = ''
as $$ select public.valid_image(u) or (u ~ '^https://img1\.ak\.crunchyroll\.com/[^\s"''<>]+$' and char_length(u) <= 500) $$;

-- Personnalisation du profil (modifiable par chacun pour lui-même, voir les droits plus bas) :
--   cadrage de l'avatar : point visé (x, y en %) et zoom (100 à 300 %) ;
--   bannière : image AniList et position verticale (en %) ;
--   images du menu : un personnage à la place de l'icône de chaque section ;
--   thème : l'image d'un personnage, dont l'application prend les couleurs ; image du fond
--   (couverture ou bannière liée au personnage, sinon le personnage) et sa présence (0 à 2).
--   La famille voit le thème d'un membre sur sa page.
alter table public.profiles add column if not exists avatar_x smallint not null default 50 check (avatar_x between 0 and 100);
alter table public.profiles add column if not exists avatar_y smallint not null default 0 check (avatar_y between 0 and 100);
alter table public.profiles add column if not exists avatar_zoom smallint not null default 100 check (avatar_zoom between 100 and 300);
alter table public.profiles add column if not exists banner_url text;
alter table public.profiles drop constraint if exists profiles_banner_url_check;
alter table public.profiles add constraint profiles_banner_url_check check (banner_url is null or public.valid_banner(banner_url));
alter table public.profiles add column if not exists banner_y smallint not null default 30 check (banner_y between 0 and 100);
alter table public.profiles add column if not exists menu_images jsonb check (menu_images is null or public.valid_menu_images(menu_images));
alter table public.profiles add column if not exists theme_url text check (theme_url is null or public.valid_image(theme_url));
alter table public.profiles add column if not exists theme_bg_url text check (theme_bg_url is null or public.valid_image(theme_bg_url));
alter table public.profiles add column if not exists theme_level smallint not null default 1 check (theme_level between 0 and 2);

-- ---------------------------------------------------------------------------------------
-- Tops de personnages par anime
-- ---------------------------------------------------------------------------------------
create table if not exists public.anime_tops (
  user_id uuid not null references public.profiles (id) on delete cascade,
  anime_id integer not null check (anime_id > 0),
  anime_title text not null check (char_length(anime_title) between 1 and 300),
  anime_image text not null check (public.valid_image(anime_image)),
  size smallint not null check (size in (1, 3, 5)),
  updated_at timestamptz not null default now(),
  primary key (user_id, anime_id)
);

-- Personnages possédés. character_id est la CLÉ PRIMAIRE : un personnage, un seul propriétaire.
create table if not exists public.claims (
  character_id integer primary key check (character_id > 0),
  character_name text not null check (char_length(character_name) between 1 and 200),
  character_image text not null check (public.valid_image(character_image)),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  anime_id integer not null check (anime_id > 0),
  anime_title text not null check (char_length(anime_title) between 1 and 300),
  anime_image text not null check (public.valid_image(anime_image)),
  rank smallint check (rank between 1 and 5),
  acquired_via text not null default 'choix' check (acquired_via in ('choix', 'duel')),
  acquired_at timestamptz not null default now(),
  -- seule une prise de duel peut attendre en réserve (sans place)
  check (rank is not null or acquired_via = 'duel'),
  -- une place par personne et par anime (différable : permet d'échanger deux places)
  constraint claims_rank_unique unique (owner_id, anime_id, rank) deferrable initially immediate
);
create index if not exists claims_owner_idx on public.claims (owner_id);
create index if not exists claims_anime_idx on public.claims (anime_id);
create index if not exists claims_recent_idx on public.claims (acquired_at desc);

-- ---------------------------------------------------------------------------------------
-- Listes Top 10 (anime, manga, tout confondu, par genre)
-- ---------------------------------------------------------------------------------------
create table if not exists public.rankings (
  user_id uuid not null references public.profiles (id) on delete cascade,
  list_key text not null check (
    list_key in ('anime', 'manga', 'all')
    or list_key ~ '^genre:(Action|Adventure|Comedy|Drama|Ecchi|Fantasy|Horror|Mahou Shoujo|Mecha|Music|Mystery|Psychological|Romance|Sci-Fi|Slice of Life|Sports|Supernatural|Thriller)$'
  ),
  rank smallint not null check (rank between 1 and 10),
  media_id integer not null check (media_id > 0),
  media_type text not null check (media_type in ('ANIME', 'MANGA')),
  title text not null check (char_length(title) between 1 and 300),
  image text not null check (public.valid_image(image)),
  primary key (user_id, list_key, rank),
  unique (user_id, list_key, media_id),
  check ((list_key <> 'anime' or media_type = 'ANIME') and (list_key <> 'manga' or media_type = 'MANGA'))
);

-- ---------------------------------------------------------------------------------------
-- Liste de ce qu'on a vu ou lu
-- ---------------------------------------------------------------------------------------
create table if not exists public.library (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  media_id integer not null check (media_id > 0),
  media_type text not null check (media_type in ('ANIME', 'MANGA')),
  title text not null check (char_length(title) between 1 and 300),
  image text not null check (public.valid_image(image)),
  status text not null check (status in ('termine', 'en_cours', 'a_voir', 'abandonne')),
  score smallint check (score between 0 and 10),
  progress integer check (progress between 0 and 100000),
  updated_at timestamptz not null default now(),
  primary key (user_id, media_id)
);

-- ---------------------------------------------------------------------------------------
-- Top 10 personnages de tous les temps (résultat du tournoi, parmi ses propres personnages)
-- ---------------------------------------------------------------------------------------
create table if not exists public.top_characters (
  user_id uuid not null references public.profiles (id) on delete cascade,
  rank smallint not null check (rank between 1 and 10),
  character_id integer not null check (character_id > 0),
  character_name text not null check (char_length(character_name) between 1 and 200),
  character_image text not null check (public.valid_image(character_image)),
  anime_title text not null check (char_length(anime_title) between 1 and 300),
  saved_at timestamptz not null default now(),
  primary key (user_id, rank),
  unique (user_id, character_id)
);

-- ---------------------------------------------------------------------------------------
-- Duels
-- ---------------------------------------------------------------------------------------
create table if not exists public.duels (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references public.profiles (id) on delete cascade,
  opponent_id uuid not null references public.profiles (id) on delete cascade,
  challenger_character_id integer not null,
  challenger_character_name text not null,
  challenger_character_image text not null,
  opponent_character_id integer not null,
  opponent_character_name text not null,
  opponent_character_image text not null,
  status text not null default 'propose' check (status in ('propose', 'refuse', 'annule', 'en_cours', 'a_confirmer', 'termine')),
  game text check (game in ('smash', 'fifa', 'combat_anime', 'mario_kart', 'wii_sports')),
  reported_by uuid references public.profiles (id) on delete set null,
  reported_winner uuid references public.profiles (id) on delete set null,
  winner_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (challenger_id <> opponent_id),
  check (challenger_character_id <> opponent_character_id)
);
create index if not exists duels_status_idx on public.duels (status);
create index if not exists duels_recent_idx on public.duels (updated_at desc);

-- =====================================================================================
-- Fonctions (appelées par le site via /rest/v1/rpc/...). SECURITY DEFINER : elles agissent
-- avec les droits du propriétaire, mais vérifient d'abord qui appelle (auth.uid()).
-- =====================================================================================

create or replace function public.require_user()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  u uuid := auth.uid();
begin
  if u is null or not exists (select 1 from public.profiles p where p.id = u) then
    raise exception 'non_connecte';
  end if;
  return u;
end;
$$;

create or replace function public.character_locked(p_character integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.duels d
    where d.status in ('propose', 'en_cours', 'a_confirmer')
      and p_character in (d.challenger_character_id, d.opponent_character_id)
  )
$$;

-- Choisir la taille de son top pour un anime (1, 3 ou 5). En réduisant : les personnages en trop
-- sont libérés, sauf ceux gagnés en duel, qui passent en réserve.
create or replace function public.set_top_size(p_anime_id integer, p_anime_title text, p_anime_image text, p_size integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := public.require_user();
begin
  if p_size is null or p_size not in (1, 3, 5) then
    raise exception 'rang_invalide';
  end if;
  perform 1 from public.claims c where c.owner_id = u and c.anime_id = p_anime_id for update;
  if exists (select 1 from public.claims c where c.owner_id = u and c.anime_id = p_anime_id and c.rank > p_size and public.character_locked(c.character_id)) then
    raise exception 'en_jeu';
  end if;
  begin
    insert into public.anime_tops (user_id, anime_id, anime_title, anime_image, size)
    values (u, p_anime_id, p_anime_title, p_anime_image, p_size)
    on conflict (user_id, anime_id) do update
      set size = excluded.size, anime_title = excluded.anime_title, anime_image = excluded.anime_image, updated_at = now();
  exception when check_violation or not_null_violation then
    raise exception 'donnees_invalides';
  end;
  update public.claims set rank = null where owner_id = u and anime_id = p_anime_id and rank > p_size and acquired_via = 'duel';
  delete from public.claims where owner_id = u and anime_id = p_anime_id and rank > p_size and acquired_via = 'choix';
end;
$$;

-- Prendre un personnage libre. p_rank null : première place libre.
create or replace function public.claim_character(
  p_anime_id integer, p_anime_title text, p_anime_image text,
  p_character_id integer, p_character_name text, p_character_image text,
  p_rank integer default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := public.require_user();
  top_size smallint;
  owner uuid;
  r integer := p_rank;
begin
  select t.size into top_size from public.anime_tops t where t.user_id = u and t.anime_id = p_anime_id;
  if top_size is null then
    raise exception 'top_absent';
  end if;
  select c.owner_id into owner from public.claims c where c.character_id = p_character_id;
  if owner = u then
    raise exception 'deja_a_vous';
  elsif owner is not null then
    raise exception 'deja_pris';
  end if;
  if r is null then
    select min(g) into r from generate_series(1, top_size) g
    where not exists (select 1 from public.claims c where c.owner_id = u and c.anime_id = p_anime_id and c.rank = g);
    if r is null then
      raise exception 'top_plein';
    end if;
  elsif r < 1 or r > top_size then
    raise exception 'rang_invalide';
  elsif exists (select 1 from public.claims c where c.owner_id = u and c.anime_id = p_anime_id and c.rank = r) then
    raise exception 'rang_occupe';
  end if;
  begin
    insert into public.claims (character_id, character_name, character_image, owner_id, anime_id, anime_title, anime_image, rank, acquired_via)
    values (p_character_id, p_character_name, p_character_image, u, p_anime_id, p_anime_title, p_anime_image, r, 'choix');
  exception
    when unique_violation then raise exception 'deja_pris';
    when check_violation or not_null_violation then raise exception 'donnees_invalides';
  end;
  return r;
end;
$$;

-- Rendre un personnage (il redevient libre pour toute la famille).
create or replace function public.release_character(p_character_id integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := public.require_user();
  owner uuid;
begin
  select c.owner_id into owner from public.claims c where c.character_id = p_character_id for update;
  if owner is distinct from u then
    raise exception 'pas_proprietaire';
  end if;
  if public.character_locked(p_character_id) then
    raise exception 'en_jeu';
  end if;
  delete from public.claims where character_id = p_character_id;
end;
$$;

-- Changer la place d'un de ses personnages ; échange si la place est prise. p_rank null : réserve.
create or replace function public.move_character(p_character_id integer, p_rank integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := public.require_user();
  c public.claims;
  other public.claims;
  has_other boolean;
  top_size smallint;
begin
  select * into c from public.claims where character_id = p_character_id and owner_id = u for update;
  if not found then
    raise exception 'pas_proprietaire';
  end if;
  if p_rank is null then
    if c.acquired_via <> 'duel' then
      raise exception 'reserve_seulement_duel';
    end if;
    update public.claims set rank = null where character_id = p_character_id;
    return;
  end if;
  select t.size into top_size from public.anime_tops t where t.user_id = u and t.anime_id = c.anime_id;
  if top_size is null then
    raise exception 'top_absent';
  end if;
  if p_rank < 1 or p_rank > top_size then
    raise exception 'rang_invalide';
  end if;
  if c.rank = p_rank then
    return;
  end if;
  select * into other from public.claims where owner_id = u and anime_id = c.anime_id and rank = p_rank for update;
  has_other := found;
  set constraints public.claims_rank_unique deferred;
  if has_other then
    if c.rank is null and other.acquired_via <> 'duel' then
      raise exception 'rang_occupe';
    end if;
    update public.claims set rank = p_rank where character_id = c.character_id;
    update public.claims set rank = c.rank where character_id = other.character_id;
  else
    update public.claims set rank = p_rank where character_id = c.character_id;
  end if;
  set constraints public.claims_rank_unique immediate;
end;
$$;

-- Remplacer une liste Top 10 (ordre du tableau = classement).
create or replace function public.set_ranking(p_key text, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := public.require_user();
begin
  if p_key is null or not (p_key in ('anime', 'manga', 'all') or p_key ~ '^genre:(Action|Adventure|Comedy|Drama|Ecchi|Fantasy|Horror|Mahou Shoujo|Mecha|Music|Mystery|Psychological|Romance|Sci-Fi|Slice of Life|Sports|Supernatural|Thriller)$') then
    raise exception 'liste_invalide';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'donnees_invalides';
  end if;
  if jsonb_array_length(p_items) > 10 then
    raise exception 'trop_d_elements';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) e
    where (p_key = 'anime' and e ->> 'type' <> 'ANIME') or (p_key = 'manga' and e ->> 'type' <> 'MANGA')
  ) then
    raise exception 'type_invalide';
  end if;
  delete from public.rankings where user_id = u and list_key = p_key;
  begin
    insert into public.rankings (user_id, list_key, rank, media_id, media_type, title, image)
    select u, p_key, t.ord, (t.e ->> 'id')::integer, t.e ->> 'type', t.e ->> 'title', t.e ->> 'image'
    from jsonb_array_elements(p_items) with ordinality as t(e, ord);
  exception
    when unique_violation then raise exception 'doublon';
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then raise exception 'donnees_invalides';
  end;
end;
$$;

-- Lancer un défi : je mise un de mes personnages contre un personnage de l'adversaire.
create or replace function public.create_duel(p_opponent uuid, p_my_character integer, p_their_character integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := public.require_user();
  mine public.claims;
  theirs public.claims;
  new_id uuid;
begin
  if p_opponent is null or p_opponent = u or not exists (select 1 from public.profiles p where p.id = p_opponent) then
    raise exception 'adversaire_invalide';
  end if;
  perform 1 from public.claims c where c.character_id in (p_my_character, p_their_character) order by c.character_id for update;
  select * into mine from public.claims where character_id = p_my_character;
  if not found or mine.owner_id <> u then
    raise exception 'pas_proprietaire';
  end if;
  select * into theirs from public.claims where character_id = p_their_character;
  if not found or theirs.owner_id <> p_opponent then
    raise exception 'etat_invalide';
  end if;
  if public.character_locked(p_my_character) or public.character_locked(p_their_character) then
    raise exception 'en_jeu';
  end if;
  insert into public.duels (
    challenger_id, opponent_id,
    challenger_character_id, challenger_character_name, challenger_character_image,
    opponent_character_id, opponent_character_name, opponent_character_image
  )
  values (u, p_opponent, mine.character_id, mine.character_name, mine.character_image, theirs.character_id, theirs.character_name, theirs.character_image)
  returning id into new_id;
  return new_id;
end;
$$;

-- Accepter (la base tire le jeu au sort) ou refuser un défi.
create or replace function public.respond_duel(p_duel uuid, p_accept boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := public.require_user();
  d public.duels;
  drawn text;
begin
  select * into d from public.duels where id = p_duel for update;
  if not found then
    raise exception 'duel_introuvable';
  end if;
  if d.opponent_id <> u then
    raise exception 'action_interdite';
  end if;
  if d.status <> 'propose' then
    raise exception 'etat_invalide';
  end if;
  if not coalesce(p_accept, false) then
    update public.duels set status = 'refuse', updated_at = now() where id = p_duel;
    return null;
  end if;
  perform 1 from public.claims c where c.character_id in (d.challenger_character_id, d.opponent_character_id) order by c.character_id for update;
  if (select c.owner_id from public.claims c where c.character_id = d.challenger_character_id) is distinct from d.challenger_id
     or (select c.owner_id from public.claims c where c.character_id = d.opponent_character_id) is distinct from d.opponent_id then
    raise exception 'etat_invalide';
  end if;
  drawn := (array['smash', 'fifa', 'combat_anime', 'mario_kart', 'wii_sports'])[1 + floor(random() * 5)::integer];
  update public.duels set status = 'en_cours', game = drawn, updated_at = now() where id = p_duel;
  return drawn;
end;
$$;

-- Annuler son défi tant qu'il n'est pas accepté.
create or replace function public.cancel_duel(p_duel uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := public.require_user();
  d public.duels;
begin
  select * into d from public.duels where id = p_duel for update;
  if not found then
    raise exception 'duel_introuvable';
  end if;
  if d.challenger_id <> u then
    raise exception 'action_interdite';
  end if;
  if d.status <> 'propose' then
    raise exception 'etat_invalide';
  end if;
  update public.duels set status = 'annule', updated_at = now() where id = p_duel;
end;
$$;

-- Déclarer le gagnant après la partie (l'autre joueur doit confirmer).
create or replace function public.report_duel(p_duel uuid, p_winner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := public.require_user();
  d public.duels;
begin
  select * into d from public.duels where id = p_duel for update;
  if not found then
    raise exception 'duel_introuvable';
  end if;
  if u not in (d.challenger_id, d.opponent_id) then
    raise exception 'action_interdite';
  end if;
  if d.status <> 'en_cours' then
    raise exception 'etat_invalide';
  end if;
  if p_winner is null or p_winner not in (d.challenger_id, d.opponent_id) then
    raise exception 'gagnant_invalide';
  end if;
  update public.duels set status = 'a_confirmer', reported_by = u, reported_winner = p_winner, updated_at = now() where id = p_duel;
end;
$$;

-- Confirmer le résultat (le perdant donne son personnage au gagnant) ou le contester (on rejoue).
create or replace function public.confirm_duel(p_duel uuid, p_agree boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := public.require_user();
  d public.duels;
  loser uuid;
  prize integer;
  prize_claim public.claims;
  top_size smallint;
  free_rank integer;
begin
  select * into d from public.duels where id = p_duel for update;
  if not found then
    raise exception 'duel_introuvable';
  end if;
  if u not in (d.challenger_id, d.opponent_id) or u = d.reported_by then
    raise exception 'action_interdite';
  end if;
  if d.status <> 'a_confirmer' then
    raise exception 'etat_invalide';
  end if;
  if not coalesce(p_agree, false) then
    update public.duels set status = 'en_cours', reported_by = null, reported_winner = null, updated_at = now() where id = p_duel;
    return;
  end if;
  loser := case when d.reported_winner = d.challenger_id then d.opponent_id else d.challenger_id end;
  prize := case when loser = d.challenger_id then d.challenger_character_id else d.opponent_character_id end;
  select * into prize_claim from public.claims where character_id = prize for update;
  if not found or prize_claim.owner_id <> loser then
    raise exception 'etat_invalide';
  end if;
  -- Place libre dans le top du gagnant pour cet anime, sinon réserve.
  select t.size into top_size from public.anime_tops t where t.user_id = d.reported_winner and t.anime_id = prize_claim.anime_id;
  if top_size is not null then
    select min(g) into free_rank from generate_series(1, top_size) g
    where not exists (select 1 from public.claims c where c.owner_id = d.reported_winner and c.anime_id = prize_claim.anime_id and c.rank = g);
  end if;
  update public.claims
    set owner_id = d.reported_winner, rank = free_rank, acquired_via = 'duel', acquired_at = now()
    where character_id = prize;
  update public.duels set status = 'termine', winner_id = d.reported_winner, updated_at = now() where id = p_duel;
end;
$$;

-- Enregistrer son Top 10 personnages (ordre du tableau = classement), uniquement avec ses personnages.
create or replace function public.set_top_characters(p_ids integer[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := public.require_user();
  n integer := coalesce(array_length(p_ids, 1), 0);
begin
  if n > 10 then
    raise exception 'trop_d_elements';
  end if;
  if n <> (select count(distinct x) from unnest(p_ids) x) or exists (select 1 from unnest(p_ids) x where x is null) then
    raise exception 'doublon';
  end if;
  if exists (select 1 from unnest(p_ids) x where not exists (select 1 from public.claims c where c.character_id = x and c.owner_id = u)) then
    raise exception 'pas_proprietaire';
  end if;
  delete from public.top_characters where user_id = u;
  insert into public.top_characters (user_id, rank, character_id, character_name, character_image, anime_title)
  select u, t.ord, c.character_id, c.character_name, c.character_image, c.anime_title
  from unnest(p_ids) with ordinality as t(id, ord)
  join public.claims c on c.character_id = t.id;
end;
$$;

-- =====================================================================================
-- Droits et sécurité au niveau des lignes (RLS)
-- =====================================================================================
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'anime_tops', 'claims', 'rankings', 'library', 'duels', 'top_characters'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select on table public.%I to authenticated', t);
    execute format('drop policy if exists "famille_lecture" on public.%I', t);
    execute format('create policy "famille_lecture" on public.%I for select to authenticated using (true)', t);
  end loop;
end;
$$;

-- Profil : chacun modifie son pseudo, son avatar et sa personnalisation (pas le droit can_sort).
grant update (display_name, avatar_url, avatar_x, avatar_y, avatar_zoom, banner_url, banner_y, menu_images, theme_url, theme_bg_url, theme_level) on table public.profiles to authenticated;
drop policy if exists "profil_modification" on public.profiles;
create policy "profil_modification" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Liste vu / lu : chacun gère la sienne directement.
grant insert, update, delete on table public.library to authenticated;
drop policy if exists "liste_ajout" on public.library;
create policy "liste_ajout" on public.library for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "liste_modification" on public.library;
create policy "liste_modification" on public.library for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "liste_suppression" on public.library;
create policy "liste_suppression" on public.library for delete to authenticated using (user_id = (select auth.uid()));

-- Tops, personnages, listes Top 10, Top 10 personnages et duels : seulement par les fonctions ci-dessus.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.require_user() from public, anon, authenticated;
revoke execute on function public.character_locked(integer) from public, anon, authenticated;
revoke execute on function public.valid_image(text) from public, anon;
grant execute on function public.valid_image(text) to authenticated;
revoke execute on function public.valid_menu_images(jsonb) from public, anon;
grant execute on function public.valid_menu_images(jsonb) to authenticated;
revoke execute on function public.valid_banner(text) from public, anon;
grant execute on function public.valid_banner(text) to authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.set_top_size(integer, text, text, integer)',
    'public.claim_character(integer, text, text, integer, text, text, integer)',
    'public.release_character(integer)',
    'public.move_character(integer, integer)',
    'public.set_ranking(text, jsonb)',
    'public.create_duel(uuid, integer, integer)',
    'public.respond_duel(uuid, boolean)',
    'public.cancel_duel(uuid)',
    'public.report_duel(uuid, uuid)',
    'public.confirm_duel(uuid, boolean)',
    'public.set_top_characters(integer[])'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
