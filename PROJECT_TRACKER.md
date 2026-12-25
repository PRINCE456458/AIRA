# Project tracker

One user owns many projects. A project contains many team tasks, and a task contains many comments. Personal reminders use the separate tasks table.

| Table | Fields | Relationships |
| --- | --- | --- |
| projects | id, name, status, due_date, instructions, created, updated | user_id is the owner in users |
| team_tasks | id, title, description, priority, status, due_date, created, updated | project_id links to projects, assigned_to links to users, created_by records the creator |
| task_comments | id, text, created, updated | task_id links to team_tasks and author_id links to users |

Dates use YYYY-MM-DD or null. The created and updated timestamps use Unix seconds. The comment timestamp is its created value. Removing a task removes its comments. Removing a project removes its tasks and their comments. Account removal unassigns tasks and anonymizes comments on other people's projects.

The existing startup migration adds the new fields without rebuilding populated tables. Fresh installations use foreign keys. Triggers also check new references and implement cleanup on legacy installations. Existing projects default to Active. Existing task descriptions default to empty text.

## API

- POST /api/projects and PATCH /api/projects/{id} accept status and due_date. Status can be Active, On hold, Completed or Archived.
- POST /api/team/projects/{id}/tasks and PATCH /api/team/tasks/{id} accept title, description, assigned_to, priority, status and due_date. Priority can be Low, Medium or High. Status can be Backlog, In progress or Completed. Assignees must belong to the project.
- GET and POST /api/team/tasks/{id}/comments read and add comments. POST takes a JSON object with a text field. The server sets the author from the signed-in user.
- PATCH and DELETE /api/team/tasks/{id}/comments/{comment_id} edit and remove comments. Only authors can edit. Project owners can also remove comments.

Project membership controls access independently of shared content page roles. Run python -m unittest test_tracker for SQLite and handler tests.
