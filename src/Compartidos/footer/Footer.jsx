'use client'

import { useState } from 'react'
import Link from 'next/link'
import './footer.css'

// Suscripción a la newsletter (Brevo, con doble opt-in: llega un correo para confirmar)
function NewsletterForm() {
    const [email, setEmail] = useState('')
    // Consentimiento expreso: sin marcar por defecto (Ley 29733)
    const [acepta, setAcepta] = useState(false)
    const [estado, setEstado] = useState({ tipo: '', texto: '' })
    const [enviando, setEnviando] = useState(false)

    const suscribirse = async (e) => {
        e.preventDefault()
        if (!acepta) {
            setEstado({ tipo: 'error', texto: 'Marca la casilla para aceptar recibir información comercial.' })
            return
        }
        setEnviando(true)
        setEstado({ tipo: '', texto: '' })
        try {
            const res = await fetch('/api/newsletter', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email })
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(data.error || 'No se pudo completar la suscripción')
            setEstado({ tipo: 'exito', texto: data.message || 'Revisa tu correo y confirma tu suscripción.' })
            setEmail('')
            setAcepta(false)
        } catch (err) {
            setEstado({ tipo: 'error', texto: err.message })
        } finally {
            setEnviando(false)
        }
    }

    return (
        <form className="footer-newsletter" onSubmit={suscribirse}>
            <label htmlFor="newsletter-email">Recibe ofertas y nuevas colecciones</label>
            <div className="footer-newsletter-fila">
                <input
                    id="newsletter-email"
                    type="email"
                    required
                    placeholder="tu@correo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                />
                <button type="submit" disabled={enviando}>{enviando ? '...' : 'Suscribirme'}</button>
            </div>
            <label className="footer-newsletter-consentimiento">
                <input
                    type="checkbox"
                    required
                    checked={acepta}
                    onChange={(e) => setAcepta(e.target.checked)}
                />
                <span>
                    Acepto recibir ofertas e información comercial de Lecco por correo electrónico,
                    según la <Link href="/privacidad">política de privacidad</Link>.
                </span>
            </label>
            {estado.texto && (
                <p className={`footer-newsletter-mensaje ${estado.tipo}`} role="status">{estado.texto}</p>
            )}
            <p className="footer-newsletter-legal">Te enviaremos un correo para confirmar tu suscripción. Puedes darte de baja en cualquier momento desde el enlace de cada correo.</p>
        </form>
    )
}

function Footer() {
    return (
        <footer className="footer">
            <div className="footer-container">
                <div className="footer-seccion">
                    <h3 className="footer-logo">Lecco</h3>
                    <p className="footer-descripcion">
                        Tu destino para lentes de alta calidad con estilo moderno y elegante.
                    </p>
                    <NewsletterForm />
                </div>

                <div className="footer-seccion">
                    <h4>Enlaces</h4>
                    <ul className="footer-links">
                        <li><Link href="/">Inicio</Link></li>
                        <li><Link href="/Lentes">Colección</Link></li>
                        <li><Link href="/Nosotros">Nosotros</Link></li>
                        <li><Link href="/privacidad">Política de privacidad</Link></li>
                    </ul>
                </div>

                <div className="footer-seccion">
                    <h4>Contacto</h4>
                    <ul className="footer-info">
                        <li><a href="mailto:lecco-eyewear@lecco.pe">lecco-eyewear@lecco.pe</a></li>
                        <li>Lima, Perú</li>
                    </ul>
                </div>

                <div className="footer-seccion">
                    <h4>Síguenos</h4>
                    <div className="footer-social">
                        <a href="https://www.instagram.com/lecco.eyewear" className="social-link">Instagram</a>
                    </div>
                </div>
            </div>

            <div className="footer-bottom">
                <p>&copy; 2026 Lecco. Todos los derechos reservados.</p>
            </div>
        </footer>
    )
}

export default Footer
