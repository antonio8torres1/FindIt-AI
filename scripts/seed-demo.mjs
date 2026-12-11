import { createClient } from '@supabase/supabase-js'
import {
  audioReport,
  callApi,
  demoAccounts,
  demoTarget,
  fixtureTag,
  initializeDemoPasswords,
  loadDemoEnvironment,
  localDate,
  processReport,
  reportForm,
  signIn,
} from './demo-environment.mjs'

const catalog = [
  ['ana', 'lost', 'bags', 'Mochila azul de lona', 'Mochila de lona con bolsillo amplio y cierre plateado.', 'Patio central', ['azul']],
  ['ana', 'found', 'clothing', 'Chaqueta beige', 'Chaqueta ligera de tela con dos bolsillos frontales.', 'Cafetería', ['beige']],
  ['diego', 'found', 'keys', 'Llaves con llavero de madera', 'Tres llaves pequeñas con un llavero redondo de madera.', 'Biblioteca del campus', ['marrón']],
  ['diego', 'lost', 'accessories', 'Gafas de montura redonda', 'Gafas ligeras con montura redonda y patillas flexibles.', 'Edificio de aulas', ['negro']],
  ['diego', 'found', 'wallets', 'Monedero de cuero', 'Monedero rectangular pequeño con cremallera.', 'Recepción', ['marrón']],
  ['visitor', 'lost', 'clothing', 'Gorra verde oliva', 'Gorra de tela verde oliva con visera corta.', 'Cancha del campus', ['verde']],
  ['visitor', 'found', 'accessories', 'Botella térmica roja', 'Botella de metal con asa pequeña y acabado mate.', 'Patio central', ['rojo']],
]

function fixtureReports() {
  const items = catalog.map(([role, type, category, title, description, zoneLabel, colors]) => ({
    role,
    report: { type, category, title, description, zoneLabel, colors, eventDate: localDate(2), photoConsent: false },
  }))
  return [
    { role: 'ana', report: {
      ...audioReport('lost', 'Audífonos inalámbricos negros', 'Audífonos inalámbricos negros de diadema, grandes, con estuche negro.'),
      privateVerification: 'El lado interior del estuche tiene una pequeña marca diagonal.',
    } },
    ...items,
    { role: 'visitor', report: {
      ...audioReport('found', 'Audífonos negros de diadema', 'Audífonos inalámbricos negros de diadema con estuche.'),
      eventDate: localDate(35),
    } },
    { role: 'visitor', report: {
      ...audioReport('found', 'Auriculares blancos de diadema', 'Auriculares Bluetooth grandes con diadema blanca y estuche claro.'),
      colors: ['blanco'],
      zoneLabel: 'Parque Libertad de San Miguel',
      approximateLocation: { lat: 13.48, lng: -88.18 },
    } },
  ]
}

async function findDemoUsers(admin, desired) {
  const found = new Map()
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 100 })
    if (error) throw new Error('No se pudo verificar la identidad de las cuentas de demostración.')
    for (const user of data.users) {
      const email = user.email?.toLowerCase()
      if (email && desired.has(email)) found.set(email, user)
    }
    if (found.size === desired.size || !data.nextPage) return found
  }
}

async function main() {
  loadDemoEnvironment()
  const target = demoTarget('ALLOW_DEMO_SEED')
  if (!process.env.SUPABASE_SERVER_KEY) throw new Error('Falta SUPABASE_SERVER_KEY para crear cuentas de demo.')
  await initializeDemoPasswords()

  const accounts = demoAccounts()
  const desired = new Set(Object.values(accounts).map(({ email }) => email.toLowerCase()))
  if (desired.size !== Object.keys(accounts).length) throw new Error('Las cuentas de demo deben tener correos distintos.')

  const admin = createClient(target.supabaseUrl, process.env.SUPABASE_SERVER_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const existing = await findDemoUsers(admin, desired)
  for (const user of existing.values()) {
    if (user.app_metadata.findit_demo !== fixtureTag) {
      throw new Error('Un correo de demo ya está vinculado a una cuenta ajena al seed.')
    }
  }

  const sessions = new Map()
  for (const [role, account] of Object.entries(accounts)) {
    if (!existing.has(account.email.toLowerCase())) {
      const { error } = await admin.auth.admin.createUser({
        email: account.email,
        password: account.password,
        email_confirm: true,
        app_metadata: { findit_demo: fixtureTag },
        user_metadata: { display_name: account.displayName },
      })
      if (error) throw new Error(`No se pudo crear la cuenta de ${account.displayName}.`)
    }
    const session = await signIn(target, account)
    const profile = await callApi(target, session, '/profile')
    if (profile.displayName !== account.displayName) {
      await callApi(target, session, '/profile', { method: 'PATCH', body: { displayName: account.displayName } })
    }
    const mine = await callApi(target, session, '/reports/mine?limit=50')
    sessions.set(role, { session, reports: mine.items })
  }

  for (const { role, report } of fixtureReports()) {
    const { session, reports } = sessions.get(role)
    const current = reports.find((item) => item.status === 'active' && item.title === report.title &&
      item.eventDate === report.eventDate)
    const saved = current || await callApi(target, session, '/reports', {
      method: 'POST', body: reportForm(report), status: 201,
    })
    if (saved.processingStatus !== 'ready') await processReport(target, session, saved.id)
  }

  console.log('Demo preparada con tres cuentas de prueba, un reporte para el pitch y nueve distractores.')
  console.log('Consulta .env.demo.local para las contraseñas generadas o usa las variables que configuraste.')
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
