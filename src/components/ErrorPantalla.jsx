import { Component } from 'react'

// Si un cuadro falla al dibujarse, muestra este aviso en vez de dejar toda la página en blanco
export class ErrorPantalla extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" className="m-auto flex max-w-md flex-col items-center gap-3 p-6 text-center">
        <p className="text-lg font-bold text-slate-900">Esta pantalla tuvo un problema</p>
        <p className="text-sm text-slate-600">Tus datos guardados no se pierden. Revisa si lo último que registraste ya quedó antes de repetirlo.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button onClick={() => this.setState({ error: null })}
            className="min-h-11 cursor-pointer rounded-lg bg-sky-600 px-4 font-semibold text-white hover:bg-sky-700">Volver a abrir</button>
          <button onClick={() => location.reload()}
            className="min-h-11 cursor-pointer rounded-lg border border-slate-300 bg-white px-4 font-semibold text-slate-700 hover:bg-slate-50">Recargar la página</button>
        </div>
        <p className="break-all text-xs text-slate-500">Detalle: {String(this.state.error?.message ?? this.state.error)}</p>
      </div>
    )
  }
}
