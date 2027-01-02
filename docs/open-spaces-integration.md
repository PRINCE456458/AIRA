# OpenSpaces-inspired AIRA workspace
Reference: https://github.com/Anil-matcha/open-spaces/tree/642974a195f9c17eed79394b031adcb6228ac095 (MIT, copyright 2026 Anil Matcha). The pinned README documents autosave, pages, messages, TipTap editing, and slash blocks; it also cautions that per-Space authorization is incomplete and WebSocket collaboration is not a finished editing system. No upstream code is copied or executed; AIRA retains its own Flask and authenticated Spaces implementation, instead of adopting the upstream Next/FastAPI/Postgres stack.
- Open several editor items within one Space, switch after autosave, and close a background tab without unmounting the active editor or losing its draft.
- Only existing current-Space item identities are tracked locally in memory. Changing spaces or losing authentication clears the open tab collection; archived/trash items are not openable via a tab.
- The document outline shows up to 250 headings from the rendered sanitized document, uses text nodes, and links to existing headings without generating new HTML.
- Accessible block controls include heading levels 1–4, paragraph, quote, lists, code, checklist, table and divider. Existing rich-text save/merge and all authorization checks remain authoritative.
- No database migration, new external provider, agent execution, or WebSocket/real-time collaborative editor is added.
