import { useState, useMemo, Fragment } from 'react';
import ExportCSV from './ExportCSV';
import { enlaceWhatsAppCliente } from './pedidosAdmin';
import { etiquetaMotivoAdmin } from '../lib/motivosPago.js';
import { useToast } from '../context/ToastContext';

// Colores del estado de pago (solo aplica a pedidos con Mercado Pago)
const ESTADO_PAGO_COLORES = {
  aprobado: { color: '#065f46', bg: '#d1fae5' },
  pendiente: { color: '#92400e', bg: '#fef3c7' },
  rechazado: { color: '#991b1b', bg: '#fee2e2' },
  reembolsado: { color: '#475569', bg: '#f1f5f9' },
  revision: { color: '#9a3412', bg: '#ffedd5' }
};

function CeldaPago({ pedido }) {
  if (pedido.metodoPago !== 'mercadopago') {
    return <span style={{ fontSize: '12px', color: '#16a34a', fontWeight: 600 }}>WhatsApp</span>;
  }
  const c = ESTADO_PAGO_COLORES[pedido.estadoPago] || ESTADO_PAGO_COLORES.pendiente;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
      <span style={{ fontSize: '12px', color: '#0284c7', fontWeight: 600 }}>Mercado Pago</span>
      <span style={{ fontSize: '11px', padding: '1px 6px', borderRadius: '8px', width: 'fit-content', color: c.color, background: c.bg }}>
        {pedido.estadoPago}
      </span>
      {pedido.estadoPago === 'rechazado' && pedido.mpDetalleEstado && (
        <span style={{ fontSize: '11px', color: '#991b1b' }} title={pedido.mpDetalleEstado}>
          {etiquetaMotivoAdmin(pedido.mpDetalleEstado)}
        </span>
      )}
    </div>
  );
}

function AdminPedidos({ pedidos, onReload, estadoInicial = 'todos' }) {
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState(estadoInicial);
  const [expandido, setExpandido] = useState(null);
  
  const [cancelandoId, setCancelandoId] = useState(null);
  const [motivoCancelacion, setMotivoCancelacion] = useState('');
  const [confirmandoPruebaId, setConfirmandoPruebaId] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const { addToast } = useToast();

  const pedidosFiltrados = useMemo(() => {
    return pedidos.filter(p => {
      const coincideBusqueda = !busqueda ||
        p.usuario?.nombre?.toLowerCase().includes(busqueda.toLowerCase()) ||
        p.usuario?.email?.toLowerCase().includes(busqueda.toLowerCase()) ||
        `#${p.id}`.includes(busqueda);
      const coincideEstado = filtroEstado === 'todos' || p.estado === filtroEstado;
      return coincideBusqueda && coincideEstado;
    });
  }, [pedidos, busqueda, filtroEstado]);

  const actualizarEstado = async (id, nuevoEstado, motivo = null) => {
    // Un doble clic enviaba el cambio dos veces (historial y correo repetidos)
    if (guardando) return;
    setGuardando(true);
    try {
      const res = await fetch(`/api/pedidos/admin/estado/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ estado: nuevoEstado, motivo })
      });
      if (res.ok) {
        setCancelandoId(null);
        setMotivoCancelacion('');
        onReload();
      } else {
        const data = await res.json().catch(() => null);
        addToast(data?.error || 'Error al actualizar el estado', 'error');
      }
    } catch (error) {
      console.error(error);
      addToast('No se pudo conectar con el servidor', 'error');
    } finally {
      setGuardando(false);
    }
  };

  const handleSelectChange = (pedidoId, nuevoEstado) => {
    if (nuevoEstado === 'cancelado') {
      setCancelandoId(pedidoId);
    } else {
      actualizarEstado(pedidoId, nuevoEstado);
    }
  };

  const confirmarCancelacion = (pedidoId) => {
    if (!motivoCancelacion.trim()) {
      addToast('Por favor, ingresa un motivo para la cancelación.', 'error');
      return;
    }
    actualizarEstado(pedidoId, 'cancelado', motivoCancelacion);
  };

  const abortarCancelacion = () => {
    setCancelandoId(null);
    setMotivoCancelacion('');
  };

  // Si el backend anterior aún no envía la marca, el pedido se trata como real.
  const esPedidoPrueba = (pedido) => pedido.esPrueba === true;
  const estadoBloqueado = (pedido) => pedido.estado === 'entregado' && !esPedidoPrueba(pedido);

  const marcarPrueba = async (id, esPrueba) => {
    if (guardando) return;
    setGuardando(true);
    try {
      const res = await fetch(`/api/pedidos/admin/prueba/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ esPrueba })
      });
      if (res.ok) {
        setConfirmandoPruebaId(null);
        onReload();
      } else {
        const data = await res.json().catch(() => null);
        addToast(data?.error || 'No se pudo actualizar el pedido de prueba', 'error');
      }
    } catch (error) {
      console.error(error);
      addToast('No se pudo conectar con el servidor', 'error');
    } finally {
      setGuardando(false);
    }
  };

  const handlePruebaChange = (pedido, marcado) => {
    // Marcar un entregado desbloquea su estado: se pide confirmación.
    if (marcado && pedido.estado === 'entregado') {
      setConfirmandoPruebaId(pedido.id);
      return;
    }
    marcarPrueba(pedido.id, marcado);
  };

  const csvHeaders = [
    { label: 'ID', accessor: p => p.id },
    { label: 'Cliente', accessor: p => p.usuario?.nombre || '' },
    { label: 'Email', accessor: p => p.usuario?.email || '' },
    { label: 'Fecha', accessor: p => new Date(p.creadoEn).toLocaleDateString('es-PE') },
    { label: 'Total', accessor: p => p.total },
    { label: 'Cupón', accessor: p => p.cuponCodigo || '' },
    { label: 'Descuento', accessor: p => Number(p.descuento ?? 0) },
    { label: 'Estado', accessor: p => p.estado },
    { label: 'Método de pago', accessor: p => p.metodoPago || 'whatsapp' },
    { label: 'Estado de pago', accessor: p => (p.metodoPago === 'mercadopago' ? p.estadoPago : '') },
    { label: 'Motivo del pago', accessor: p => (p.metodoPago === 'mercadopago' ? etiquetaMotivoAdmin(p.mpDetalleEstado) || '' : '') },
    { label: 'Dirección', accessor: p => p.direccion || '' },
    { label: 'Ciudad', accessor: p => p.ciudad || '' }
  ];

  return (
    <div className="admin-section">
      <div className="admin-section-header">
        <h3>Gestión de Pedidos</h3>
        <ExportCSV data={pedidosFiltrados} headers={csvHeaders} filename="pedidos_lecco" />
      </div>

      <div className="admin-filtros">
        <div className="admin-search-box">
          <svg viewBox="0 0 24 24" width="16" height="16" stroke="#94a3b8" strokeWidth="2" fill="none">
            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            placeholder="Buscar por cliente, email o #ID..."
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
          />
        </div>
        <select
          className="admin-select"
          value={filtroEstado}
          onChange={e => setFiltroEstado(e.target.value)}
        >
          <option value="todos">Todos los estados</option>
          <option value="pendiente">Pendiente</option>
          <option value="procesando">Procesando</option>
          <option value="enviado">Enviado</option>
          <option value="entregado">Entregado</option>
          <option value="vencido">Vencido</option>
          <option value="cancelado">Cancelado</option>
        </select>
      </div>

      {pedidosFiltrados.length === 0 ? (
        <div className="admin-empty">No se encontraron pedidos</div>
      ) : (
        <table className="admin-table tabla-pedidos">
          <thead>
            <tr>
              <th>ID</th>
              <th>Cliente</th>
              <th>Teléfono</th>
              <th>Fecha</th>
              <th>Total</th>
              <th>Dirección</th>
              <th>Pago</th>
              <th>Estado</th>
              <th>Prueba</th>
              <th>Acción</th>
            </tr>
          </thead>
          <tbody>
            {pedidosFiltrados.map(pedido => (
              <Fragment key={pedido.id}>
                <tr
                  className={`admin-row-clickable ${expandido === pedido.id ? 'row-expanded' : ''}`}
                  onClick={() => setExpandido(expandido === pedido.id ? null : pedido.id)}
                >
                  <td data-label="Pedido">#{pedido.id}</td>
                  <td data-label="Cliente">
                    <div className="pedido-cliente">
                      {pedido.usuario ? (
                        <>
                          <span className="pedido-cliente-nombre">{pedido.usuario.nombre}</span>
                          <span className="pedido-cliente-email">{pedido.usuario.email}</span>
                        </>
                      ) : (
                        <span className="pedido-cliente-nombre">
                          Invitado
                        </span>
                      )}
                    </div>
                  </td>
                  <td data-label="Teléfono">
                    {pedido.telefono || '—'}
                    {enlaceWhatsAppCliente(pedido) && (
                      <div>
                        <a
                          className="pedido-whatsapp"
                          href={enlaceWhatsAppCliente(pedido)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={e => e.stopPropagation()}
                        >
                          Escribir por WhatsApp
                        </a>
                      </div>
                    )}
                  </td>
                  <td data-label="Fecha">{new Date(pedido.creadoEn).toLocaleDateString('es-PE')}</td>
                  <td className="td-precio" data-label="Total">
                    S/ {Number(pedido.total).toLocaleString('es-PE')}
                    {pedido.cuponCodigo && <div className="pedido-cliente-email">{pedido.cuponCodigo} − S/ {Number(pedido.descuento).toLocaleString('es-PE')}</div>}
                  </td>
                  <td data-label="Dirección">{pedido.direccion ? `${pedido.direccion}, ${pedido.ciudad}` : '—'}</td>
                  <td data-label="Pago"><CeldaPago pedido={pedido} /></td>
                  <td data-label="Estado">
                    <span className={`estado-badge ${pedido.estado}`}>{pedido.estado}</span>
                    {esPedidoPrueba(pedido) && <span className="pedido-prueba-badge">Prueba</span>}
                  </td>
                  <td data-label="Pedido de prueba" onClick={e => e.stopPropagation()}>
                    {confirmandoPruebaId === pedido.id ? (
                      <div className="admin-cancel-box pedido-prueba-confirm">
                        <span>Al marcarlo como prueba se podrá cambiar su estado.</span>
                        <div style={{ display: 'flex', gap: '5px' }}>
                          <button disabled={guardando} onClick={() => marcarPrueba(pedido.id, true)} style={{ padding: '2px 6px', fontSize: '11px', background: '#0f766e', color: 'white', border: 'none', borderRadius: '3px', cursor: 'pointer' }}>Confirmar</button>
                          <button onClick={() => setConfirmandoPruebaId(null)} style={{ padding: '2px 6px', fontSize: '11px', background: '#94a3b8', color: 'white', border: 'none', borderRadius: '3px', cursor: 'pointer' }}>Volver</button>
                        </div>
                      </div>
                    ) : (
                      <label className="pedido-prueba-label">
                        <input
                          type="checkbox"
                          aria-label={`Pedido de prueba #${pedido.id}`}
                          checked={esPedidoPrueba(pedido)}
                          disabled={guardando}
                          onChange={(e) => handlePruebaChange(pedido, e.target.checked)}
                        />
                        Pedido de prueba
                      </label>
                    )}
                  </td>
                  <td data-label="Cambiar estado" onClick={e => e.stopPropagation()}>
                    {cancelandoId === pedido.id ? (
                      <div className="admin-cancel-box" style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                        <input 
                          type="text" 
                          placeholder="Motivo de cancelación..." 
                          value={motivoCancelacion}
                          onChange={(e) => setMotivoCancelacion(e.target.value)}
                          style={{ padding: '4px', fontSize: '12px', border: '1px solid #cbd5e1', borderRadius: '4px' }}
                          autoFocus
                        />
                        <div style={{ display: 'flex', gap: '5px' }}>
                          <button disabled={guardando} onClick={() => confirmarCancelacion(pedido.id)} style={{ padding: '2px 6px', fontSize: '11px', background: '#ef4444', color: 'white', border: 'none', borderRadius: '3px', cursor: 'pointer' }}>Cancelar pedido</button>
                          <button onClick={abortarCancelacion} style={{ padding: '2px 6px', fontSize: '11px', background: '#94a3b8', color: 'white', border: 'none', borderRadius: '3px', cursor: 'pointer' }}>Volver</button>
                        </div>
                      </div>
                    ) : (
                      <select
                        className="admin-select-sm"
                        aria-label={`Cambiar estado del pedido #${pedido.id}`}
                        disabled={guardando || estadoBloqueado(pedido)}
                        title={estadoBloqueado(pedido) ? 'Un pedido entregado solo cambia de estado si es de prueba.' : undefined}
                        value={pedido.estado}
                        onChange={(e) => handleSelectChange(pedido.id, e.target.value)}
                      >
                        {pedido.estado === 'vencido'
                          ? <option value="vencido">Vencido</option>
                          : <option value="pendiente">Pendiente</option>}
                        <option value="procesando">Procesando</option>
                        <option value="enviado">Enviado</option>
                        <option value="entregado">Entregado</option>
                        <option value="cancelado">{pedido.estado === 'cancelado' ? 'Cancelado' : 'Cancelar Pedido'}</option>
                      </select>
                    )}
                  </td>
                </tr>
                {expandido === pedido.id && pedido.items && (
                  <tr key={`det-${pedido.id}`} className="pedido-detalle-row">
                    <td colSpan="10">
                      <div className="pedido-detalle">
                        <p className="pedido-detalle-titulo">Productos del pedido</p>
                        <div className="pedido-items-grid">
                          {pedido.items.map((item, idx) => (
                            <div key={idx} className="pedido-item-card">
                              <span className="pedido-item-nombre">{item.producto?.nombre || `Producto #${item.productoId}`}</span>
                              <div className="pedido-item-meta">
                                <span>Cant: {item.cantidad}</span>
                                <span>P/U: S/ {Number(item.precioUnit).toLocaleString('es-PE')}</span>
                                {pedido.estado === 'vencido' && item.producto && Number(item.producto.precio) !== Number(item.precioUnit) && (
                                  <span>Precio actual: S/ {Number(item.producto.precio).toLocaleString('es-PE')}</span>
                                )}
                                <span className="pedido-item-subtotal">
                                  S/ {(item.cantidad * Number(item.precioUnit)).toLocaleString('es-PE')}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default AdminPedidos;
