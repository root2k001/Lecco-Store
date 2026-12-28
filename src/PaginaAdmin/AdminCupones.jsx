import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import './AdminCampanas.css';
import { useModalAccesible } from '../lib/useModalAccesible';
import { useToast } from '../context/ToastContext';
import { ConfirmModal } from './AdminModals';

const obtenerCupones = async () => {
  const res = await fetch('/api/cupones', { credentials: 'include' });
  if (!res.ok) throw new Error('No se pudieron cargar los cupones');
  return res.json();
};

// Fechas opcionales: el formulario usa días (YYYY-MM-DD); el cupón vale el día completo
const aInputFecha = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const inicioDelDia = (dia) => (dia ? new Date(`${dia}T00:00:00`).toISOString() : null);
const finDelDia = (dia) => (dia ? new Date(`${dia}T23:59:59`).toISOString() : null);

const estadoCupon = (c, ahora = new Date()) => {
  if (!c.activo) return { texto: 'Pausado', clase: 'pausada' };
  if (c.inicio && new Date(c.inicio) > ahora) return { texto: 'Programado', clase: 'programada' };
  if (c.fin && new Date(c.fin) < ahora) return { texto: 'Caducado', clase: 'finalizada' };
  if (c.usosMax != null && c.usos >= c.usosMax) return { texto: 'Agotado', clase: 'finalizada' };
  return { texto: 'Vigente', clase: 'vigente' };
};

const valorCupon = (c) => (c.tipo === 'porcentaje' ? `${Number(c.valor)} %` : `S/ ${Number(c.valor).toFixed(2)}`);

const FORM_VACIO = { id: null, codigo: '', tipo: 'porcentaje', valor: '', minimoCompra: '', minimoProductos: '', usosMax: '', inicio: '', fin: '', activo: true };

function FormularioCupon({ inicial, onCerrar, onGuardado }) {
  const [form, setForm] = useState(inicial);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const refModal = useModalAccesible(onCerrar);
  const cambiar = (campo, valor) => setForm(f => ({ ...f, [campo]: valor }));

  const guardar = async (e) => {
    e.preventDefault();
    setError('');
    setGuardando(true);
    try {
      const cuerpo = {
        codigo: form.codigo,
        tipo: form.tipo,
        valor: Number(form.valor),
        minimoCompra: form.minimoCompra === '' ? null : Number(form.minimoCompra),
        minimoProductos: form.minimoProductos === '' ? null : Number(form.minimoProductos),
        usosMax: form.usosMax === '' ? null : Number(form.usosMax),
        inicio: inicioDelDia(form.inicio),
        fin: finDelDia(form.fin),
        activo: form.activo
      };
      const res = await fetch(form.id ? `/api/cupones/${form.id}` : '/api/cupones', {
        method: form.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(cuerpo)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo guardar el cupón');
      onGuardado();
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="admin-modal-overlay" onClick={onCerrar}>
      <div
        className="admin-modal campana-modal"
        ref={refModal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cupon-modal-titulo"
        tabIndex={-1}
        onClick={e => e.stopPropagation()}
      >
        <div className="admin-modal-header">
          <h3 id="cupon-modal-titulo">{form.id ? 'Editar cupón' : 'Nuevo cupón'}</h3>
          <button type="button" className="admin-modal-cerrar" onClick={onCerrar} aria-label="Cerrar">×</button>
        </div>
        <form className="admin-modal-body" onSubmit={guardar}>
          {error && <div className="admin-modal-error" role="alert">{error}</div>}
          <div className="admin-form-group">
            <label htmlFor="cupon-codigo">Código</label>
            <input
              id="cupon-codigo" required maxLength={30} placeholder="VERANO10"
              value={form.codigo} onChange={e => cambiar('codigo', e.target.value.toUpperCase())}
            />
          </div>
          <div className="admin-form-row">
            <div className="admin-form-group">
              <label htmlFor="cupon-tipo">Tipo</label>
              <select id="cupon-tipo" value={form.tipo} onChange={e => cambiar('tipo', e.target.value)}>
                <option value="porcentaje">Porcentaje (%)</option>
                <option value="monto">Monto fijo (S/)</option>
              </select>
            </div>
            <div className="admin-form-group">
              <label htmlFor="cupon-valor">{form.tipo === 'porcentaje' ? 'Descuento (%)' : 'Descuento (S/)'}</label>
              <input
                id="cupon-valor" type="number" required min="0.01" step="0.01" max={form.tipo === 'porcentaje' ? 90 : undefined}
                value={form.valor} onChange={e => cambiar('valor', e.target.value)}
              />
            </div>
          </div>
          <div className="admin-form-row">
            <div className="admin-form-group">
              <label htmlFor="cupon-minimo">Monto mínimo de compra S/ (opcional)</label>
              <input id="cupon-minimo" type="number" min="0" step="0.01" value={form.minimoCompra} onChange={e => cambiar('minimoCompra', e.target.value)} />
              <small className="campana-ayuda">Ej.: 100 = el carrito debe sumar S/ 100 o más.</small>
            </div>
            <div className="admin-form-group">
              <label htmlFor="cupon-productos">Mínimo de productos (opcional)</label>
              <input id="cupon-productos" type="number" min="1" step="1" value={form.minimoProductos} onChange={e => cambiar('minimoProductos', e.target.value)} />
              <small className="campana-ayuda">Ej.: 2 = el carrito debe llevar 2 lentes o más.</small>
            </div>
          </div>
          <div className="admin-form-group">
            <label htmlFor="cupon-usos">Límite de usos (opcional)</label>
            <input id="cupon-usos" type="number" min="1" step="1" value={form.usosMax} onChange={e => cambiar('usosMax', e.target.value)} />
          </div>
          <div className="admin-form-row">
            <div className="admin-form-group">
              <label htmlFor="cupon-inicio">Desde (opcional)</label>
              <input id="cupon-inicio" type="date" value={form.inicio} onChange={e => cambiar('inicio', e.target.value)} />
            </div>
            <div className="admin-form-group">
              <label htmlFor="cupon-fin">Hasta (opcional)</label>
              <input id="cupon-fin" type="date" value={form.fin} onChange={e => cambiar('fin', e.target.value)} />
            </div>
          </div>
          <label className="campana-check">
            <input type="checkbox" checked={form.activo} onChange={e => cambiar('activo', e.target.checked)} />
            Activo (si lo desmarcas, el cupón deja de aceptarse)
          </label>
          <div className="admin-modal-actions">
            <button type="button" className="btn-modal-cancelar" onClick={onCerrar}>Cancelar</button>
            <button type="submit" className="btn-modal-guardar" disabled={guardando}>
              {guardando ? 'Guardando...' : 'Guardar cupón'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Pestaña "Cupones" del panel ─────────────────────────────────────────────
function AdminCupones() {
  const queryClient = useQueryClient();
  const { addToast } = useToast();
  const [formulario, setFormulario] = useState(null);
  const [porEliminar, setPorEliminar] = useState(null);
  const { data: cupones = [], isPending, error } = useQuery({ queryKey: ['admin', 'cupones'], queryFn: obtenerCupones });

  const refrescar = () => queryClient.invalidateQueries({ queryKey: ['admin', 'cupones'] });

  const editar = (c) => setFormulario({
    id: c.id,
    codigo: c.codigo,
    tipo: c.tipo,
    valor: String(Number(c.valor)),
    minimoCompra: c.minimoCompra != null ? String(Number(c.minimoCompra)) : '',
    minimoProductos: c.minimoProductos != null ? String(c.minimoProductos) : '',
    usosMax: c.usosMax != null ? String(c.usosMax) : '',
    inicio: aInputFecha(c.inicio),
    fin: aInputFecha(c.fin),
    activo: c.activo
  });

  const eliminar = async (c) => {
    setPorEliminar(null);
    try {
      const res = await fetch(`/api/cupones/${c.id}`, { method: 'DELETE', credentials: 'include' });
      if (res.ok) refrescar();
      else addToast('No se pudo eliminar el cupón.', 'error');
    } catch {
      addToast('No se pudo eliminar el cupón.', 'error');
    }
  };

  return (
    <div className="admin-section">
      <div className="admin-section-header">
        <h3>Cupones</h3>
        <div className="admin-section-actions">
          <button className="btn-nuevo" onClick={() => setFormulario(FORM_VACIO)}>+ Nuevo cupón</button>
        </div>
      </div>

      <p className="campana-ayuda campana-intro">
        El cliente escribe el código en el carrito. El descuento se calcula siempre en el servidor y el total nunca baja de S/ 1.
        Los usos cuentan solo pedidos no cancelados ni vencidos.
      </p>

      {error && <div className="campana-error">{error.message}</div>}

      {isPending ? (
        <div className="admin-empty">Cargando cupones...</div>
      ) : cupones.length === 0 ? (
        <div className="admin-empty">Aún no hay cupones. Crea el primero, por ejemplo "BIENVENIDA10".</div>
      ) : (
        <table className="admin-table">
          <thead>
            <tr>
              <th>Código</th>
              <th>Descuento</th>
              <th>Condiciones</th>
              <th>Estado</th>
              <th>Usos</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {cupones.map(c => {
              const estado = estadoCupon(c);
              const condiciones = [
                c.minimoCompra != null && `Mínimo S/ ${Number(c.minimoCompra).toFixed(2)}`,
                c.minimoProductos != null && `Mínimo ${c.minimoProductos} producto${c.minimoProductos === 1 ? '' : 's'}`,
                (c.inicio || c.fin) && `${c.inicio ? new Date(c.inicio).toLocaleDateString('es-PE') : '…'} – ${c.fin ? new Date(c.fin).toLocaleDateString('es-PE') : '…'}`
              ].filter(Boolean);
              return (
                <tr key={c.id}>
                  <td data-label="Código"><strong>{c.codigo}</strong></td>
                  <td data-label="Descuento">{valorCupon(c)}</td>
                  <td data-label="Condiciones">{condiciones.length ? condiciones.join(' · ') : 'Sin condiciones'}</td>
                  <td data-label="Estado"><span className={`campana-estado-badge ${estado.clase}`}>{estado.texto}</span></td>
                  <td data-label="Usos" style={{ whiteSpace: 'nowrap' }}>
                    {c.usos}{c.usosMax != null ? ` / ${c.usosMax}` : ''}
                    {c.descuentoTotal > 0 && <div className="campana-ayuda">− S/ {c.descuentoTotal.toFixed(2)}</div>}
                  </td>
                  <td data-label="Acciones">
                    <div className="campana-acciones">
                      <button className="btn-accion btn-editar" onClick={() => editar(c)}>Editar</button>
                      <button className="btn-accion btn-eliminar" onClick={() => setPorEliminar(c)}>Eliminar</button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {formulario && (
        <FormularioCupon
          inicial={formulario}
          onCerrar={() => setFormulario(null)}
          onGuardado={() => { setFormulario(null); refrescar(); }}
        />
      )}

      {porEliminar && (
        <ConfirmModal
          mensaje={`¿Eliminar el cupón "${porEliminar.codigo}"? Los pedidos que ya lo usaron conservan su descuento.`}
          onConfirm={() => eliminar(porEliminar)}
          onCancel={() => setPorEliminar(null)}
        />
      )}
    </div>
  );
}

export default AdminCupones;
