'use client';

import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import './AuthModal.css';
import { useModalAccesible } from '../../lib/useModalAccesible';

const AuthModal = ({ onClose, onSuccess }) => {
    const [isLogin, setIsLogin] = useState(true);
    const [nombre, setNombre] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    // Consentimiento de marketing: sin marcar por defecto (Ley 29733)
    const [aceptaMarketing, setAceptaMarketing] = useState(false);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(false);
    // Recuperar contraseña: pide el enlace por correo
    const [olvido, setOlvido] = useState(false);
    const [aviso, setAviso] = useState(null);

    const { login, registro } = useAuth();
    const refModal = useModalAccesible(onClose);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError(null);
        setLoading(true);

        try {
            if (olvido) {
                const res = await fetch('/api/usuarios/olvide-password', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(data.error || 'No se pudo enviar el enlace');
                setAviso(data.message);
            } else if (isLogin) {
                await login(email, password);
                onSuccess(); // El login fue exitoso, continuamos con la acción
            } else {
                await registro(nombre, email, password, aceptaMarketing);
                // Después de registro exitoso, iniciamos sesión automáticamente para fluidez
                await login(email, password);
                onSuccess();
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="auth-modal-overlay">
            <div
                className="auth-modal-content"
                ref={refModal}
                role="dialog"
                aria-modal="true"
                aria-labelledby="auth-modal-titulo"
                tabIndex={-1}
            >
                <button className="btn-close-modal" onClick={onClose} aria-label="Cerrar">×</button>
                <h2 id="auth-modal-titulo">{olvido ? 'Recupera tu contraseña' : isLogin ? 'Inicia Sesión' : 'Crea una Cuenta'}</h2>
                <p className="auth-subtitle">
                    {olvido ? 'Te enviaremos un enlace para crear una nueva contraseña' : 'Para proceder al pago necesitamos tus datos'}
                </p>

                {error && <div className="auth-error" role="alert">{error}</div>}
                {aviso && <div className="auth-exito" role="status">{aviso}</div>}

                <form onSubmit={handleSubmit} className="auth-form">
                    {!isLogin && (
                        <div className="form-group">
                            <label>Nombre Completo</label>
                            <input 
                                type="text" 
                                required 
                                value={nombre}
                                onChange={(e) => setNombre(e.target.value)}
                            />
                        </div>
                    )}
                    <div className="form-group">
                        <label>Correo Electrónico</label>
                        <input 
                            type="email" 
                            required 
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                        />
                    </div>
                    {!olvido && <div className="form-group">
                        <label>Contraseña</label>
                        <input 
                            type="password" 
                            required 
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                        />
                    </div>}
                    {!isLogin && (
                        <label className="check-marketing">
                            <input
                                type="checkbox"
                                checked={aceptaMarketing}
                                onChange={(e) => setAceptaMarketing(e.target.checked)}
                            />
                            <span>
                                Quiero recibir ofertas y novedades de Lecco por correo. Te enviaremos un correo para confirmar;
                                puedo darme de baja cuando quiera. Ver la{' '}
                                <a href="/privacidad" target="_blank" rel="noopener noreferrer">política de privacidad</a>.
                            </span>
                        </label>
                    )}
                    
                    <button type="submit" className="btn-auth-submit" disabled={loading}>
                        {loading ? 'Cargando...' : olvido ? 'Enviar enlace' : (isLogin ? 'Ingresar' : 'Registrarme')}
                    </button>
                </form>

                <div className="auth-switch">
                    {olvido ? (
                        <p><span onClick={() => {setOlvido(false); setError(null); setAviso(null)}}>Volver a iniciar sesión</span></p>
                    ) : isLogin ? (
                        <>
                        <p><span onClick={() => {setOlvido(true); setError(null)}}>¿Olvidaste tu contraseña?</span></p>
                        <p>¿No tienes cuenta? <span onClick={() => {setIsLogin(false); setError(null)}}>Regístrate aquí</span></p>
                        </>
                    ) : (
                        <p>¿Ya tienes cuenta? <span onClick={() => {setIsLogin(true); setError(null)}}>Inicia sesión</span></p>
                    )}
                </div>
            </div>
        </div>
    );
};

export default AuthModal;
