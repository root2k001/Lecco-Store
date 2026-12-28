import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import './AdminCampanas.css';
import { useToast } from '../context/ToastContext';
import { ConfirmModal } from './AdminModals';

const FILTROS = [
  { id: 'pendiente', texto: 'Pendientes' },
  { id: 'aprobada', texto: 'Publicadas' },
  { id: 'todas', texto: 'Todas' }
];

const obtenerResenas = async (estado) => {
  const res = await fetch(`/api/resenas${estado === 'todas' ? '' : `?estado=${estado}`}`, { credentials: 'include' });
  if (!res.ok) throw new Error('No se pudieron cargar las reseñas');
  return res.json();
};

// ── Pestaña "Reseñas": moderación de las opiniones antes de publicarlas ─────
function AdminResenas() {
  const queryClient = useQueryClient();
  const { addToast } = useToast();
  const [filtro, setFiltro] = useState('pendiente');
  const [porEliminar, setPorEliminar] = useState(null);
  const { data: resenas = [], isPending, error } = useQuery({
    queryKey: ['admin', 'resenas', filtro],
    queryFn: () => obtenerResenas(filtro)
  });

  // Refresca el panel y las fichas públicas (el promedio cambia)
  const refrescar = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'resenas'] });
    queryClient.invalidateQueries({ queryKey: ['resenas'] });
  };

  const accion = async (url, opciones, mensajeError) => {
    try {
      const res = await fetch(url, { credentials: 'include', ...opciones });
      if (res.ok) refrescar();
      else addToast(mensajeError, 'error');
    } catch {
      addToast(mensajeError, 'error');
    }
  };

  const moderar = (r, aprobada) => accion(`/api/resenas/${r.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ aprobada })
  }, 'No se pudo actualizar la reseña.');

  const eliminar = (r) => {
    setPorEliminar(null);
    accion(`/api/resenas/${r.id}`, { method: 'DELETE' }, 'No se pudo eliminar la reseña.');
  };

  return (
    <div className="admin-section">
      <div className="admin-section-header">
        <h3>Reseñas</h3>
        <div className="admin-section-actions campana-acciones">
          {FILTROS.map(f => (
            <button
              key={f.id}
              className={`btn-accion ${filtro === f.id ? 'btn-editar' : ''}`}
              aria-pressed={filtro === f.id}
              onClick={() => setFiltro(f.id)}
            >
              {f.texto}
            </button>
          ))}
        </div>
      </div>

      <p className="campana-ayuda campana-intro">
        Solo pueden opinar clientes con un pedido enviado o entregado de ese producto. Las opiniones se publican
        en la ficha (y suman estrellas en Google) cuando las apruebas. Si el cliente la edita, vuelve a pendientes.
      </p>

      {error && <div className="campana-error">{error.message}</div>}

      {isPending ? (
        <div className="admin-empty">Cargando reseñas...</div>
      ) : resenas.length === 0 ? (
        <div className="admin-empty">No hay reseñas {filtro === 'pendiente' ? 'pendientes de revisar' : 'en esta vista'}.</div>
      ) : (
        <table className="admin-table">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Cliente</th>
              <th>Opinión</th>
              <th>Estado</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {resenas.map(r => (
              <tr key={r.id}>
                <td data-label="Producto">{r.producto?.nombre}</td>
                <td data-label="Cliente">
                  <div className="pedido-cliente">
                    <span className="pedido-cliente-nombre">{r.usuario?.nombre}</span>
                    <span className="pedido-cliente-email">{r.usuario?.email}</span>
                  </div>
                </td>
                <td data-label="Opinión">
                  <div aria-label={`${r.calificacion} de 5 estrellas`}>{'★'.repeat(r.calificacion)}{'☆'.repeat(5 - r.calificacion)}</div>
                  {r.comentario && <div className="campana-ayuda" style={{ whiteSpace: 'pre-line' }}>{r.comentario}</div>}
                </td>
                <td data-label="Estado">
                  <span className={`campana-estado-badge ${r.aprobada ? 'vigente' : 'pausada'}`}>
                    {r.aprobada ? 'Publicada' : 'Pendiente'}
                  </span>
                </td>
                <td data-label="Acciones">
                  <div className="campana-acciones">
                    {r.aprobada
                      ? <button className="btn-accion" onClick={() => moderar(r, false)}>Ocultar</button>
                      : <button className="btn-accion btn-editar" onClick={() => moderar(r, true)}>Publicar</button>}
                    <button className="btn-accion btn-eliminar" onClick={() => setPorEliminar(r)}>Eliminar</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {porEliminar && (
        <ConfirmModal
          mensaje={`¿Eliminar la reseña de "${porEliminar.usuario?.nombre}" sobre "${porEliminar.producto?.nombre}"?`}
          onConfirm={() => eliminar(porEliminar)}
          onCancel={() => setPorEliminar(null)}
        />
      )}
    </div>
  );
}

export default AdminResenas;
