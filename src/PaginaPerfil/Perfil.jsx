'use client';

import { useState, useEffect } from 'react';
import { imagenOptimizada, ANCHO } from '../lib/imagenOptimizada.js';
import { useAuth } from '../context/AuthContext';
import { useRouter } from 'next/navigation';
import Cabecera from '../Compartidos/cabecera/cabecera';
import PiePagina from '../Compartidos/footer/Footer';
import './Perfil.css';
import { useModalAccesible } from '../lib/useModalAccesible';

// Modal de detalle de pedido
function ModalDetallePedido({ pedido, onClose }) {
  const refModal = useModalAccesible(onClose, Boolean(pedido));
  if (!pedido) return null;

  return (
    <div className="detalle-pedido-overlay" onClick={onClose}>
      <div
        className="detalle-pedido-modal"
        ref={refModal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="detalle-pedido-titulo"
        tabIndex={-1}
        onClick={e => e.stopPropagation()}
      >
        <div className="detalle-pedido-header">
          <div>
            <h3 id="detalle-pedido-titulo">Pedido #{pedido.id}</h3>
            <span className={`pedido-estado ${pedido.estado}`}>{pedido.estado}</span>
          </div>
          <button className="detalle-pedido-cerrar" onClick={onClose} aria-label="Cerrar">×</button>
        </div>

        <div className="detalle-pedido-body">
          {/* Fecha y dirección */}
          <div className="detalle-pedido-meta">
            <div className="detalle-meta-item">
              <span className="detalle-meta-label">Fecha</span>
              <span>{new Date(pedido.creadoEn).toLocaleDateString('es-PE', { year: 'numeric', month: 'long', day: 'numeric' })}</span>
            </div>
            {pedido.direccion && (
              <div className="detalle-meta-item">
                <span className="detalle-meta-label">Dirección de envío</span>
                <span>{pedido.direccion}, {pedido.ciudad}{pedido.codigoPostal ? ` (${pedido.codigoPostal})` : ''}</span>
              </div>
            )}
            {pedido.telefono && (
              <div className="detalle-meta-item">
                <span className="detalle-meta-label">Teléfono</span>
                <span>{pedido.telefono}</span>
              </div>
            )}
          </div>

          {/* Tabla de productos */}
          <div className="detalle-pedido-tabla">
            <div className="detalle-tabla-header">
              <span>Producto</span>
              <span>Cant.</span>
              <span>P. Unit.</span>
              <span>Subtotal</span>
            </div>
            {pedido.items.map((item, i) => (
              <div key={i} className="detalle-tabla-fila">
                <div className="detalle-producto-info">
                  {item.producto?.imagen && item.producto.imagen !== 'en proceso' ? (
                    <img src={imagenOptimizada(item.producto.imagen, ANCHO.miniatura)} alt={item.producto?.nombre} className="detalle-producto-img" />
                  ) : (
                    <div className="detalle-producto-img-placeholder" aria-hidden="true" />
                  )}
                  <span className="detalle-producto-nombre">{item.producto?.nombre || 'Producto'}</span>
                </div>
                <span className="detalle-td">{item.cantidad}</span>
                <span className="detalle-td">S/ {Number(item.precioUnit).toLocaleString('es-PE')}</span>
                <span className="detalle-td detalle-subtotal">S/ {(Number(item.precioUnit) * item.cantidad).toLocaleString('es-PE')}</span>
              </div>
            ))}
          </div>

          {/* Total */}
          <div className="detalle-pedido-total">
            <span>Total del pedido</span>
            <span className="detalle-total-valor">S/ {Number(pedido.total).toLocaleString('es-PE')}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// Formulario de datos personales. Se monta solo con el usuario ya cargado (key = id),
// así sus campos (y la casilla de marketing) arrancan con los datos reales aunque
// se recargue la página en /perfil. Antes salían vacíos y, al guardar, se podía
// retirar el consentimiento sin querer.
function FormularioDatosPersonales({ usuario, actualizarPerfil }) {
  const [nombre, setNombre] = useState(usuario.nombre || '');
  const [email, setEmail] = useState(usuario.email || '');
  const [password, setPassword] = useState('');
  const [passwordActual, setPasswordActual] = useState('');
  const [aceptaMarketing, setAceptaMarketing] = useState(Boolean(usuario.aceptaMarketing));
  const [mensaje, setMensaje] = useState({ tipo: '', texto: '' });

  // El servidor pide la contraseña actual para cambiar el correo o la contraseña
  const cambiaAcceso = Boolean(password) || email.trim().toLowerCase() !== (usuario.email || '').toLowerCase();

  const handleActualizarDatos = async (e) => {
    e.preventDefault();
    setMensaje({ tipo: '', texto: '' });

    try {
      await actualizarPerfil({
        nombre,
        email,
        password,
        ...(cambiaAcceso ? { passwordActual } : {}),
        // Solo se envía si cambió (así no se reinicia la fecha del consentimiento)
        ...(aceptaMarketing !== Boolean(usuario.aceptaMarketing) ? { aceptaMarketing } : {})
      });
      setMensaje({ tipo: 'exito', texto: '¡Tus datos se actualizaron correctamente!' });
      setPassword('');
      setPasswordActual('');
    } catch (error) {
      setMensaje({ tipo: 'error', texto: error.message });
    }
  };

  return (
    <div className="perfil-card">
      <h2>Datos Personales</h2>
      {mensaje.texto && (
        <div className={`mensaje-alerta ${mensaje.tipo}`}>
          {mensaje.texto}
        </div>
      )}
      <form key={usuario?.id || 'perfil'} className="perfil-form" onSubmit={handleActualizarDatos}>
        <div className="form-group">
          <label>Nombre Completo</label>
          <input 
            type="text" 
            value={nombre} 
            onChange={(e) => setNombre(e.target.value)} 
            required 
          />
        </div>
        <div className="form-group">
          <label>Correo Electrónico</label>
          <input 
            type="email" 
            value={email} 
            onChange={(e) => setEmail(e.target.value)} 
            required 
          />
        </div>
        <div className="form-group">
          <label>Nueva Contraseña (Opcional)</label>
          <input 
            type="password" 
            placeholder="Déjalo en blanco si no deseas cambiarla"
            value={password} 
            onChange={(e) => setPassword(e.target.value)} 
          />
        </div>
        {cambiaAcceso && (
          <div className="form-group">
            <label htmlFor="perfil-password-actual">Contraseña actual</label>
            <input
              id="perfil-password-actual"
              type="password"
              autoComplete="current-password"
              value={passwordActual}
              onChange={(e) => setPasswordActual(e.target.value)}
              required
            />
          </div>
        )}
        <label className="check-marketing">
          <input
            type="checkbox"
            checked={aceptaMarketing}
            onChange={(e) => setAceptaMarketing(e.target.checked)}
          />
          <span>Recibir ofertas y novedades de Lecco por correo</span>
        </label>
        <button type="submit" className="btn-guardar">Guardar Cambios</button>
      </form>
    </div>
  );
}

function Perfil() {
  const { usuario, isLoading, actualizarPerfil } = useAuth();
  const router = useRouter();

  
  const [pedidos, setPedidos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [pedidoDetalle, setPedidoDetalle] = useState(null);

  async function cargarMisPedidos() {
    try {
      const res = await fetch('/api/pedidos/mis-pedidos', {
        credentials: 'include'
      });
      const data = await res.json();
      if (res.ok) {
        setPedidos(data);
      }
    } catch (error) {
      console.error('Error al cargar pedidos', error);
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    if (!isLoading && !usuario) {
      router.push('/');
    } else if (!isLoading && usuario) {


      // eslint-disable-next-line react-hooks/set-state-in-effect -- carga asíncrona al montar: el setState ocurre tras el fetch
      cargarMisPedidos();
    }
  }, [usuario, isLoading, router]);

  if (isLoading) {
    return (
      <>
        <Cabecera />
        <div className="perfil-container" style={{ textAlign: 'center', padding: '5rem 1rem', color: '#64748b' }}>
          <p>Cargando información de tu cuenta...</p>
        </div>
        <PiePagina />
      </>
    );
  }

  if (!usuario) return null;

  return (
    <>
      <Cabecera />
      <div className="perfil-container">
        <div className="perfil-header">
          <h1>Mi Perfil</h1>
          <p>Gestiona tu información personal y revisa tus compras</p>
        </div>

        <div className="perfil-grid">
          <FormularioDatosPersonales key={usuario.id} usuario={usuario} actualizarPerfil={actualizarPerfil} />

          <div className="perfil-card">
            <h2>Historial de Pedidos</h2>
            {cargando ? (
              <p>Cargando tus compras...</p>
            ) : pedidos.length === 0 ? (
              <div className="sin-pedidos">
                <p>Aún no has realizado ninguna compra.</p>
              </div>
            ) : (
              <div className="historial-lista">
                {pedidos.map(pedido => (
                  <div
                    key={pedido.id}
                    className="pedido-item pedido-item-clickable"
                    onClick={() => setPedidoDetalle(pedido)}
                    title="Click para ver detalle completo"
                  >
                    <div className="pedido-header">
                      <span className="pedido-id">Pedido #{pedido.id}</span>
                      <span className={`pedido-estado ${pedido.estado}`}>{pedido.estado}</span>
                    </div>
                    <div className="pedido-detalles">
                      <p><strong>Fecha:</strong> {new Date(pedido.creadoEn).toLocaleDateString('es-PE')}</p>
                      <p><strong>Total:</strong> S/ {Number(pedido.total).toLocaleString('es-PE')}</p>
                      {pedido.direccion && <p><strong>Enviado a:</strong> {pedido.direccion}, {pedido.ciudad}</p>}
                    </div>
                    <div className="pedido-productos">
                      {pedido.items.map((item, index) => (
                        <span key={index} className="producto-tag">
                          {item.cantidad}x {item.producto?.nombre}
                        </span>
                      ))}
                    </div>
                    <span className="pedido-ver-detalle">Ver detalle completo →</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      <PiePagina />

      {pedidoDetalle && (
        <ModalDetallePedido
          pedido={pedidoDetalle}
          onClose={() => setPedidoDetalle(null)}
        />
      )}
    </>
  );
}

export default Perfil;
