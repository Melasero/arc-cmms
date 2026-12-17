import { useEffect, useState } from 'react'
import { Lock } from 'lucide-react'
import { supabase } from '../lib/supabase'

// Una sola cuenta compartida en Supabase Auth; el usuario solo escribe la contraseña.
const CUENTA = 'arc@arc.local'
// Links de celular: entran solos con una cuenta aparte; la contraseña de la PC no viaja en el código.
// shortcut: esta clave queda visible en el JS público y da el mismo acceso a datos que la PC; si hace falta separar permisos, usar RLS por usuario.
const MOVIL = 'movil@arc.local'
const MOVIL_PASS = 'EcCrCZ6T5rIXCNm_'
const esMovil = () => /\/(campo|almacen-movil|operaciones-movil)\/?$/.test(window.location.pathname)

export function AuthGate({ children }) {
  const [session, setSession] = useState(undefined)
  const [pass, setPass] = useState('')
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(false)
  const [autoFallo, setAutoFallo] = useState(false)
  const movil = esMovil()

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (session !== null || !movil || autoFallo) return
    supabase.auth.signInWithPassword({ email: MOVIL, password: MOVIL_PASS }).then(({ error }) => error && setAutoFallo(true))
  }, [session, movil, autoFallo])

  if (session === undefined) return null
  // la cuenta del celular no abre la PC
  if (session && (movil || session.user?.email !== MOVIL)) return children
  if (!session && movil && !autoFallo) return null

  const entrar = async (ev) => {
    ev.preventDefault()
    setCargando(true); setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: CUENTA, password: pass })
    setCargando(false)
    if (error) setError('Contraseña incorrecta')
  }

  return (
    <div className="min-h-dvh grid place-items-center bg-slate-950 p-4">
      <form onSubmit={entrar} className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-600 text-white"><Lock size={20} /></div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">ARC CMMS</h1>
            <p className="text-sm text-slate-500">Ingresa la contraseña</p>
          </div>
        </div>
        <input
          type="password" autoFocus required value={pass} onChange={e => setPass(e.target.value)}
          autoComplete="current-password" placeholder="Contraseña"
          className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
        />
        {error && <p className="text-sm font-medium text-red-600">{error}</p>}
        <button disabled={cargando} className="w-full rounded-xl bg-emerald-600 py-3 text-base font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
          {cargando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  )
}
