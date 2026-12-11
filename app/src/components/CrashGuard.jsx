import { Component } from 'react';
import { reportError } from '../lib/monitoring.js';

// Si algo falla al dibujar una pantalla, en vez de quedar en negro se muestra este aviso
// (el error se reporta en tu resumen diario) y se puede volver a intentar sin perder datos.
export default class CrashGuard extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { reportError(error, 'pantalla:' + (location.hash || '#/').slice(0, 60)); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="crash" role="alert">
        <strong>Algo falló en esta pantalla</strong>
        <p>Tus cartas están guardadas. Ya nos llegó el aviso para corregirlo.</p>
        <button className="btn" onClick={() => { this.setState({ failed: false }); location.hash = '#/'; }}>Volver al inicio</button>
        <button className="btn ghost" onClick={() => location.reload()}>Recargar la app</button>
      </div>
    );
  }
}
