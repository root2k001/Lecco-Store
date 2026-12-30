import { useState } from 'react';
import { ProductoModal, ConfirmModal } from './AdminModals';
import ExportCSV from './ExportCSV';
import { useToast } from '../context/ToastContext';

// Igual que UMBRAL_STOCK_BAJO en el backend (stats.js)
const STOCK_BAJO = 2;

function AdminProductos({ productos, onReload }) {
  const [modalProducto, setModalProducto] = useState(null); // null = cerrado, {} = nuevo, {id,...} = editar
  const [mostrarModal, setMostrarModal] = useState(false);
  const [confirmarEliminar, setConfirmarEliminar] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const { addToast } = useToast();

  const texto = busqueda.trim().toLowerCase();
  const visibles = texto
    ? productos.filter(p => `${p.nombre} ${p.color || ''}`.toLowerCase().includes(texto))
    : productos;

  const handleNuevo = () => {
    setModalProducto(null);
    setMostrarModal(true);
  };

  const handleEditar = (producto) => {
    setModalProducto(producto);
    setMostrarModal(true);
  };

  const handleSave = () => {
    setMostrarModal(false);
    setModalProducto(null);
    onReload();
  };

  const handleEliminar = async (id) => {
    try {
      const res = await fetch(`/api/productos/${id}`, {
        method: 'DELETE',
        credentials: 'include'
      });
      if (res.ok) {
        setConfirmarEliminar(null);
        onReload();
      } else {
        try {
          const errorData = await res.json();
          addToast(errorData.error || 'Error al eliminar el producto', 'error');
        } catch {
          addToast('Error al eliminar el producto', 'error');
        }
      }
    } catch (error) {
      console.error(error);
      addToast('No se pudo conectar con el servidor', 'error');
    }
  };

  const actualizarStockRapido = async (id, nuevoStock, stockEsperado) => {
    try {
      const res = await fetch(`/api/productos/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ stock: parseInt(nuevoStock, 10), stockEsperado })
      });
      if (res.ok) onReload();
      else {
        const data = await res.json().catch(() => null);
        addToast(data?.error || (res.status === 409
          ? 'El stock cambió mientras editabas. Recarga el producto e inténtalo de nuevo.'
          : 'No se pudo actualizar el stock'), 'error');
        if (res.status === 409) onReload();
      }
    } catch (error) {
      console.error(error);
    }
  };

  const csvHeaders = [
    { label: 'ID', accessor: p => p.id },
    { label: 'Nombre', accessor: p => p.nombre },
    { label: 'Precio', accessor: p => p.precio },
    { label: 'Stock', accessor: p => p.stock },
    { label: 'Género', accessor: p => p.genero },
    { label: 'Descripción', accessor: p => p.descripcion || '' },
    { label: 'Imagen', accessor: p => p.imagen || '' }
  ];

  return (
    <div className="admin-section">
      <div className="admin-section-header">
        <h3>Inventario de Productos</h3>
        <div className="admin-section-actions">
          <ExportCSV data={productos} headers={csvHeaders} filename="productos_lecco" />
          <button className="btn-nuevo" onClick={handleNuevo}>
            <svg viewBox="0 0 24 24" width="15" height="15" stroke="currentColor" strokeWidth="2.5" fill="none">
              <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Nuevo Producto
          </button>
        </div>
      </div>

      {productos.length > 0 && (
        <div className="admin-filtros">
          <div className="admin-search-box">
            <input
              type="search"
              placeholder="Buscar por nombre o color..."
              aria-label="Buscar productos"
              value={busqueda}
              onChange={e => setBusqueda(e.target.value)}
            />
          </div>
        </div>
      )}

      {visibles.length === 0 ? (
        <div className="admin-empty">{texto ? `No hay productos que coincidan con "${busqueda.trim()}"` : 'No hay productos registrados'}</div>
      ) : (
        <table className="admin-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Imagen</th>
              <th>Nombre</th>
              <th>Precio</th>
              <th>Género</th>
              <th>Stock</th>
              <th>Tipo</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map(producto => (
              <tr key={producto.id}>
                <td data-label="ID">#{producto.id}</td>
                <td data-label="Imagen">
                  <div className="producto-thumb">
                    {producto.imagen && producto.imagen !== 'en proceso' ? (
                      <img src={producto.imagen} alt={producto.nombre} />
                    ) : (
                      <span className="thumb-placeholder" aria-hidden="true" />
                    )}
                  </div>
                </td>
                <td className="td-nombre" data-label="Nombre">{producto.nombre}</td>
                <td className="td-precio" data-label="Precio">S/ {Number(producto.precio).toLocaleString('es-PE')}</td>
                <td data-label="Género">
                  <span className="genero-badge">{producto.genero}</span>
                </td>
                <td data-label="Stock">
                  <div className="stock-inline">
                    <input
                      type="number"
                      className={`stock-input ${producto.stock === 0 ? 'stock-agotado' : producto.stock <= STOCK_BAJO ? 'stock-bajo' : ''}`}
                      aria-label={`Stock de ${producto.nombre}`}
                      key={producto.stock}
                      defaultValue={producto.stock}
                      min="0"
                      onBlur={(e) => {
                        const val = parseInt(e.target.value, 10);
                        // Vacío o negativo: se restaura el stock real
                        if (Number.isNaN(val) || val < 0) {
                          e.target.value = producto.stock;
                          return;
                        }
                        if (val !== producto.stock) {
                          actualizarStockRapido(producto.id, val, producto.stock);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.target.blur();
                        }
                      }}
                    />
                    {producto.stock <= STOCK_BAJO && (
                      <span className="stock-alerta-badge">
                        {producto.stock === 0 ? 'Agotado' : 'Quedan pocos'}
                      </span>
                    )}
                  </div>
                </td>

                <td data-label="Tipo">
                  {producto.sale
                    ? 'Sale'
                    : producto.coleccion
                      ? 'Colección'
                      : producto.nuevosingresos
                        ? 'Nuevos ingresos'
                        : 'General'}
                </td>
                <td data-label="Acciones">
                  <div className="acciones-btns">
                    <button
                      className="btn-accion btn-editar"
                      onClick={() => handleEditar(producto)}
                      title="Editar producto"
                    >
                      <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" strokeWidth="2" fill="none">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                      </svg>
                    </button>
                    <button
                      className="btn-accion btn-eliminar"
                      onClick={() => setConfirmarEliminar(producto)}
                      title="Eliminar producto"
                    >
                      <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" strokeWidth="2" fill="none">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      </svg>
                    </button>
                  </div>
                </td>


              </tr>
            ))}
          </tbody>
        </table>
      )}

      {mostrarModal && (
        <ProductoModal
          producto={modalProducto}

          onClose={() => { setMostrarModal(false); setModalProducto(null); }}
          onSave={handleSave}
          onConflictoStock={onReload}
        />
      )}

      {confirmarEliminar && (
        <ConfirmModal
          mensaje={`¿Estás seguro de eliminar "${confirmarEliminar.nombre}"? Esta acción no se puede deshacer.`}
          onConfirm={() => handleEliminar(confirmarEliminar.id)}
          onCancel={() => setConfirmarEliminar(null)}
        />
      )}
    </div>
  );
}

export default AdminProductos;
