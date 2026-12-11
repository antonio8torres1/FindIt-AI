import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { createClient } from '@supabase/supabase-js'
import {
  audioReport,
  callApi,
  demoAccounts,
  demoTarget,
  loadDemoEnvironment,
  processReport,
  reportForm,
  signIn,
} from './demo-environment.mjs'

const testPhoto = 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKklEQVR4nGNI6SmnKWIYtWDUglELRi0YtWDUglELRi0YtWDUglELhooFAH5NnEySqmk6AAAAAElFTkSuQmCC'

async function waitFor(check, label, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  do {
    const result = await check()
    if (result) return result
    await delay(150)
  } while (Date.now() < deadline)
  throw new Error(`Tiempo agotado al comprobar ${label}.`)
}

function realtime(target, auth) {
  return createClient(target.supabaseUrl, target.publishableKey, { accessToken: async () => auth.accessToken })
}

async function subscribe(client, listeners) {
  const channel = client.channel(`smoke-${randomUUID()}`)
  for (const [table, callback] of Object.entries(listeners)) {
    channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table }, callback)
  }
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Realtime no confirmó la suscripción.')), 15_000)
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(timer)
        resolve()
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearTimeout(timer)
        reject(new Error(`La suscripción Realtime devolvió ${status}.`))
      }
    })
  })
}

function assertDenied(query, label) {
  return query.then(({ error, data }) => {
    assert.ok(error || (Array.isArray(data) && data.length === 0) || data === null, label)
  })
}

async function exerciseFlow(target, ana, diego, visitor, anaRt, visitorRt) {
  const anaNotifications = []
  const visitorEvents = []
  await Promise.all([
    subscribe(anaRt, { notifications: ({ new: item }) => anaNotifications.push(item) }),
    subscribe(visitorRt, {
      notifications: ({ new: item }) => visitorEvents.push(item),
      messages: ({ new: item }) => visitorEvents.push(item),
    }),
  ])

  await callApi(target, null, '/reports', { status: 401 })
  const run = randomUUID().split('-')[0].replace(/\d/g, 'x')
  const lost = audioReport('lost', `Audífonos inalámbricos negros ${run}`,
    'Audífonos inalámbricos negros grandes con diadema y estuche.')
  lost.privateVerification = 'Marca verde en el interior de la diadema.'
  await callApi(target, ana, '/reports', {
    method: 'POST', body: reportForm(lost), origin: 'https://demo.example.org', status: 403,
  })
  await callApi(target, ana, '/reports', {
    method: 'POST', status: 400,
    body: reportForm({ ...lost, photoConsent: true }, new Blob(['archivo de texto'], { type: 'image/png' })),
  })

  const lostRow = await callApi(target, ana, '/reports', {
    method: 'POST', body: reportForm(lost), status: 201,
  })
  assert.equal(lostRow.privateVerification, lost.privateVerification)

  const publicCard = await callApi(target, visitor, `/reports/${lostRow.id}`)
  assert.equal(publicCard.title, lost.title)
  assert.ok(!('privateVerification' in publicCard) && !('approximateLocation' in publicCard))
  await assertDenied(visitor.supabase.from('reports').select('title').eq('id', lostRow.id), 'BFF puede proyectar el reporte, PostgREST no')
  await assertDenied(visitor.supabase.from('report_analysis').select('report_id').eq('report_id', lostRow.id), 'Análisis interno')

  const found = audioReport('found', `Auriculares Bluetooth negros ${run}`,
    'Auriculares Bluetooth negros grandes con diadema y estuche.')
  found.photoConsent = true
  const photo = new Blob([Buffer.from(testPhoto, 'base64')], { type: 'image/png' })
  const foundRow = await callApi(target, diego, '/reports', {
    method: 'POST', body: reportForm(found, photo), status: 201,
  })
  const signed = await callApi(target, ana, `/reports/${foundRow.id}/image`, { status: 302 })
  assert.ok(signed.headers.get('Location'))
  const signedPath = new URL(signed.headers.get('Location'), target.supabaseUrl).pathname
  const objectPath = decodeURIComponent(signedPath.split('/report-images/')[1] || '')
  assert.ok(objectPath)
  await assertDenied(visitor.supabase.storage.from('report-images').download(objectPath), 'Descarga directa de Storage denegada')
  await Promise.all([processReport(target, ana, lostRow.id), processReport(target, diego, foundRow.id)])

  const { items: matches } = await callApi(target, diego, '/matches')
  const candidate = matches.find(({ ownReport, otherReport }) => ownReport.id === foundRow.id && otherReport.id === lostRow.id)
  assert.ok(candidate, 'Se detectó el par de reportes compatible')
  assert.ok(candidate.reasons.length > 0 && candidate.score >= 0.65 && candidate.score <= 1)
  await waitFor(() => anaNotifications.some((item) => item.entity_id === candidate.id && item.type === 'match_suggested'),
    'la alerta de Ana en Realtime')
  const { items: diegoNotifications } = await callApi(target, diego, '/notifications')
  assert.ok(diegoNotifications.some(({ entityId, type }) => entityId === candidate.id && type === 'match_suggested'))
  await callApi(target, visitor, `/matches/${candidate.id}`, { status: 404 })
  await assertDenied(visitor.supabase.from('matches').select('id').eq('id', candidate.id), 'Match privado en PostgREST')
  const blockedDecision = await visitor.supabase.rpc('decide_match', {
    p_actor_id: visitor.userId, p_match_id: candidate.id, p_decision: 'accepted',
  })
  assert.equal(blockedDecision.error?.code, '42501', 'RPC privilegiada denegada por permisos')

  const decision = { method: 'POST', body: { decision: 'accepted' } }
  const first = await callApi(target, ana, `/matches/${candidate.id}/decision`, decision)
  assert.equal(first.conversationId, null)
  const [connected, replayedDecision] = await Promise.all([
    callApi(target, diego, `/matches/${candidate.id}/decision`, decision),
    callApi(target, diego, `/matches/${candidate.id}/decision`, decision),
  ])
  assert.equal(connected.status, 'connected')
  const chatId = connected.conversationId
  assert.ok(chatId)
  assert.equal(replayedDecision.conversationId, chatId)
  await callApi(target, visitor, `/conversations/${chatId}/messages`, { status: 404 })
  await assertDenied(visitor.supabase.from('messages').select('id').eq('conversation_id', chatId), 'Mensajes privados en PostgREST')

  const body = { body: 'Podemos encontrarnos en la recepción del campus.', clientMessageId: randomUUID() }
  const messagePath = `/conversations/${chatId}/messages`
  const sent = await callApi(target, diego, messagePath, { method: 'POST', status: 201, body })
  const replay = await callApi(target, diego, messagePath, { method: 'POST', status: 201, body })
  assert.equal(replay.id, sent.id)
  const { items: messages } = await callApi(target, ana, messagePath)
  assert.equal(messages.filter(({ id }) => id === sent.id).length, 1)
  await waitFor(() => anaNotifications.some((item) => item.entity_id === chatId && item.type === 'message'),
    'la notificación del mensaje en Realtime')

  const confirm = { method: 'POST' }
  const firstConfirmation = await callApi(target, ana, `/matches/${candidate.id}/confirm`, confirm)
  assert.equal(firstConfirmation.status, 'connected')
  const [finalConfirmation, replayedConfirmation] = await Promise.all([
    callApi(target, diego, `/matches/${candidate.id}/confirm`, confirm),
    callApi(target, diego, `/matches/${candidate.id}/confirm`, confirm),
  ])
  assert.equal(finalConfirmation.status, 'resolved')
  assert.equal(replayedConfirmation.status, 'resolved')
  assert.equal(finalConfirmation.ownReport.status, 'recovered')
  assert.equal(finalConfirmation.otherReport.status, 'recovered')
  await callApi(target, ana, `/reports/${foundRow.id}/image`, { status: 404 })
  await waitFor(() => anaNotifications.some((item) => item.entity_id === candidate.id && item.type === 'recovered'),
    'la notificación de recuperación en Realtime')
  const { items: visitorNotifications } = await callApi(target, visitor, '/notifications')
  assert.ok(!visitorNotifications.some(({ entityId }) => [candidate.id, chatId].includes(entityId)))
  assert.ok(!visitorEvents.some((item) => item.entity_id === candidate.id || item.entity_id === chatId || item.conversation_id === chatId),
    'La tercera cuenta no recibió eventos del par por Realtime')
}

async function main() {
  loadDemoEnvironment()
  const target = demoTarget('ALLOW_DEMO_SMOKE')
  const accounts = demoAccounts()
  const [ana, diego, visitor] = await Promise.all([
    signIn(target, accounts.ana), signIn(target, accounts.diego), signIn(target, accounts.visitor),
  ])
  assert.equal(new Set([ana.userId, diego.userId, visitor.userId]).size, 3)
  const anonymous = createClient(target.supabaseUrl, target.publishableKey, { auth: { persistSession: false } })
  await assertDenied(anonymous.from('reports').select('id').limit(1), 'Reportes denegados para anon')

  const anaRt = realtime(target, ana)
  const visitorRt = realtime(target, visitor)
  try {
    await exerciseFlow(target, ana, diego, visitor, anaRt, visitorRt)
  } finally {
    await Promise.all([anaRt.removeAllChannels(), visitorRt.removeAllChannels()])
    anaRt.realtime.disconnect()
    visitorRt.realtime.disconnect()
  }
  console.log('Smoke aprobado. Sesiones A/B/C, foto privada, match, alertas Realtime, chat idempotente y recuperación.')
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
