-- ═══════════════════════════════════════════════════════════════
-- BACK OFFICE — the database side of the new admin.html
--
-- Run this whole file once in Supabase → SQL Editor → New query → Run.
-- Safe to run again later (everything is "create or replace").
--
-- Adds five admin-only functions. Each one checks is_admin() first, so a
-- client calling them gets nothing back (or an error), never your data.
--   admin_overview()          business numbers for the Overview tab
--   admin_client_detail(id)   one client's full picture (Clients tab + Preview)
--   admin_list_pending()      people who paid but haven't made an account yet
--   admin_set_access(...)     give or end access to a program
--   admin_recent_activity()   the latest sign-ups, check-ins, messages, applications
-- ═══════════════════════════════════════════════════════════════


-- ── OVERVIEW NUMBERS ────────────────────────────────────────────
-- Admin accounts (you) are left out of every number, so your own
-- "access to everything" never inflates the counts.
create or replace function public.admin_overview()
returns json
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  result json;
begin
  if not is_admin() then
    return null;
  end if;

  with client_purchases as (
    select p.*
    from purchases p
    join auth.users u on u.id = p.user_id
    where not exists (select 1 from admins a where lower(a.email) = lower(u.email))
  ),
  paid as (
    -- a purchase counts as paid when Stripe left a fingerprint on it;
    -- rows you granted by hand have none, so they count as free access
    select * from client_purchases
    where stripe_session_id is not null or stripe_payment_intent is not null or stripe_subscription_id is not null
  ),
  last_checkin as (
    select user_id, max(log_date) as last_date from workout_logs group by user_id
  )
  select json_build_object(
    'active_clients',      (select count(distinct user_id) from client_purchases where status = 'active'),
    'new_clients_30d',     (select count(distinct user_id) from client_purchases where created_at > now() - interval '30 days'),
    'awaiting_signup',     (select count(*) from pending_access),
    'coaching_active',     (select count(*) from client_purchases where status = 'active' and stripe_subscription_id is not null),
    'coaching_canceling',  (select count(*) from client_purchases where status = 'active' and cancel_at_period_end),
    'free_access',         (select count(*) from client_purchases where status = 'active'
                              and stripe_session_id is null and stripe_payment_intent is null and stripe_subscription_id is null),
    'refunds',             (select count(*) from client_purchases where status = 'refunded'),
    'program_sales_cents', (
        select coalesce(sum(pr.price_cents), 0) from paid
        join programs pr on pr.id = paid.program_id
        where paid.status <> 'refunded' and paid.stripe_subscription_id is null
      ) + (
        select coalesce(sum(pr.price_cents), 0) from pending_access pa
        join programs pr on pr.id = pa.program_id
        where pa.stripe_subscription_id is null
          and (pa.stripe_session_id is not null or pa.stripe_payment_intent is not null)
      ),
    'coaching_monthly_cents', (
        select coalesce(sum(pr.price_cents), 0) from paid
        join programs pr on pr.id = paid.program_id
        where paid.status = 'active' and paid.stripe_subscription_id is not null and not paid.cancel_at_period_end
      ),
    'checkins_7d',         (select count(*) from workout_logs wl
                              where wl.log_date > current_date - 7
                                and wl.user_id in (select user_id from client_purchases)),
    'checked_in_7d',       (select count(distinct wl.user_id) from workout_logs wl
                              where wl.log_date > current_date - 7
                                and wl.user_id in (select user_id from client_purchases)),
    'quiet_clients',       (select count(*) from (
                              select distinct cp.user_id from client_purchases cp
                              left join last_checkin lc on lc.user_id = cp.user_id
                              where cp.status = 'active'
                                and (lc.last_date is null or lc.last_date < current_date - 5)
                            ) q),
    'unread_messages',     (select count(*) from messages m where m.sender_id = m.client_id and m.read_at is null),
    'new_inquiries',       (select count(*) from inquiries i where i.read_at is null and not coalesce(i.flagged, false)),
    'programs', (
        select coalesce(json_agg(row_to_json(x) order by x.weeks), '[]'::json) from (
          select pr.id, pr.name, pr.weeks, pr.price_cents,
            (select count(*) from client_purchases cp where cp.program_id = pr.id and cp.status = 'active') as active,
            (select count(*) from paid where paid.program_id = pr.id and paid.status <> 'refunded')
              + (select count(*) from pending_access pa where pa.program_id = pr.id
                   and (pa.stripe_session_id is not null or pa.stripe_payment_intent is not null or pa.stripe_subscription_id is not null)) as sold,
            exists (select 1 from program_content pc where pc.program_id = pr.id and pc.user_id is null
                      and jsonb_array_length(pc.content) > 0) as has_content
          from programs pr
        ) x
      )
  ) into result;

  return result;
end;
$$;


-- ── ONE CLIENT'S FULL PICTURE ───────────────────────────────────
create or replace function public.admin_client_detail(target uuid)
returns json
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  result json;
begin
  if not is_admin() then
    return null;
  end if;

  select json_build_object(
    'user_id',        u.id,
    'email',          u.email,
    'full_name',      u.raw_user_meta_data ->> 'full_name',
    'joined_at',      u.created_at,
    'last_sign_in',   u.last_sign_in_at,
    'is_admin',       exists (select 1 from admins a where lower(a.email) = lower(u.email)),
    'purchases', (
        select coalesce(json_agg(json_build_object(
          'program_id', p.program_id,
          'program_name', pr.name,
          'status', p.status,
          'since', p.created_at,
          'free_access', (p.stripe_session_id is null and p.stripe_payment_intent is null and p.stripe_subscription_id is null),
          'subscription', p.stripe_subscription_id is not null,
          'stripe_customer_id', p.stripe_customer_id,
          'cancel_at_period_end', p.cancel_at_period_end,
          'current_period_end', p.current_period_end,
          'has_custom_plan', exists (select 1 from program_content pc where pc.program_id = p.program_id and pc.user_id = u.id)
        ) order by pr.weeks), '[]'::json)
        from purchases p join programs pr on pr.id = p.program_id
        where p.user_id = u.id
      ),
    'settings', (select row_to_json(cs) from client_settings cs where cs.user_id = u.id),
    'checkin_count', (select count(*) from workout_logs wl where wl.user_id = u.id),
    'checkins_30d',  (select count(*) from workout_logs wl where wl.user_id = u.id and wl.log_date > current_date - 30),
    'recent_checkins', (
        select coalesce(json_agg(json_build_object(
          'date', r.log_date,
          'exercises', jsonb_array_length(r.exercises),
          'notes', r.notes
        ) order by r.log_date desc), '[]'::json)
        from (select * from workout_logs wl where wl.user_id = u.id order by wl.log_date desc limit 6) r
      ),
    'food_days_30d', (select count(*) from food_logs fl where fl.user_id = u.id and fl.log_date > current_date - 30),
    'waiver_accepted_at', (select max(w.accepted_at) from waiver_acceptances w where w.user_id = u.id),
    'unread_messages', (select count(*) from messages m where m.client_id = u.id and m.sender_id = u.id and m.read_at is null),
    'last_message_at', (select max(m.created_at) from messages m where m.client_id = u.id)
  ) into result
  from auth.users u
  where u.id = target;

  return result;
end;
$$;


-- ── PAID BUT NO ACCOUNT YET ─────────────────────────────────────
create or replace function public.admin_list_pending()
returns table (
  email text,
  program_id text,
  program_name text,
  paid boolean,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if not is_admin() then
    return;
  end if;

  return query
    select pa.email, pa.program_id, pr.name,
      (pa.stripe_session_id is not null or pa.stripe_payment_intent is not null or pa.stripe_subscription_id is not null),
      pa.created_at
    from pending_access pa
    join programs pr on pr.id = pa.program_id
    order by pa.created_at desc;
end;
$$;


-- ── GIVE OR END ACCESS ──────────────────────────────────────────
-- give = true:
--   • the email already has an account → the program unlocks right away
--   • no account yet → they're added to pending_access, so they can now
--     create an account with that email (same path as a paying buyer)
-- give = false:
--   • ends access (status → 'canceled'), and removes any not-yet-used
--     pending access for that email.
--   • This does NOT stop a Stripe subscription. The back office reminds you
--     to cancel in Stripe too when the client is on paid coaching.
create or replace function public.admin_set_access(target_email text, target_program text, give boolean)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_email text := lower(trim(target_email));
  uid uuid;
begin
  if not is_admin() then
    raise exception 'Admins only.';
  end if;
  if clean_email is null or clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That email doesn''t look right.';
  end if;
  if not exists (select 1 from programs where id = target_program) then
    raise exception 'Unknown program.';
  end if;

  select id into uid from auth.users where lower(email) = clean_email limit 1;

  if give then
    if uid is not null then
      insert into purchases (user_id, program_id, status)
      values (uid, target_program, 'active')
      on conflict (user_id, program_id)
        do update set status = 'active', cancel_at_period_end = false;
      return json_build_object('result', 'granted');
    else
      insert into pending_access (email, program_id)
      select clean_email, target_program
      where not exists (
        select 1 from pending_access
        where lower(email) = clean_email and program_id = target_program
      );
      return json_build_object('result', 'pending');
    end if;
  else
    if uid is not null then
      update purchases set status = 'canceled'
      where user_id = uid and program_id = target_program and status = 'active';
    end if;
    delete from pending_access where lower(email) = clean_email and program_id = target_program;
    return json_build_object('result', 'ended');
  end if;
end;
$$;


-- ── RECENT ACTIVITY FEED ────────────────────────────────────────
-- (free_sample_requests is created further down this file; the feed only
-- reads it when it runs, so the order here doesn't matter.)
create or replace function public.admin_recent_activity()
returns table (
  kind text,
  happened_at timestamptz,
  who text,
  user_id uuid,
  detail text
)
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if not is_admin() then
    return;
  end if;

  return query
    select * from (
      select 'purchase'::text, p.created_at, coalesce(u.raw_user_meta_data ->> 'full_name', u.email::text), u.id, pr.name::text
      from purchases p join auth.users u on u.id = p.user_id join programs pr on pr.id = p.program_id
      where not exists (select 1 from admins a where lower(a.email) = lower(u.email))
      union all
      select case when pa.stripe_session_id is not null or pa.stripe_payment_intent is not null or pa.stripe_subscription_id is not null
                  then 'paid_no_account' else 'invited' end,
             pa.created_at, pa.email, null::uuid, pr.name::text
      from pending_access pa join programs pr on pr.id = pa.program_id
      union all
      select 'checkin', coalesce(wl.updated_at, wl.created_at), coalesce(u.raw_user_meta_data ->> 'full_name', u.email::text), u.id,
             to_char(wl.log_date, 'Mon DD') || ' · ' || jsonb_array_length(wl.exercises) || ' exercises'
      from workout_logs wl join auth.users u on u.id = wl.user_id
      where not exists (select 1 from admins a where lower(a.email) = lower(u.email))
      union all
      select 'message', m.created_at, coalesce(u.raw_user_meta_data ->> 'full_name', u.email::text), u.id, left(m.body, 80)
      from messages m join auth.users u on u.id = m.client_id
      where m.sender_id = m.client_id
      union all
      select 'inquiry', i.created_at, i.full_name, null::uuid, left(coalesce(i.main_goal, ''), 80)
      from inquiries i where not coalesce(i.flagged, false)
      union all
      select 'free_sample', f.last_requested_at, coalesce(f.full_name, f.email), null::uuid, 'Got the 3 free workouts'
      from free_sample_requests f
    ) feed
    order by 2 desc
    limit 15;
end;
$$;


-- Only signed-in accounts may call these (each one still checks is_admin()).
revoke execute on function public.admin_overview() from public, anon;
revoke execute on function public.admin_client_detail(uuid) from public, anon;
revoke execute on function public.admin_list_pending() from public, anon;
revoke execute on function public.admin_set_access(text, text, boolean) from public, anon;
revoke execute on function public.admin_recent_activity() from public, anon;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_client_detail(uuid) to authenticated;
grant execute on function public.admin_list_pending() to authenticated;
grant execute on function public.admin_set_access(text, text, boolean) to authenticated;
grant execute on function public.admin_recent_activity() to authenticated;


-- ═══════════════════════════════════════════════════════════════
-- FREE SAMPLE WORKOUTS — the "Try 3 workouts free" form on the homepage
--
-- A visitor enters their name + email and instantly gets three real
-- workouts: Monday, Wednesday and Friday of Week 1 of the 8-Week Phenom
-- Regime. Their email is saved as a lead so you can follow up; it shows
-- in the back office (Clients → Free sample).
--
-- The rest of the program stays locked: the function only ever returns
-- those three days, never the full program_content row.
-- ═══════════════════════════════════════════════════════════════

create table if not exists free_sample_requests (
  email text primary key,               -- stored lowercase
  full_name text,
  request_count int not null default 1,
  created_at timestamptz default now(),
  last_requested_at timestamptz default now()
);

alter table free_sample_requests enable row level security;

-- No one reads or writes this table directly from the browser. Visitors
-- go through get_free_sample() below; admins read it through
-- admin_list_sample_leads().
drop policy if exists "Admins can view free sample leads" on free_sample_requests;
create policy "Admins can view free sample leads"
  on free_sample_requests for select
  using (is_admin());

create or replace function public.get_free_sample(visitor_email text, visitor_name text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_email text := lower(trim(coalesce(visitor_email, '')));
  clean_name text := left(trim(coalesce(visitor_name, '')), 80);
  sample_program text := 'phenom-regime-8wk';
  sample_days text[] := array['Monday', 'Wednesday', 'Friday'];
  week_one jsonb;
  picked jsonb;
  prog record;
  existing record;
begin
  if clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' or length(clean_email) > 200 then
    raise exception 'Please enter a valid email.';
  end if;

  -- Light abuse limit: the same email can ask again (lost the page, new
  -- phone), but not hammer the form.
  select * into existing from free_sample_requests where email = clean_email;
  if found and existing.last_requested_at > now() - interval '10 seconds' then
    raise exception 'Hang on a second and try again.';
  end if;

  insert into free_sample_requests (email, full_name)
  values (clean_email, nullif(clean_name, ''))
  on conflict (email) do update
    set request_count = free_sample_requests.request_count + 1,
        last_requested_at = now(),
        full_name = coalesce(nullif(excluded.full_name, ''), free_sample_requests.full_name);

  select id, name, weeks, price_cents into prog from programs where id = sample_program;

  select pc.content -> 0 into week_one
  from program_content pc
  where pc.program_id = sample_program and pc.user_id is null;

  if week_one is null then
    raise exception 'The sample isn''t available right now. Please try again later.';
  end if;

  select coalesce(jsonb_agg(d order by array_position(sample_days, d ->> 'day')), '[]'::jsonb)
  into picked
  from jsonb_array_elements(week_one -> 'days') d
  where d ->> 'day' = any(sample_days);

  return json_build_object(
    'program_id', prog.id,
    'program_name', prog.name,
    'weeks', prog.weeks,
    'price_cents', prog.price_cents,
    'focus', week_one ->> 'focus',
    'days', picked
  );
end;
$$;

revoke execute on function public.get_free_sample(text, text) from public;
grant execute on function public.get_free_sample(text, text) to anon, authenticated;


-- Back office list of everyone who grabbed the free sample, and whether
-- they've bought anything since (matched by email).
create or replace function public.admin_list_sample_leads()
returns table (
  email text,
  full_name text,
  requested_at timestamptz,
  request_count int,
  bought boolean,
  bought_program text
)
language plpgsql
security definer
set search_path = public
stable
as $$
begin
  if not is_admin() then
    return;
  end if;

  return query
    select f.email, f.full_name, f.created_at, f.request_count,
      (bp.program_name is not null),
      bp.program_name
    from free_sample_requests f
    left join lateral (
      select pr.name::text as program_name
      from auth.users u
      join purchases p on p.user_id = u.id
      join programs pr on pr.id = p.program_id
      where lower(u.email) = f.email
      union all
      select pr.name::text
      from pending_access pa join programs pr on pr.id = pa.program_id
      where lower(pa.email) = f.email
      limit 1
    ) bp on true
    order by f.created_at desc;
end;
$$;

revoke execute on function public.admin_list_sample_leads() from public, anon;
grant execute on function public.admin_list_sample_leads() to authenticated;


-- ── PRICE CHANGE (Dec 2026): 8-Week Phenom Regime is now $127 ──
-- Keeps the back office numbers and the free sample's buy button in step
-- with the new Stripe price (price_1Uk1abLtpKp44PVSSutWmVln).
update programs set price_cents = 12700 where id = 'phenom-regime-8wk';
