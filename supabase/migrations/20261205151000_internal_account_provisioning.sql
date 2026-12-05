-- Auth users and membership are separate. The trusted provisioning functions
-- create their own scoped membership after a successful administrative request.
begin;

drop trigger if exists on_auth_user_created on auth.users;
revoke insert, delete on public.profiles from public, anon, authenticated;
-- UPDATE privileges are additive: remove the table grant before allowlisting
-- profile presentation fields. Existing RLS and the photo-only guard still apply.
revoke update on public.profiles from public, anon, authenticated;
grant update (full_name, given_names, surnames, city, photo_path, birth_date, legacy_id)
 on public.profiles to authenticated;

commit;
