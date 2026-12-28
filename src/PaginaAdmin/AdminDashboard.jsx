'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useRouter } from 'next/navigation';
import AdminMetricas from './AdminMetricas';
import AdminPedidos from './AdminPedidos';
import AdminProductos from './AdminProductos';
import AdminMensajes from './AdminMensajes';
import AdminHistorial from './AdminHistorial';
import AdminCampanas from './AdminCampanas';
import AdminCupones from './AdminCupones';
import { obtenerTodosLosProductos } from './productosAdmin';
import AdminResenas from './AdminResenas';
import './AdminDashboard.css';

function AdminDashboard() {
  const { usuario, logout } = useAuth();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState('dashboard');
  const [estadoPedidos, setEstadoPedidos] = useState('todos');
  const [pedidos, setPedidos] = useState([]);
  const [productos, setProductos] = useState([]);
  const [historial, setHistorial] = useState([]);
  const [cargando, setCargando] = useState(true);

  // Tras un cambio se recarga en segundo plano: así no se pierden los filtros de la pestaña
  async function cargarDatos({ enSegundoPlano = false } = {}) {
    if (!enSegundoPlano) setCargando(true);
    try {
      const [resPedidos, todosLosProductos, resHistorial] = await Promise.all([
        fetch('/api/pedidos/admin/todos', {
          credentials: 'include'
        }),
        obtenerTodosLosProductos().catch(error => {
          console.error('Error cargando productos del panel:', error);
          return null;
        }),
        fetch('/api/historial', {
          credentials: 'include'
        })
      ]);

      if (resPedidos.status === 401 || resHistorial.status === 401) {
        logout();
        router.push('/');
        return;
      }

      const [dataPedidos, dataHistorial] = await Promise.all([
        resPedidos.json(),
        resHistorial.json()
      ]);

      if (resPedidos.ok) setPedidos(dataPedidos);
      // Todas las páginas de la API (antes solo llegaba la primera: 16 productos)
      if (todosLosProductos) setProductos(todosLosProductos);
      if (resHistorial.ok) setHistorial(dataHistorial);
    } catch (error) {
      console.error('Error cargando datos del panel:', error);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    if (!usuario || usuario.rol !== 'admin') {
      router.push('/');
    } else {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- carga asíncrona al montar: el setState ocurre tras el fetch
      cargarDatos();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recargar solo cuando cambia el usuario (cargarDatos se recrea en cada render)
  }, [usuario, router]);



  const tabs = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: (
        <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" />
          <rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" />
        </svg>
      )
    },
    {
      id: 'pedidos',
      label: 'Pedidos',
      icon: (
        <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" /><line x1="3" y1="6" x2="21" y2="6" /><path d="M16 10a4 4 0 0 1-8 0" />
        </svg>
      )
    },
    {
      id: 'productos',
      label: 'Productos',
      icon: (
        <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1="16.5" y1="9.4" x2="7.5" y2="4.21" />
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <polyline points="3.27 6.96 12 12.01 20.73 6.96" /><line x1="12" y1="22.08" x2="12" y2="12" />
        </svg>
      )
    },
    {
      id: 'mensajes',
      label: 'Mensajes',
      icon: (
        <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
          <polyline points="22,6 12,13 2,6" />
        </svg>
      )
    },
    {
      id: 'campanas',
      label: 'Campañas',
      icon: (
        <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 11l18-8v18L3 13z" /><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
        </svg>
      )
    },
    {
      id: 'cupones',
      label: 'Cupones',
      icon: (
        <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" /><line x1="7" y1="7" x2="7.01" y2="7" />
        </svg>
      )
    },
    {
      id: 'resenas',
      label: 'Reseñas',
      icon: (
        <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
      )
    },
    {
      id: 'historial',
      label: 'Historial',
      icon: (
        <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
        </svg>
      )
    }
  ];

  if (cargando) {
    return (
      <div className="admin-loading">
        <div className="admin-loading-spinner" />
        <p>Cargando Panel de Control...</p>
      </div>
    );
  }

  return (
    <div className="admin-container">
      {/* Sidebar */}
      <aside className="admin-sidebar">
        <div className="admin-sidebar-brand">
          <span className="admin-brand-text">Lecco</span>
          <span className="admin-brand-sub">Admin Panel</span>
        </div>

        <nav className="admin-sidebar-nav">
          {tabs.map(tab => (
            <button
              key={tab.id}
              className={`admin-nav-item ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => { setEstadoPedidos('todos'); setActiveTab(tab.id); }}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>

        <div className="admin-sidebar-footer">
          <div className="admin-user-info">
            <div className="admin-user-avatar">
              {usuario?.nombre?.charAt(0).toUpperCase()}
            </div>
            <div className="admin-user-data">
              <span className="admin-user-name">{usuario?.nombre}</span>
              <span className="admin-user-role">Administrador</span>
            </div>
          </div>
          <button className="btn-volver-tienda" onClick={() => router.push('/')}>
            <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" strokeWidth="2" fill="none">
              <path d="M19 12H5" /><polyline points="12 19 5 12 12 5" />
            </svg>
            Volver a la tienda
          </button>
        </div>
      </aside>

      {/* Contenido principal */}
      <main className="admin-content">
        {activeTab === 'dashboard' && (
          <AdminMetricas
            pedidos={pedidos}
            onIrA={(tab, estado = 'todos') => { setEstadoPedidos(estado); setActiveTab(tab); }}
          />
        )}

        {activeTab === 'pedidos' && (
          <AdminPedidos
            pedidos={pedidos}
            estadoInicial={estadoPedidos}

            onReload={() => cargarDatos({ enSegundoPlano: true })}
          />
        )}

        {activeTab === 'productos' && (
          <AdminProductos
            productos={productos}

            onReload={() => cargarDatos({ enSegundoPlano: true })}
          />
        )}

        {activeTab === 'mensajes' && (
          <AdminMensajes />
        )}

        {activeTab === 'campanas' && (
          <AdminCampanas />
        )}

        {activeTab === 'cupones' && (
          <AdminCupones />
        )}

        {activeTab === 'resenas' && (
          <AdminResenas />
        )}

        {activeTab === 'historial' && (
          <AdminHistorial historial={historial} />
        )}
      </main>
    </div>
  );
}

export default AdminDashboard;
