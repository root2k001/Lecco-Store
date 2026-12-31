'use client'

import { useState, useEffect } from 'react'
import { imagenOptimizada, ANCHO } from '../lib/imagenOptimizada.js'
import Link from 'next/link'
import './Carrito.css'
import { useCarrito } from '../context/CarritoContext'

import AuthModal from '../Compartidos/AuthModal/AuthModal'
import { obtenerCampanaOrigen } from '../utils/campanaOrigen.js'
import { WHATSAPP_NUMERO } from '../lib/sitio.js'
import { useToast } from '../context/ToastContext'
import { MENSAJE_TELEFONO, normalizarTelefonoPeru } from '../lib/telefonoPeru.js'
import { carritoSuperaLimites, mensajeTopeCantidad } from '../lib/limitesPedido.js'

function Carrito() {
    const { carrito, eliminarDelCarrito, incrementarCantidad, decrementarCantidad, vaciarCarrito } = useCarrito()


    const [showAuthModal, setShowAuthModal] = useState(false)
    const [compraExitosa, setCompraExitosa] = useState(false)
    // Enlace de respaldo: Safari/iOS bloquean window.open tras un await (ya no es un clic directo)
    const [enlaceWhatsApp, setEnlaceWhatsApp] = useState('')
    const { addToast } = useToast()
    const [procesando, setProcesando] = useState(false)

    // Nuevo estado para el formulario de envío
    const [mostrarEnvio, setMostrarEnvio] = useState(false)
    const [envioDatos, setEnvioDatos] = useState({
        direccion: '',
        ciudad: '',
        codigoPostal: '',
        telefono: ''
    })
    const [erroresEnvio, setErroresEnvio] = useState({})

    // Método de pago: 'whatsapp' (coordinar por chat) o 'mercadopago' (pago en línea)
    const [metodoPago, setMetodoPago] = useState('whatsapp')
    const [mpDisponible, setMpDisponible] = useState(false)

    useEffect(() => {
        let activo = true
        fetch('/api/pedidos/metodos-pago')
            .then(res => (res.ok ? res.json() : null))
            .then(data => { if (activo) setMpDisponible(Boolean(data?.mercadopago)) })
            .catch(() => { })
        return () => { activo = false }
    }, [])

    // Tras confirmar, el formulario largo deja la página desplazada y el mensaje de éxito
    // (con el enlace de respaldo a WhatsApp) quedaba fuera de la vista: se vuelve arriba
    useEffect(() => {
        if (compraExitosa) window.scrollTo(0, 0)
    }, [compraExitosa])

    const subtotal = carrito.reduce((acc, item) => acc + (item.price * item.quantity), 0)
    const cantidadTotal = carrito.reduce((acc, item) => acc + item.quantity, 0)

    // Cupón: vista previa del descuento. El definitivo lo recalcula el servidor al crear el pedido.
    const [textoCupon, setTextoCupon] = useState('')
    const [cupon, setCupon] = useState(null) // { codigo, descuento }
    const [validandoCupon, setValidandoCupon] = useState(false)
    const total = Math.max(subtotal - (cupon?.descuento ?? 0), 0)

    const consultarCupon = async (codigo, monto, unidades) => {
        const res = await fetch('/api/cupones/validar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ codigo, subtotal: monto, unidades })
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'No se pudo aplicar el cupón')
        return { codigo: data.codigo, descuento: data.descuento }
    }

    const aplicarCupon = async (e) => {
        e.preventDefault()
        const codigo = textoCupon.trim()
        if (!codigo) return
        setValidandoCupon(true)
        try {
            setCupon(await consultarCupon(codigo, subtotal, cantidadTotal))
            setTextoCupon('')
        } catch (error) {
            addToast(error.message, 'error')
        } finally {
            setValidandoCupon(false)
        }
    }

    // Si cambia el carrito, el descuento se recalcula (p. ej. un porcentaje, el monto mínimo o el mínimo de productos)
    const codigoCupon = cupon?.codigo
    useEffect(() => {
        if (!codigoCupon || subtotal <= 0) return
        let activo = true
        consultarCupon(codigoCupon, subtotal, cantidadTotal)
            .then(nuevo => { if (activo) setCupon(nuevo) })
            .catch(error => {
                if (!activo) return
                setCupon(null)
                addToast(error.message, 'error')
            })
        return () => { activo = false }
        // consultarCupon y addToast no cambian el resultado: solo importan el código, el subtotal y las unidades
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [codigoCupon, subtotal, cantidadTotal])

    const avisoLimites = carritoSuperaLimites(carrito)

    const handleProcederPago = () => {
        if (avisoLimites) {
            addToast(avisoLimites, 'error')
            return
        }
        // Opción A: cualquier visitante puede proceder al pago sin registrarse
        setMostrarEnvio(true)
    }

    const validarEnvio = () => {
        const errores = {}
        if (!envioDatos.direccion.trim()) errores.direccion = 'Escribe la dirección de entrega.'
        if (!envioDatos.ciudad.trim()) errores.ciudad = 'Escribe la ciudad o distrito de entrega.'
        if (!envioDatos.codigoPostal.trim()) errores.codigoPostal = 'Escribe el código postal.'
        if (!normalizarTelefonoPeru(envioDatos.telefono)) errores.telefono = MENSAJE_TELEFONO
        setErroresEnvio(errores)
        return Object.keys(errores).length === 0
    }

    // Número de WhatsApp: configurable vía NEXT_PUBLIC_WHATSAPP_NUMERO (lib/sitio.js)

    // Construye el mensaje de WhatsApp con todos los detalles del pedido
    const generarMensajeWhatsApp = (numeroPedido, totalPedido, descuentoPedido, codigoPedido) => {
        const lineasProductos = carrito
            .map(item => `  • ${item.name} x${item.quantity} — S/ ${(item.price * item.quantity).toLocaleString('es-PE')}`)
            .join('\n')

        return [
            ` NUEVO PEDIDO `,
            ` Pedido #${numeroPedido}`,
            ``,
            `*Datos de Entrega:*`,
            ` Dirección: ${envioDatos.direccion.trim()}`,
            ` Ciudad: ${envioDatos.ciudad.trim()}`,
            ` C.P.: ${envioDatos.codigoPostal}`,
            ` Teléfono: ${normalizarTelefonoPeru(envioDatos.telefono) || envioDatos.telefono.trim()}`,
            ``,
            ` *Productos:*`,
            lineasProductos,
            ``,
            ...(descuentoPedido > 0 ? [` Descuento (${codigoPedido}): − S/ ${descuentoPedido.toLocaleString('es-PE')}`] : []),
            ` Total: S/ ${totalPedido.toLocaleString('es-PE')}`,
            ``,
            `Por favor confirmar disponibilidad y coordinar pago. `
        ].join('\n')
    }

    const procesarPedido = async (e) => {
        if (e) e.preventDefault();

        if (avisoLimites) {
            addToast(avisoLimites, 'error')
            return
        }
        if (!validarEnvio()) return

        try {
            setProcesando(true)

            const items = carrito.map(item => ({
                productoId: item.id,
                cantidad: item.quantity,
                precio: item.price
            }))

            // Construir cabeceras: solo se incluye Authorization si hay token (usuario logueado)
            const headers = { 'Content-Type': 'application/json' }


            // 1. Guardar el pedido en el backend con estado "pendiente"
            const response = await fetch('/api/pedidos', {
                method: 'POST',
                headers,
                credentials: 'include',
                body: JSON.stringify({
                    items: items,
                    cupon: cupon?.codigo,
                    direccion: envioDatos.direccion.trim(),
                    ciudad: envioDatos.ciudad.trim(),
                    codigoPostal: envioDatos.codigoPostal,
                    telefono: normalizarTelefonoPeru(envioDatos.telefono),
                    // Campaña de la que vino el cliente (utm_campaign), si la hay
                    origenCampana: obtenerCampanaOrigen(),
                    metodoPago
                })
            })

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}))
                throw new Error(errorData.error || 'Error al procesar el pedido en el servidor')
            }

            const data = await response.json()
            const numeroPedido = data.pedido?.id || '—'

            // Mercado Pago: redirigir al checkout (el resultado se muestra en /pago/resultado)
            if (metodoPago === 'mercadopago') {
                if (!data.initPoint) throw new Error('No se pudo iniciar el pago con Mercado Pago.')
                vaciarCarrito()
                window.location.assign(data.initPoint)
                return
            }

            // 2. Abrir WhatsApp con el resumen del pedido
            const mensaje = generarMensajeWhatsApp(
                numeroPedido,
                Number(data.pedido?.total ?? total),
                Number(data.pedido?.descuento ?? 0),
                data.pedido?.cuponCodigo
            )
            const urlWhatsApp = `https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(mensaje)}`
            setEnlaceWhatsApp(urlWhatsApp)
            window.open(urlWhatsApp, '_blank', 'noopener,noreferrer')

            // 3. Mostrar pantalla de éxito y vaciar carrito
            vaciarCarrito()
            setCompraExitosa(true)
            setMostrarEnvio(false)
        } catch (error) {
            console.error('Error:', error)
            addToast(error.message || 'Hubo un problema al procesar tu pedido. Por favor intenta de nuevo.', 'error')
        } finally {
            setProcesando(false)
        }
    }


    if (compraExitosa) {
        return (
            <div className="carrito-page">
                <div className="carrito-vacio" style={{ marginTop: '50px' }}>

                    <h2>¡Gracias por tu confianza!</h2>
                    <p>Tu pedido ha sido registrado exitosamente y será enviado a:</p>
                    <p><strong>{envioDatos.direccion.trim()}, {envioDatos.ciudad.trim()}</strong></p>
                    <p>Se concretará la compra por WhatsApp en un momento.</p>
                    {enlaceWhatsApp && (
                        <p>
                            ¿No se abrió WhatsApp?{' '}
                            <a href={enlaceWhatsApp} target="_blank" rel="noopener noreferrer">
                                Abrir el chat con tu pedido
                            </a>
                        </p>
                    )}
                    <br />
                    <Link href="/Lentes" className="btn-seguir-comprando" onClick={() => setCompraExitosa(false)}>
                        Volver a la tienda
                    </Link>
                </div>
            </div>
        )
    }

    return (
        <div className="carrito-page">
            <h1>Tu Carrito de Compras</h1>

            {carrito.length === 0 ? (
                <div className="carrito-vacio">
                    <p>Tu carrito está vacío</p>
                    <Link href="/Lentes" className="btn-seguir-comprando">
                        Ver colección
                    </Link>
                </div>
            ) : (
                <div className="carrito-contenido">
                    <div className="carrito-productos">
                        <div className="carrito-header">
                            <span>{cantidadTotal} producto{cantidadTotal !== 1 ? 's' : ''}</span>
                            <button className="btn-vaciar" onClick={vaciarCarrito}>
                                Vaciar carrito
                            </button>
                        </div>
                        <ul className="carrito-lista">
                            {carrito.map((item) => (
                                <li key={item.id} className="carrito-item">
                                    <div className="carrito-item-imagen">
                                        {item.img && item.img !== 'en proceso' ? (
                                            <img src={imagenOptimizada(item.img, ANCHO.miniatura)} alt={item.name} />
                                        ) : (
                                            <div className="imagen-placeholder" aria-hidden="true" />
                                        )}
                                    </div>
                                    <div className="carrito-item-info">
                                        <span className="carrito-item-nombre">{item.name}</span>
                                        <span className="carrito-item-genero">{item.gender}</span>
                                        <span className="carrito-item-precio-unitario">S/ {item.price.toLocaleString('es-PE')} c/u</span>
                                    </div>
                                    <div className="carrito-item-cantidad-control">
                                        <button
                                            className="btn-cantidad"
                                            onClick={() => decrementarCantidad(item.id)}
                                            disabled={item.quantity <= 1}
                                        >
                                            −
                                        </button>
                                        <span className="cantidad-numero">{item.quantity}</span>
                                        <button
                                            className="btn-cantidad"
                                            onClick={() => incrementarCantidad(item.id)}
                                            disabled={Boolean(mensajeTopeCantidad(item, carrito))}
                                            title={mensajeTopeCantidad(item, carrito) || 'Aumentar cantidad'}
                                            style={mensajeTopeCantidad(item, carrito) ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                                        >
                                            +
                                        </button>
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
                    </div>

                    <div className="carrito-resumen">
                        <h2>Resumen del Pedido</h2>
                        <div className="carrito-resumen-item">
                            <span>Subtotal ({cantidadTotal} producto{cantidadTotal !== 1 ? 's' : ''})</span>
                            <span>S/ {subtotal.toLocaleString('es-PE')}</span>
                        </div>
                        {cupon && (
                            <div className="carrito-resumen-item descuento">
                                <span>
                                    Descuento ({cupon.codigo})
                                    <button type="button" className="cupon-quitar" onClick={() => setCupon(null)} aria-label="Quitar cupón">×</button>
                                </span>
                                <span>− S/ {cupon.descuento.toLocaleString('es-PE')}</span>
                            </div>
                        )}
                        <div className="carrito-resumen-item">
                            <span>Envío</span>
                            <span className="envio-gratis">Gratis</span>
                        </div>
                        <div className="carrito-resumen-item total">
                            <span>Total</span>
                            <span>S/ {total.toLocaleString('es-PE')}</span>
                        </div>

                        {!cupon && (
                            <form className="cupon-form" onSubmit={aplicarCupon}>
                                <input
                                    type="text" placeholder="Código de descuento" aria-label="Código de descuento"
                                    value={textoCupon} maxLength={30}
                                    onChange={e => setTextoCupon(e.target.value.toUpperCase())}
                                />
                                <button type="submit" disabled={validandoCupon || !textoCupon.trim()}>
                                    {validandoCupon ? '...' : 'Aplicar'}
                                </button>
                            </form>
                        )}

                        {!mostrarEnvio ? (
                            <>
                                {avisoLimites && <p className="envio-error" role="alert">{avisoLimites}</p>}
                                <button
                                    className="btn-checkout"
                                    onClick={handleProcederPago}
                                >
                                    Proceder al Pago
                                </button>
                                <Link href="/Lentes" className="btn-seguir-comprando">
                                    Continuar Comprando
                                </Link>
                            </>
                        ) : (
                            <form className="envio-form" onSubmit={procesarPedido} noValidate>
                                <h3>Datos de Envío</h3>
                                {avisoLimites && <p className="envio-error" role="alert">{avisoLimites}</p>}
                                <input
                                    required type="text" placeholder="Dirección completa"
                                    value={envioDatos.direccion} onChange={e => setEnvioDatos({ ...envioDatos, direccion: e.target.value })}
                                    aria-invalid={Boolean(erroresEnvio.direccion)}
                                />
                                {erroresEnvio.direccion && <p className="envio-error" role="alert">{erroresEnvio.direccion}</p>}
                                <input
                                    required type="text" placeholder="Ciudad"
                                    value={envioDatos.ciudad} onChange={e => setEnvioDatos({ ...envioDatos, ciudad: e.target.value })}
                                    aria-invalid={Boolean(erroresEnvio.ciudad)}
                                />
                                {erroresEnvio.ciudad && <p className="envio-error" role="alert">{erroresEnvio.ciudad}</p>}
                                <div className="envio-row">
                                    <input
                                        required type="text" placeholder="C.P."
                                        value={envioDatos.codigoPostal} onChange={e => setEnvioDatos({ ...envioDatos, codigoPostal: e.target.value })}
                                        aria-invalid={Boolean(erroresEnvio.codigoPostal)}
                                    />
                                    <input
                                        required type="text" placeholder="Teléfono"
                                        value={envioDatos.telefono} onChange={e => setEnvioDatos({ ...envioDatos, telefono: e.target.value })}
                                        aria-invalid={Boolean(erroresEnvio.telefono)}
                                    />
                                </div>
                                {erroresEnvio.codigoPostal && <p className="envio-error" role="alert">{erroresEnvio.codigoPostal}</p>}
                                {erroresEnvio.telefono && <p className="envio-error" role="alert">{erroresEnvio.telefono}</p>}
                                <fieldset className="metodo-pago">
                                    <legend>Método de pago</legend>
                                    <label className={`metodo-pago-opcion ${metodoPago === 'whatsapp' ? 'activo' : ''}`}>
                                        <input
                                            type="radio" name="metodoPago" value="whatsapp"
                                            checked={metodoPago === 'whatsapp'} onChange={() => setMetodoPago('whatsapp')}
                                        />
                                        <span>
                                            <strong>WhatsApp</strong>
                                            <small>Coordina el pago directamente con nosotros</small>
                                        </span>
                                    </label>
                                    {mpDisponible && (
                                        <label className={`metodo-pago-opcion ${metodoPago === 'mercadopago' ? 'activo' : ''}`}>
                                            <input
                                                type="radio" name="metodoPago" value="mercadopago"
                                                checked={metodoPago === 'mercadopago'} onChange={() => setMetodoPago('mercadopago')}
                                            />
                                            <span>
                                                <strong>Mercado Pago</strong>
                                                <small>Paga en línea con tarjeta u otros medios</small>
                                            </span>
                                        </label>
                                    )}
                                </fieldset>
                                <div className="envio-botones">
                                    <button type="button" className="btn-volver" onClick={() => setMostrarEnvio(false)}>Atrás</button>
                                    <button type="submit" className="btn-checkout confirmar" disabled={procesando}>
                                        {procesando
                                            ? 'Procesando...'
                                            : metodoPago === 'mercadopago' ? 'Pagar con Mercado Pago' : 'Confirmar por WhatsApp'}
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            )}

            {showAuthModal && (
                <AuthModal
                    onClose={() => setShowAuthModal(false)}
                    onSuccess={() => {
                        setShowAuthModal(false)
                        // Al iniciar sesión, se le abrirá el formulario de envío automáticamente
                        setMostrarEnvio(true)
                    }}
                />
            )}
        </div>
    )
}

export default Carrito
