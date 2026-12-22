
'use client'

import './principal.css'
import { imagenOptimizada, ANCHO } from '../../lib/imagenOptimizada.js'
import Link from 'next/link'
import { useCarrito } from '../../context/CarritoContext'
import { useAuth } from '../../context/AuthContext'
import { useFavoritos } from '../../context/FavoritosContext'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import AuthModal from '../AuthModal/AuthModal'
import { useModalAccesible } from '../../lib/useModalAccesible'
import { useCarruselArrastrable } from '../../lib/useCarruselArrastrable.js'
import { CLAVE_CAMPANAS_ACTIVAS, obtenerCampanasActivas } from '../../utils/campanasApi.js'

function Cabecera() {
    const { carrito, eliminarDelCarrito, agregarAlCarrito, incrementarCantidad, decrementarCantidad } = useCarrito()
    const { usuario, logout } = useAuth()
    const { listaFavoritos, toggleFavorito } = useFavoritos()
    const cantidadTotal = carrito.reduce((acc, item) => acc + item.quantity, 0)
    const [mostrarModal, setMostrarModal] = useState(false)
    const [showAuthModal, setShowAuthModal] = useState(false)
    const [menuMobileAbierto, setMenuMobileAbierto] = useState(false)
    // Campañas vigentes: su pestaña solo aparece mientras están activas
    const { data: campanasActivas = [] } = useQuery({
        queryKey: CLAVE_CAMPANAS_ACTIVAS,
        queryFn: () => obtenerCampanasActivas(),
        staleTime: 5 * 60 * 1000
    })

    const toggleModal = () => setMostrarModal(!mostrarModal)
    const refModalCarrito = useModalAccesible(() => setMostrarModal(false), mostrarModal)
    // Favoritos del carrito: mismo carrusel arrastrable que las colecciones de Inicio
    const { pistaRef: pistaFavoritos, arrastrando: arrastrandoFavoritos, manejadores: manejadoresFavoritos } = useCarruselArrastrable()
    const toggleMenuMobile = () => setMenuMobileAbierto(!menuMobileAbierto)
    const total = carrito.reduce((acc, item) => acc + (item.price * item.quantity), 0)


    return (
        <section className={`header ${menuMobileAbierto ? 'menu-abierto' : ''}`}>
            <nav className={`navigation ${menuMobileAbierto ? 'nav-abierto' : ''}`}>
                <ul>
                    <li>
                        <Link href="/" className='menu-link' onClick={() => setMenuMobileAbierto(false)}>Inicio</Link>
                    </li>



                    <li>
                        <Link href="/Lentes" className='menu-link' onClick={() => setMenuMobileAbierto(false)}>Lentes</Link>
                    </li>

                    <li>
                        <Link href="/Sale" className='menu-link' onClick={() => setMenuMobileAbierto(false)}>Sale</Link>
                    </li>

                    {campanasActivas.map(campana => (
                        <li key={campana.id}>
                            <Link href={`/campanas/${campana.slug}`} className='menu-link' onClick={() => setMenuMobileAbierto(false)}>{campana.titulo}</Link>
                        </li>
                    ))}

                    <li>
                        <Link href="/Nosotros" className='menu-link' onClick={() => setMenuMobileAbierto(false)}>Nosotros</Link>
                    </li>

                    {/* Solo en el menú móvil: en escritorio van a la derecha de la cabecera */}
                    {menuMobileAbierto && (!usuario ? (
                        <li>
                            <button className="menu-link" onClick={() => { setShowAuthModal(true); setMenuMobileAbierto(false); }}>Cuenta</button>
                        </li>
                    ) : (
                        <>
                            {usuario.rol === 'admin' && (
                                <li><Link href="/admin" className="menu-link" onClick={() => setMenuMobileAbierto(false)}>Panel Admin</Link></li>
                            )}
                            <li><Link href="/perfil" className="menu-link" onClick={() => setMenuMobileAbierto(false)}>Mi perfil</Link></li>
                            <li><button className="menu-link" onClick={() => { logout(); setMenuMobileAbierto(false); }}>Cerrar Sesión</button></li>
                        </>
                    ))}

                </ul>
            </nav>

            <Link href="/" className="logo">Lecco</Link>

            <nav>
                <ul>
                    {!usuario ? (
                        <li className="solo-escritorio">
                            <button
                                className="cabecera-accion"
                                onClick={() => { setShowAuthModal(true); setMenuMobileAbierto(false); }}
                            >
                                Cuenta
                            </button>
                        </li>
                    ) : (
                        <li className="usuario-nav solo-escritorio">
                            {usuario.rol === 'admin' && (
                                <Link href="/admin" className="menu-link" style={{ color: '#3b82f6', fontWeight: 'bold' }} onClick={() => setMenuMobileAbierto(false)}>Panel Admin</Link>
                            )}
                            <Link href="/perfil" className="usuario-nombre" style={{ textDecoration: 'none' }} title="Ir a Mi Perfil" onClick={() => setMenuMobileAbierto(false)}>Hola, {usuario.nombre}</Link>
                            <button className="btn-logout" onClick={() => { logout(); setMenuMobileAbierto(false); }}>Cerrar Sesión</button>
                        </li>
                    )}
                    <li className="carrito-container">
                        <button className="cabecera-accion" onClick={() => { toggleModal(); setMenuMobileAbierto(false); }}>
                            Carrito
                            {cantidadTotal > 0 && (
                                <span className="contador-productos">{cantidadTotal}</span>
                            )}
                        </button>
                    </li>
                </ul>
            </nav>

            <button className="menu-hamburguesa" onClick={toggleMenuMobile} aria-expanded={menuMobileAbierto}>
                {menuMobileAbierto ? 'Cerrar' : 'Menú'}
            </button>

            {mostrarModal && (
                <div className="carrito-modal-overlay" onClick={toggleModal}>
                    <div
                        className="carrito-modal"
                        ref={refModalCarrito}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="carrito-modal-titulo"
                        tabIndex={-1}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="carrito-modal-header">
                            <h2 id="carrito-modal-titulo">Tu Carrito</h2>
                            <button className="carrito-modal-cerrar" onClick={toggleModal} aria-label="Cerrar carrito">×</button>
                        </div>
                        <div className="carrito-modal-body">
                            {carrito.length === 0 ? (
                                <p className="carrito-vacio">Tu carrito está vacío</p>
                            ) : (
                                <ul className="carrito-productos">
                                    {carrito.map((item) => (
                                        <li key={item.id} className="carrito-item">
                                            <div className="carrito-item-contenido-izq">
                                                <div className="carrito-item-imagen">
                                                    {item.img && item.img !== 'en proceso' ? (
                                                        <img src={imagenOptimizada(item.img, ANCHO.miniatura)} alt={item.name} />
                                                    ) : (
                                                        <span className="carrito-item-placeholder" aria-hidden="true" />
                                                    )}
                                                </div>
                                                <div className="carrito-item-info">
                                                    <span className="carrito-item-nombre">{item.name}</span>
                                                    <div className="carrito-item-cantidad-selector">
                                                        <button
                                                            className="btn-cantidad"
                                                            onClick={() => decrementarCantidad(item.id)}
                                                            title="Disminuir cantidad"
                                                        >
                                                            -
                                                        </button>
                                                        <span className="cantidad-numero">{item.quantity}</span>
                                                        <button
                                                            className="btn-cantidad"
                                                            onClick={() => incrementarCantidad(item.id)}
                                                            title={item.quantity >= (item.stock !== undefined ? item.stock : Infinity) ? "Límite de stock alcanzado" : "Aumentar cantidad"}
                                                            disabled={item.quantity >= (item.stock !== undefined ? item.stock : Infinity)}
                                                            style={item.quantity >= (item.stock !== undefined ? item.stock : Infinity) ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                                                        >
                                                            +
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="carrito-item-acciones">
                                                <span className="carrito-item-precio">S/ {(item.price * item.quantity).toLocaleString('es-PE')}</span>
                                                <button
                                                    className="carrito-item-eliminar"
                                                    onClick={() => eliminarDelCarrito(item.id)}
                                                >
                                                    ×
                                                </button>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                        {listaFavoritos.length > 0 && (
                            <div className="carrito-favoritos-seccion">
                                <p className="carrito-favoritos-titulo">Tus Favoritos</p>
                                <div
                                    ref={pistaFavoritos}
                                    {...manejadoresFavoritos}
                                    className={`favoritos-horizontal-list ${arrastrandoFavoritos ? 'arrastrando' : ''}`}
                                >
                                    {listaFavoritos.map(fav => (
                                        <div key={fav.id} className="favorito-horizontal-card">
                                            <button
                                                className="fav-card-quitar"
                                                onClick={() => toggleFavorito(fav)}
                                                title="Quitar de favoritos"
                                            >
                                                ×
                                            </button>
                                            <div className="fav-card-imagen">
                                                {fav.img && fav.img !== 'en proceso'
                                                    ? <img src={imagenOptimizada(fav.img, ANCHO.miniatura)} alt={fav.name} draggable={false} />
                                                    : <span className="fav-card-placeholder" aria-hidden="true" />
                                                }
                                            </div>
                                            <div className="fav-card-info">
                                                <div className="fav-card-divisor"></div>
                                                <div className="fav-card-meta">
                                                    <div className="fav-card-datos">
                                                        <h4 className="fav-card-nombre">{fav.name}</h4>
                                                        <p className="fav-card-precio">S/ {fav.price?.toLocaleString('es-PE')}</p>
                                                    </div>
                                                    <button
                                                        className="fav-card-btn-carrito"
                                                        onClick={() => agregarAlCarrito(fav)}
                                                    >
                                                        Añadir
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                        {carrito.length > 0 && (
                            <div className="carrito-modal-footer">
                                <div className="carrito-total">
                                    <span>Total:</span>
                                    <span>S/ {total.toLocaleString('es-PE')}</span>
                                </div>
                                <Link
                                    href="/Carrito"
                                    className="btn-visualizar-carrito"
                                    onClick={toggleModal}
                                >
                                    Visualizar Carrito
                                </Link>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {showAuthModal && (
                <AuthModal
                    onClose={() => setShowAuthModal(false)}
                    onSuccess={() => setShowAuthModal(false)}
                />
            )}
        </section>
    )
}

export default Cabecera;
