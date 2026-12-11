import { randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { createServerClient } from '@supabase/ssr'

const accounts = {
  ana: { displayName: 'Ana Demo', email: 'findit-ana@demo.example.com' },
  diego: { displayName: 'Diego Demo', email: 'findit-diego@demo.example.com' },
  visitor: { displayName: 'Visitante Demo', email: 'findit-visitante@demo.example.com' },
}
const credentialsFile = '.env.demo.local'
export const fixtureTag = 'findit-demo-v1'

function loadOptionalEnv(file) {
  try {
    process.loadEnvFile(file)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

export function loadDemoEnvironment() {
  loadOptionalEnv('.env.local')
  loadOptionalEnv(credentialsFile)
}

function env(name) {
  const value = process.env[name]
  if (!value) throw new Error(`Falta ${name}. Consulta README.md.`)
  return value
}

function loopback(url) {
  return ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
}

export function demoTarget(permission) {
  if (process.env[permission] !== '1') {
    throw new Error(`Define ${permission}=1 en un entorno aislado de demostración.`)
  }

  const supabase = new URL(env('NEXT_PUBLIC_SUPABASE_URL'))
  const app = new URL(process.env.APP_ORIGIN || 'http://localhost:3000')
  if (!loopback(supabase)) {
    const ref = env('DEMO_SUPABASE_PROJECT_REF')
    if (!/^[a-z0-9]{20}$/.test(ref) || supabase.origin !== `https://${ref}.supabase.co`) {
      throw new Error('La URL de Supabase no corresponde al proyecto aislado de demo.')
    }
  }
  if (loopback(supabase) && !loopback(app)) {
    throw new Error('La aplicación remota requiere su propio proyecto Supabase aislado de demo.')
  }
  if (!loopback(app) && (app.protocol !== 'https:' || env('DEMO_APP_ORIGIN') !== app.origin)) {
    throw new Error('APP_ORIGIN debe coincidir con el origen HTTPS aislado de demo.')
  }

  return {
    appOrigin: app.origin,
    supabaseUrl: supabase.origin,
    publishableKey: env('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'),
  }
}

export function demoAccounts() {
  return Object.fromEntries(
    Object.entries(accounts).map(([role, account]) => [role, {
      ...account,
      email: process.env[`DEMO_${role.toUpperCase()}_EMAIL`] || account.email,
      password: env(`DEMO_${role.toUpperCase()}_PASSWORD`),
    }]),
  )
}

export async function initializeDemoPasswords() {
  const names = Object.keys(accounts).map((role) => `DEMO_${role.toUpperCase()}_PASSWORD`)
  const missing = names.filter((name) => !process.env[name])
  if (missing.length === 0) return

  const generated = missing.map((name) => `${name}=${randomBytes(24).toString('base64url')}`)
  try {
    await writeFile(credentialsFile, `${generated.join('\n')}\n`, { flag: 'wx', mode: 0o600 })
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  loadOptionalEnv(credentialsFile)
}

export async function signIn(target, account) {
  const jar = new Map()
  const supabase = createServerClient(target.supabaseUrl, target.publishableKey, {
    cookies: {
      getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
      setAll: (updated) => {
        for (const { name, value, options } of updated) {
          if (options?.maxAge === 0) jar.delete(name)
          else jar.set(name, value)
        }
      },
    },
  })
  const { data, error } = await supabase.auth.signInWithPassword({
    email: account.email,
    password: account.password,
  })
  if (error || !data.user || !data.session || jar.size === 0) {
    throw new Error(`No se pudo iniciar la sesión de ${account.displayName}.`)
  }
  return {
    supabase,
    userId: data.user.id,
    accessToken: data.session.access_token,
    cookie: () => Array.from(jar, ([name, value]) => `${name}=${encodeURIComponent(value)}`).join('; '),
  }
}

export async function callApi(target, auth, path, options = {}) {
  const { method = 'GET', body, status = 200, origin = target.appOrigin } = options
  const headers = new Headers({ Accept: 'application/json' })
  if (auth) headers.set('Cookie', auth.cookie())
  if (method !== 'GET') headers.set('Origin', origin)
  if (!(body instanceof FormData) && method !== 'GET') headers.set('Content-Type', 'application/json')

  const response = await fetch(`${target.appOrigin}/api${path}`, {
    method,
    headers,
    body: body instanceof FormData || body === undefined ? body : JSON.stringify(body),
    redirect: 'manual',
    signal: AbortSignal.timeout(90_000),
  })
  const expected = Array.isArray(status) ? status : [status]
  if (!expected.includes(response.status)) {
    throw new Error(`${method} ${path} devolvió ${response.status}. Se esperaba ${expected.join(' o ')}.`)
  }
  if (response.status >= 300) return response
  const envelope = await response.json()
  if (!('data' in envelope)) throw new Error(`${method} ${path} no devolvió el resultado esperado.`)
  return envelope.data
}

export function reportForm(report, photo) {
  const form = new FormData()
  form.set('report', JSON.stringify(report))
  if (photo) form.set('photo', photo, 'objeto-demo.png')
  return form
}

export async function processReport(target, auth, reportId) {
  const result = await callApi(target, auth, `/reports/${reportId}/process`, { method: 'POST', status: [200, 202] })
  if (result.status === 'ready') return result
  const deadline = Date.now() + 45_000
  while (Date.now() < deadline) {
    await delay(700)
    const report = await callApi(target, auth, `/reports/${reportId}`)
    if (report.processingStatus === 'ready') return { reportId, status: 'ready' }
    if (report.processingStatus === 'failed') break
  }
  throw new Error(`El reporte ${reportId} no completó el análisis.`)
}

export function localDate(daysAgo = 0) {
  const date = new Date(Date.now() - daysAgo * 86_400_000)
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/El_Salvador' }).format(date)
}

export function audioReport(type, title, description) {
  return {
    type,
    category: 'electronics',
    title,
    description,
    colors: ['negro'],
    eventDate: localDate(),
    zoneLabel: 'Biblioteca del campus',
    approximateLocation: { lat: 13.7, lng: -89.21 },
    photoConsent: false,
  }
}
