import { useEffect, useState } from 'react'
import { Lock } from 'lucide-react'
import { supabase } from '../lib/supabase'

// Una sola cuenta compartida en Supabase Auth; el usuario solo escribe la contraseña.
const CUENTA = 'arc@arc.local'

export function AuthGate({ children }) {
  const [session, setSession] = useState(undefined)
  const [pass, setPass] = useState('')
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) return null
  if (session) return children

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
