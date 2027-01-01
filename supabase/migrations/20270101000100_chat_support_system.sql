-- ChatSpace support inbox
-- Adds a separate support-ticket system without changing existing chat data.
create table if not exists public.chat_support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null check (char_length(btrim(subject)) between 3 and 120),
  category text not null default 'general'
    check (category in ('general','technical','account','security','privacy','feedback')),
  status text not null default 'open'
    check (status in ('open','in_progress','resolved','closed')),
  created_at timestamptz not null default now()
);

create table if not exists public.chat_support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.chat_support_tickets(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists chat_support_tickets_user_created_idx
  on public.chat_support_tickets (user_id, created_at desc);
create index if not exists chat_support_tickets_status_created_idx
  on public.chat_support_tickets (status, created_at desc);
create index if not exists chat_support_messages_ticket_created_idx
  on public.chat_support_messages (ticket_id, created_at asc);

alter table public.chat_support_tickets enable row level security;
alter table public.chat_support_messages enable row level security;

grant select, insert, update on public.chat_support_tickets to authenticated;
grant select, insert on public.chat_support_messages to authenticated;

drop policy if exists "Users read own tickets and owner reads all" on public.chat_support_tickets;
create policy "Users read own tickets and owner reads all"
  on public.chat_support_tickets for select to authenticated
  using (user_id = (select auth.uid()) or private.is_chatspace_owner());

drop policy if exists "Users create their own support tickets" on public.chat_support_tickets;
create policy "Users create their own support tickets"
  on public.chat_support_tickets for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Only owner updates support ticket status" on public.chat_support_tickets;
create policy "Only owner updates support ticket status"
  on public.chat_support_tickets for update to authenticated
  using (private.is_chatspace_owner())
  with check (private.is_chatspace_owner());

drop policy if exists "Ticket participants read support messages" on public.chat_support_messages;
create policy "Ticket participants read support messages"
  on public.chat_support_messages for select to authenticated
  using (
    private.is_chatspace_owner()
    or exists (
      select 1 from public.chat_support_tickets t
      where t.id = ticket_id and t.user_id = (select auth.uid())
    )
  );

drop policy if exists "Ticket participants send support messages" on public.chat_support_messages;
create policy "Ticket participants send support messages"
  on public.chat_support_messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and (
      private.is_chatspace_owner()
      or exists (
        select 1 from public.chat_support_tickets t
        where t.id = ticket_id
          and t.user_id = (select auth.uid())
          and t.status not in ('resolved','closed')
      )
    )
  );
