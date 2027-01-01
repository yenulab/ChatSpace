-- ChatSpace Web Push subscriptions
-- Adds per-user browser push endpoints without changing existing chat data.
create table if not exists public.chat_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null check (jsonb_typeof(subscription) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chat_push_subscriptions_user_id_idx
  on public.chat_push_subscriptions(user_id);

alter table public.chat_push_subscriptions enable row level security;

drop policy if exists "Users can read their own push subscriptions" on public.chat_push_subscriptions;
create policy "Users can read their own push subscriptions"
  on public.chat_push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users can add their own push subscriptions" on public.chat_push_subscriptions;
create policy "Users can add their own push subscriptions"
  on public.chat_push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can update their own push subscriptions" on public.chat_push_subscriptions;
create policy "Users can update their own push subscriptions"
  on public.chat_push_subscriptions for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users can delete their own push subscriptions" on public.chat_push_subscriptions;
create policy "Users can delete their own push subscriptions"
  on public.chat_push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.chat_push_subscriptions to authenticated;

create or replace function public.set_chat_push_subscription_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists chat_push_subscriptions_updated_at on public.chat_push_subscriptions;
create trigger chat_push_subscriptions_updated_at
before update on public.chat_push_subscriptions
for each row execute function public.set_chat_push_subscription_updated_at();
