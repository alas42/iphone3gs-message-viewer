<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'

const chats = ref([])
const selectedChat = ref(null)
const messages = ref([])
const search = ref('')
const loadingChats = ref(true)
const loadingMessages = ref(false)
const error = ref(null)
const messagesEl = ref(null)

const filteredChats = computed(() => {
  const query = search.value.trim().toLowerCase()
  if (!query) return chats.value
  return chats.value.filter(
    (chat) =>
      chat.name.toLowerCase().includes(query) ||
      chat.identifier.toLowerCase().includes(query) ||
      chat.handles.some((handle) => handle.toLowerCase().includes(query)),
  )
})

function formatListDate(ms) {
  if (!ms) return ''
  const date = new Date(ms)
  const now = new Date()
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }
  const sameYear = date.getFullYear() === now.getFullYear()
  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  })
}

function formatTime(ms) {
  if (!ms) return ''
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function formatDay(ms) {
  if (!ms) return ''
  return new Date(ms).toLocaleDateString([], {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

function showDayDivider(index) {
  if (index === 0) return true
  const current = messages.value[index]
  const previous = messages.value[index - 1]
  if (!current.date || !previous.date) return false
  return new Date(current.date).toDateString() !== new Date(previous.date).toDateString()
}

function initials(name) {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts.at(-1)[0]}`.toUpperCase()
}

async function loadChats() {
  loadingChats.value = true
  error.value = null
  try {
    const response = await fetch('/api/chats')
    if (!response.ok) throw new Error(`Failed to load conversations (${response.status})`)
    const data = await response.json()
    chats.value = data.chats
  } catch (err) {
    error.value = err.message
  } finally {
    loadingChats.value = false
  }
}

async function openChat(chat) {
  selectedChat.value = chat
  loadingMessages.value = true
  error.value = null
  messages.value = []
  try {
    const results = await Promise.all(
      chat.chatIds.map(async (chatId) => {
        const response = await fetch(`/api/chats/${chatId}/messages`)
        if (!response.ok) throw new Error(`Failed to load messages (${response.status})`)
        const data = await response.json()
        return data.messages
      }),
    )
    messages.value = results
      .flat()
      .sort((a, b) => (a.date ?? 0) - (b.date ?? 0) || a.id - b.id)
    await nextTick()
    if (messagesEl.value) {
      messagesEl.value.scrollTop = messagesEl.value.scrollHeight
    }
  } catch (err) {
    error.value = err.message
  } finally {
    loadingMessages.value = false
  }
}

function backToChats() {
  selectedChat.value = null
  messages.value = []
  error.value = null
}

onMounted(loadChats)
</script>

<template>
  <main class="app">
    <section v-if="!selectedChat" class="contacts-screen">
      <header class="contacts-header">
        <div>
          <p class="eyebrow">Local archive</p>
          <h1>Messages</h1>
        </div>
        <span v-if="!loadingChats && !error" class="count">
          {{ chats.length }} conversation{{ chats.length === 1 ? '' : 's' }}
        </span>
      </header>

      <div v-if="!loadingChats && !error" class="search-wrap">
        <input
          v-model="search"
          type="search"
          placeholder="Search contacts or numbers"
          aria-label="Search contacts"
        />
      </div>

      <p v-if="loadingChats" class="state">Loading conversations…</p>
      <p v-else-if="error" class="state error">{{ error }}</p>

      <template v-else>
        <ul v-if="filteredChats.length" class="chat-list">
          <li v-for="chat in filteredChats" :key="chat.key">
            <button class="chat-row" type="button" @click="openChat(chat)">
              <span class="avatar" aria-hidden="true">{{ initials(chat.name) }}</span>
              <span class="chat-meta">
                <span class="chat-name">{{ chat.name }}</span>
                <span class="chat-sub">
                  <template v-if="chat.hasContactName">{{ chat.identifier }}</template>
                  <template v-else>No matching contact</template>
                </span>
              </span>
              <span class="chat-side">
                <span class="chat-date">{{ formatListDate(chat.lastDate) }}</span>
                <span v-if="chat.services.length" class="badges">
                  <span v-for="service in chat.services" :key="service" class="badge">
                    {{ service }}
                  </span>
                </span>
              </span>
            </button>
          </li>
        </ul>
        <p v-else-if="search" class="state">No conversations match “{{ search }}”.</p>
        <p v-else class="state">No conversations found in the archive.</p>
      </template>
    </section>

    <section v-else class="conversation-screen">
      <header class="conversation-header">
        <button class="back-button" type="button" aria-label="Back to contacts" @click="backToChats">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path
              d="M15 5l-7 7 7 7"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <span class="avatar small" aria-hidden="true">{{ initials(selectedChat.name) }}</span>
        <div class="conversation-title">
          <h2>{{ selectedChat.name }}</h2>
          <p>
            {{ selectedChat.identifier }}
            <span v-if="selectedChat.services.length">
              · {{ selectedChat.services.join(' + ') }}
            </span>
          </p>
        </div>
      </header>

      <div ref="messagesEl" class="messages-scroll">
        <p v-if="loadingMessages" class="state">Loading messages…</p>
        <p v-else-if="error" class="state error">{{ error }}</p>
        <p v-else-if="!messages.length" class="state">No messages in this conversation.</p>

        <div v-else class="messages">
          <template v-for="(message, index) in messages" :key="message.id">
            <div v-if="showDayDivider(index)" class="day-divider">
              <span>{{ formatDay(message.date) }}</span>
            </div>
            <article
              class="message-row"
              :class="{ outgoing: message.isFromMe, incoming: !message.isFromMe }"
            >
              <div class="bubble">
                <p v-if="message.subject" class="subject">{{ message.subject }}</p>
                <p v-if="message.text" class="text">{{ message.text }}</p>
                <p v-else-if="!message.attachments.length" class="text muted">(empty message)</p>

                <div v-if="message.attachments.length" class="attachments">
                  <template v-for="attachment in message.attachments" :key="attachment.id">
                    <a
                      v-if="attachment.isImage"
                      class="attachment image"
                      :href="attachment.url"
                      target="_blank"
                      rel="noreferrer"
                    >
                      <img :src="attachment.url" :alt="attachment.filename" loading="lazy" />
                    </a>
                    <a
                      v-else
                      class="attachment file"
                      :href="attachment.url"
                      target="_blank"
                      rel="noreferrer"
                    >
                      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                        <path
                          d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm0 2l4 4h-4z"
                          fill="currentColor"
                        />
                      </svg>
                      <span>{{ attachment.filename }}</span>
                    </a>
                  </template>
                </div>

                <time class="timestamp" :datetime="message.date ? new Date(message.date).toISOString() : undefined">
                  {{ formatTime(message.date) }}<template v-if="selectedChat.services.length > 1 && message.service"> · {{ message.service }}</template>
                </time>
              </div>
            </article>
          </template>
        </div>
      </div>
    </section>
  </main>
</template>
