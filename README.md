# iphone3gs-message-viewer

A local viewer for recovered iPhone 3GS SMS conversations.
Shows the conversations in a user friendly UI.
Merges SMS with iMessages.
Two screens.
One to select the conversation.
One that shows the conversation starting with the last messages exchanged. 
Scroll up to read previous messages.

## AI

Coded entirely with Opencode, Model: Deepseek V4.1 Flash 1214 (Free)

## Setup

Place the recovered files as extracted in:

- `3gs_recovered_sms/` (including `sms.db` and `Attachments/`)
- `3gs_recovered_contacts/` (including `AddressBook.sqlitedb`)

These folders and their contents are git-ignored and never committed.

## Init

Do a `/init` to take in [AGENTS.md](./AGENTS.md) if you use Opencode.

## Run

```sh
source "$HOME/.nvm/nvm.sh"
yarn install
yarn dev
```

Open the local URL printed by Vite. The dev server reads the local databases directly; use Yarn (not npm).
