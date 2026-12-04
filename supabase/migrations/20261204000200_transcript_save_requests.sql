-- Earlier transcripts and direct database inserts can omit the request identifier.
alter table public.transcripts add column client_request_id uuid;
create unique index transcripts_owner_request_idx
  on public.transcripts (owner_id, client_request_id) where client_request_id is not null;
grant insert (client_request_id) on public.transcripts to authenticated;
