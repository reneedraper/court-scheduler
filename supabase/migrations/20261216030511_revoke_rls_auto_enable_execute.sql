-- Hand-written: Supabase creates public.rls_auto_enable(), the event
-- trigger function that turns on RLS for every new table in public. It is
-- SECURITY DEFINER and executable by anon and authenticated, so the Data
-- API lists it at /rest/v1/rpc/rls_auto_enable. Postgres refuses to call
-- an event_trigger function directly, so this only clears the advisor
-- warning; the event trigger keeps firing, since EXECUTE isn't checked
-- when a trigger fires. Skipped where the function doesn't exist (e.g.
-- the local stack).
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end
$$;
