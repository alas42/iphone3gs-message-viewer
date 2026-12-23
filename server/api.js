import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const APPLE_EPOCH_OFFSET_SECONDS = 978307200

const smsDir = path.resolve(process.env.SMS_DATA_DIR || '3gs_recovered_sms')
const contactsDir = path.resolve(process.env.CONTACTS_DATA_DIR || '3gs_recovered_contacts')
const smsDbPath = path.join(smsDir, 'sms.db')

let smsDb

function getSmsDb() {
  if (!smsDb) {
    if (!fs.existsSync(smsDbPath)) {
      throw new Error(`SMS database not found at ${smsDbPath}`)
    }
    smsDb = new DatabaseSync(smsDbPath, { readOnly: true })
  }
  return smsDb
}

function tableExists(db, name) {
  return Boolean(
    db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name),
  )
}

function tableColumns(db, table) {
  return db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map((column) => column.name)
}

function normalizeKeys(value) {
  if (value == null) return []
  const raw = String(value).trim().toLowerCase()
  if (!raw) return []
  const digits = raw.replace(/\D/g, '')
  const keys = new Set()
  if (digits) {
    keys.add(digits)
    if (digits.length >= 9) {
      keys.add(digits.slice(-9))
      if (digits.startsWith('33') && digits.length >= 11) {
        keys.add(`0${digits.slice(-9)}`)
      } else if (digits.startsWith('0') && digits.length >= 10) {
        keys.add(`33${digits.slice(1)}`)
      }
    }
  }
  if (raw.includes('@') || !digits) keys.add(raw)
  return [...keys]
}

function canonicalHandle(value) {
  if (value == null) return ''
  const raw = String(value).trim().toLowerCase()
  if (!raw) return ''
  const digits = raw.replace(/\D/g, '')
  if (!digits) return raw
  return digits.length >= 9 ? digits.slice(-9) : digits
}

function findAddressBookFile(dir) {
  if (!fs.existsSync(dir)) return null
  const stack = [dir]
  while (stack.length) {
    const current = stack.pop()
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) {
        stack.push(full)
      } else if (/^AddressBook\.sqlitedb$/i.test(entry.name)) {
        return full
      }
    }
  }
  return null
}

function loadContacts() {
  const byKey = new Map()
  const file = findAddressBookFile(contactsDir)
  if (!file) return { byKey, available: false }

  let db
  try {
    db = new DatabaseSync(file, { readOnly: true })
    if (!tableExists(db, 'ABPerson') || !tableExists(db, 'ABMultiValue')) {
      return { byKey, available: false }
    }

    const personColumns = tableColumns(db, 'ABPerson')
    const multiColumns = tableColumns(db, 'ABMultiValue')
    const pick = (columns, candidates) => {
      for (const candidate of candidates) {
        const found = columns.find((column) => column.toLowerCase() === candidate)
        if (found) return found
      }
      return null
    }

    const firstCol = pick(personColumns, ['first', 'firstname'])
    const lastCol = pick(personColumns, ['last', 'lastname'])
    const orgCol = pick(personColumns, ['organization', 'company'])
    const recordCol = pick(multiColumns, ['record_id'])
    const valueCol = pick(multiColumns, ['value'])
    if (!recordCol || !valueCol) return { byKey, available: false }

    const nameParts = [firstCol, lastCol, orgCol].filter(Boolean)
    const selectName = nameParts.length
      ? nameParts.map((col) => `"${col}"`).join(', ')
      : "''"
    const people = db
      .prepare(`SELECT ROWID AS id, ${selectName} FROM ABPerson`)
      .all()

    const names = new Map()
    for (const person of people) {
      const name = [person[firstCol], person[lastCol]]
        .filter((part) => part != null && String(part).trim())
        .map((part) => String(part).trim())
        .join(' ')
      const fallback = person[orgCol] ? String(person[orgCol]).trim() : ''
      const display = name || fallback
      if (display) names.set(person.id, display)
    }

    const values = db
      .prepare(`SELECT "${recordCol}" AS record_id, "${valueCol}" AS value FROM ABMultiValue`)
      .all()
    for (const row of values) {
      const display = names.get(row.record_id)
      if (!display) continue
      for (const key of normalizeKeys(row.value)) {
        if (!byKey.has(key)) byKey.set(key, { id: row.record_id, name: display })
      }
    }
    return { byKey, available: true }
  } catch {
    return { byKey, available: false }
  } finally {
    try {
      db?.close()
    } catch {
      // ignore
    }
  }
}

let contactsCache

function getContacts() {
  if (!contactsCache) contactsCache = loadContacts()
  return contactsCache
}

function resolveContact(...values) {
  const { byKey } = getContacts()
  for (const value of values) {
    for (const key of normalizeKeys(value)) {
      if (byKey.has(key)) return byKey.get(key)
    }
  }
  return null
}

function toUnixMs(appleSeconds) {
  if (appleSeconds == null) return null
  return (Number(appleSeconds) + APPLE_EPOCH_OFFSET_SECONDS) * 1000
}

function listChats() {
  const db = getSmsDb()
  const rows = db
    .prepare(
      `SELECT c.ROWID AS id,
              c.chat_identifier AS identifier,
              c.service_name AS service,
              GROUP_CONCAT(DISTINCT h.id) AS handles,
              MAX(m.date) AS last_date
       FROM chat c
       LEFT JOIN chat_message_join cmj ON cmj.chat_id = c.ROWID
       LEFT JOIN message m ON m.ROWID = cmj.message_id
       LEFT JOIN chat_handle_join chj ON chj.chat_id = c.ROWID
       LEFT JOIN handle h ON h.ROWID = chj.handle_id
       GROUP BY c.ROWID
       ORDER BY last_date DESC`,
    )
    .all()

  const grouped = new Map()
  for (const row of rows) {
    const handles = row.handles
      ? String(row.handles)
          .split(',')
          .map((handle) => handle.trim())
          .filter(Boolean)
      : []
    const identifier = row.identifier || handles[0] || 'Unknown'
    const contact = handles.length <= 1 ? resolveContact(identifier, ...handles) : null
    const service = row.service || null

    let key
    if (contact) {
      key = `contact:${contact.id}`
    } else if (handles.length > 1) {
      const handleKeys = [...new Set(handles.map(canonicalHandle).filter(Boolean))].sort()
      key = `handles:${handleKeys.join(',')}`
    } else {
      key = `handle:${canonicalHandle(identifier) || 'unknown'}`
    }

    let group = grouped.get(key)
    if (!group) {
      group = {
        key,
        chatIds: [],
        identifiers: [],
        handles: [],
        services: [],
        name: contact?.name || identifier,
        hasContactName: Boolean(contact),
        lastDate: null,
      }
      grouped.set(key, group)
    }

    group.chatIds.push(row.id)
    if (!group.identifiers.includes(identifier)) group.identifiers.push(identifier)
    for (const handle of handles) {
      if (!group.handles.includes(handle)) group.handles.push(handle)
    }
    if (service && !group.services.includes(service)) group.services.push(service)
    if (!group.hasContactName && contact) {
      group.name = contact.name
      group.hasContactName = true
    }
    const lastDate = toUnixMs(row.last_date)
    if (lastDate != null && (group.lastDate == null || lastDate > group.lastDate)) {
      group.lastDate = lastDate
    }
    group.chatIds.sort((a, b) => a - b)
  }

  return [...grouped.values()]
    .map((group) => ({
      ...group,
      identifier: group.identifiers.join(' · '),
      services: [...group.services].sort((a, b) => a.localeCompare(b)),
      service: [...group.services].sort((a, b) => a.localeCompare(b)).join(' + ') || null,
    }))
    .sort((a, b) => (b.lastDate ?? -Infinity) - (a.lastDate ?? -Infinity))
}

function listMessages(chatId) {
  const db = getSmsDb()
  const messageSelect = `SELECT m.ROWID AS id,
              m.guid,
              m.text,
              m.subject,
              m.date,
              m.is_from_me,
              m.service,
              h.id AS handle`

  let messages = db
    .prepare(
      `${messageSelect}
       FROM chat_message_join cmj
       JOIN message m ON m.ROWID = cmj.message_id
       LEFT JOIN handle h ON h.ROWID = m.handle_id
       WHERE cmj.chat_id = ?
       ORDER BY m.date ASC, m.ROWID ASC`,
    )
    .all(chatId)

  if (!messages.length) {
    const handleRows = db
      .prepare(
        `SELECT h.id AS handle
         FROM chat_handle_join chj
         JOIN handle h ON h.ROWID = chj.handle_id
         WHERE chj.chat_id = ?`,
      )
      .all(chatId)
    const chatRow = db
      .prepare('SELECT chat_identifier FROM chat WHERE ROWID = ?')
      .get(chatId)
    const handles = [
      ...new Set([...handleRows.map((row) => row.handle), chatRow?.chat_identifier].filter(Boolean)),
    ]
    if (handles.length) {
      const placeholders = handles.map(() => '?').join(', ')
      messages = db
        .prepare(
          `${messageSelect}
           FROM message m
           JOIN handle h ON h.ROWID = m.handle_id
           WHERE h.id IN (${placeholders})
           ORDER BY m.date ASC, m.ROWID ASC`,
        )
        .all(...handles)
    }
  }

  const attachmentTable = ['message_attachment_join', 'message_attachments'].find((name) =>
    tableExists(db, name),
  )
  const attachmentsByMessage = new Map()
  if (attachmentTable && tableExists(db, 'attachment') && messages.length) {
    const messageIds = messages.map((message) => message.id)
    for (let index = 0; index < messageIds.length; index += 400) {
      const chunk = messageIds.slice(index, index + 400)
      const placeholders = chunk.map(() => '?').join(', ')
      const attachmentRows = db
        .prepare(
          `SELECT j.message_id,
                  a.ROWID AS id,
                  a.mime_type,
                  a.filename
           FROM ${attachmentTable} j
           JOIN attachment a ON a.ROWID = j.attachment_id
           WHERE j.message_id IN (${placeholders})`,
        )
        .all(...chunk)
      for (const attachment of attachmentRows) {
        const mime = attachment.mime_type || 'application/octet-stream'
        const filename = attachment.filename ? path.basename(attachment.filename) : 'attachment'
        const list = attachmentsByMessage.get(attachment.message_id) || []
        list.push({
          id: attachment.id,
          filename,
          mimeType: mime,
          isImage: mime.startsWith('image/'),
          url: `/api/attachment?id=${attachment.id}`,
        })
        attachmentsByMessage.set(attachment.message_id, list)
      }
    }
  }

  return messages.map((message) => ({
    id: message.id,
    guid: message.guid,
    text: message.text || '',
    subject: message.subject || null,
    date: toUnixMs(message.date),
    isFromMe: Boolean(message.is_from_me),
    service: message.service || null,
    handle: message.handle || null,
    attachments: attachmentsByMessage.get(message.id) || [],
  }))
}

function resolveAttachmentPath(filename) {
  if (!filename) return null
  const marker = '/Attachments/'
  const index = filename.indexOf(marker)
  const relative = index >= 0 ? filename.slice(index + marker.length) : path.basename(filename)
  const attachmentsRoot = path.join(smsDir, 'Attachments')
  const resolved = path.resolve(attachmentsRoot, relative)
  if (resolved !== attachmentsRoot && !resolved.startsWith(attachmentsRoot + path.sep)) {
    return null
  }
  return resolved
}

function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(payload))
}

export function localDataApi() {
  return {
    name: 'local-data-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next()
        const url = new URL(req.url, 'http://localhost')
        const pathname = url.pathname

        try {
          if (pathname === '/api/chats') {
            return sendJson(res, 200, { chats: listChats() })
          }

          const messagesMatch = pathname.match(/^\/api\/chats\/(\d+)\/messages$/)
          if (messagesMatch) {
            return sendJson(res, 200, {
              messages: listMessages(Number(messagesMatch[1])),
            })
          }

          if (pathname === '/api/attachment') {
            const id = Number(url.searchParams.get('id'))
            if (!Number.isInteger(id)) {
              res.statusCode = 400
              return res.end('Invalid attachment id')
            }
            const db = getSmsDb()
            const row = db
              .prepare('SELECT filename, mime_type FROM attachment WHERE ROWID = ?')
              .get(id)
            const filePath = resolveAttachmentPath(row?.filename)
            if (!filePath || !fs.existsSync(filePath)) {
              res.statusCode = 404
              return res.end('Attachment not found')
            }
            res.statusCode = 200
            res.setHeader('Content-Type', row.mime_type || 'application/octet-stream')
            res.setHeader('Cache-Control', 'private, max-age=3600')
            fs.createReadStream(filePath).pipe(res)
            return
          }

          return sendJson(res, 404, { error: 'Not found' })
        } catch (error) {
          console.error('[local-data-api]', error.message)
          return sendJson(res, 500, { error: error.message })
        }
      })
    },
  }
}
