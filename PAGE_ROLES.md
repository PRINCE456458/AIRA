# Shared content pages

AIRA's SQL users model links many users to one role through `users.role_id → roles.id`. The schema migration runs when the database initializes. New and existing users default to viewer. Re-running the migration preserves assignments.

| Page permission | Viewer | Editor | Admin |
| --- | --- | --- | --- |
| Read shared pages | Yes | Yes | Yes |
| Create and edit any shared page | No | Yes | Yes |
| Delete shared pages | No | No | Yes |
| Assign page roles to others | No | No | Yes |

The Google-verified account configured by ADMIN_EMAIL always has effective admin access. It can assign the first content admin. If no owner is configured, use the existing Google owner setup first. Role changes apply on the next request. Users cannot change their own role or the owner's role.

These permissions apply to shared content in `content_pages`. They do not grant access to other users' private data, team membership, platform diagnostics or feedback. Static website pages are unchanged.

## API

Use the existing AIRA login session. Send JSON with same-origin write requests. Signed-out requests return 401 and denied actions return 403.

- GET /api/me returns the effective role and pagePermissions. The existing admin flag still identifies the platform owner.
- GET /api/pages lists pages. GET /api/pages/42 reads one page.
- POST /api/pages accepts `{"title":"Welcome","body":"Page text"}`.
- PATCH /api/pages/42 accepts title, body or both. Render them as plain text.
- DELETE /api/pages/42 deletes one page.
- PUT /api/users/7/role accepts `{"role":"editor"}`. Replace 7 with the target user's ID.

Run `python -m unittest test_page_access` for SQLite and handler tests.
