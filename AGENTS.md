# iphone3gs-message-viewer

## Data handling (strict)
- Never inspect, query, list schema, or print contents of the databases in `3gs_recovered_contacts/` or `3gs_recovered_sms/` (no `sqlite3`, file reads, or schema dumps), and never expose personal data.
- `.gitignore` excludes both data folders plus `node_modules/` and `dist/`; never commit recovered data (repo is public).
- When schema or field meanings are needed, ask the user for column names and semantics. Schema notes supplied by user live in `sms.md` (SMS) and `AddressBook.md` (contacts: `ABPerson` columns `First`, `Last`, `ExternalUUID`).

## Toolchain
- Node 26 via nvm, Yarn 1.x via corepack; **use Yarn, never `npm`**.
- Node/Yarn are not on the default non-interactive PATH. Load nvm first: `source "$HOME/.nvm/nvm.sh"`.
- Commands: `yarn dev`, `yarn build`, `yarn preview`.

## Architecture
- Vue 3 SPA, no backend in production. `src/App.vue` holds both screens (chat picker + conversation); `src/style.css` holds all styling.
- `server/api.js` is a Vite dev-server middleware plugin that reads the local databases read-only with Node's built-in `node:sqlite`:
  - `GET /api/chats` returns conversations grouped across services by AddressBook contact id (or normalized handle when unmatched); each item has `key`, `chatIds`, `services`, merged `lastDate`.
  - `GET /api/chats/:id/messages`, `GET /api/attachment?id=`.
  - `SMS_DATA_DIR` and `CONTACTS_DATA_DIR` env vars can override the local folders (useful for tests with fake DBs in `/tmp/opencode`; never point test tooling at real data).
- The frontend fetches every `chatId` for a grouped conversation, merges messages by date, and shows all services (e.g. `SMS + iMessage`) and per-message service when merged.
- SMS dates are Apple epoch seconds (`+ 978307200` for Unix seconds). `is_from_me` puts messages right/outgoing; others left/incoming. Messages load ascending and scroll to bottom.
- `message.handle_id` and `chat_handle_join.handle_id` reference `handle.ROWID`; `handle.id` is the phone/email string. Join on `handle.ROWID`, never `handle.id`.
- If a chat has no rows via `chat_message_join`, `/api/chats/:id/messages` falls back to querying `message` joined to `handle` for the chat's handles/`chat_identifier` (orphan messages).
- `3gs_recovered_sms/sms.db` tables (from `sms.md`): `attachment`, `chat`, `chat_handle_join`, `chat_message_join`, `handle`, `message`, `message_attachment_join` (also handles `message_attachments`); ignore `sequence`/`stat1`.
- Attachment filenames in DB start with `~/Library/SMS/Attachments/...`; actual files are under `3gs_recovered_sms/Attachments/...`.
- Contact loader reads `AddressBook.sqlitedb` using `ABPerson` (`First`, `Last`) and `ABMultiValue` (`record_id`, `value`) to map normalized phone digits to names; it falls back to raw handles when contacts can't be loaded or don't match.

## Conventions
- Confirm unresolved setup/architecture choices with the user rather than assuming; ask when requirements or data format are unclear.
- Verify changes with `yarn build`, and API changes against fake fixture DBs via env overrides—do not query the real databases.
