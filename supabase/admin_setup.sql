-- Promote an existing Supabase Auth user to Admin and attach a Login ID.
-- Only raw_app_meta_data is trusted by the backend for roles (never user_metadata).
-- Replace the placeholders below before running in Supabase SQL Editor.

update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object(
  'role', 'Admin',
  'login_id', 'admin',
  'display_name', 'Admin'
)
where email = 'REPLACE_WITH_ADMIN_EMAIL@example.com';

-- Verify the role and login_id assignment:
-- select id, email, raw_app_meta_data->>'login_id' as login_id, raw_app_meta_data->>'role' as role
-- from auth.users
-- where email = 'REPLACE_WITH_ADMIN_EMAIL@example.com';
