'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import '../Compartidos/AuthModal/AuthModal.css';
import styles from './RestablecerPassword.module.css';

// Crea la nueva contraseña con el enlace que llega por correo (?token=...)
export default function RestablecerPassword() {
    const token = useSearchParams().get('token') || '';
    const [password, setPassword] = useState('');
    const [confirmar, setConfirmar] = useState('');
    const [error, setError] = useState(null);
    const [listo, setListo] = useState(null);
    const [enviando, setEnviando] = useState(false);

    const enviar = async (e) => {
        e.preventDefault();
        setError(null);
        if (password !== confirmar) {
            setError('Las contraseñas no coinciden.');
            return;
        }
        setEnviando(true);
        try {
            const res = await fetch('/api/usuarios/restablecer-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token, password })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'No se pudo restablecer la contraseña');
            setListo(data.message);
        } catch (err) {
            setError(err.message);
        } finally {
            setEnviando(false);
        }
    };

    return (
        <main className={styles.contenedor}>
            <div className={styles.tarjeta}>
                <h1 className={styles.titulo}>Nueva contraseña</h1>
                {!token ? (
                    <div className="auth-error" role="alert">El enlace no es válido. Solicita uno nuevo desde “¿Olvidaste tu contraseña?”.</div>
                ) : listo ? (
                    <>
                        <div className="auth-exito" role="status">{listo}</div>
                        <Link href="/" className={styles.enlace}>Ir a la tienda</Link>
                    </>
                ) : (
                    <form onSubmit={enviar} className="auth-form">
                        {error && <div className="auth-error" role="alert">{error}</div>}
                        <div className="form-group">
                            <label htmlFor="nueva-password">Nueva contraseña</label>
                            <input id="nueva-password" type="password" required minLength={8} autoComplete="new-password"
                                value={password} onChange={(e) => setPassword(e.target.value)} />
                        </div>
                        <div className="form-group">
                            <label htmlFor="confirmar-password">Repite la contraseña</label>
                            <input id="confirmar-password" type="password" required minLength={8} autoComplete="new-password"
                                value={confirmar} onChange={(e) => setConfirmar(e.target.value)} />
                        </div>
                        <button type="submit" className="btn-auth-submit" disabled={enviando}>
                            {enviando ? 'Guardando...' : 'Guardar contraseña'}
                        </button>
                    </form>
                )}
            </div>
        </main>
    );
}
