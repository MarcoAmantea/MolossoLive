-- Only the current session may request deletion. No client-side account removal.
create table public.account_deletion_requests (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now()
);
alter table public.account_deletion_requests enable row level security;
revoke all on public.account_deletion_requests from public, anon, authenticated;
grant select, insert(owner_id) on public.account_deletion_requests to authenticated;
create policy read_own_deletion_request on public.account_deletion_requests
  for select to authenticated using (owner_id = (select auth.uid()));
create policy request_own_deletion on public.account_deletion_requests
  for insert to authenticated with check (owner_id = (select auth.uid()));
