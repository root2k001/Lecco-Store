'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../context/AuthContext';
import styles from './Resenas.module.css';

const VACIO = { total: 0, promedio: null, resenas: [] };

const obtenerResenas = async (productoId) => {
    const res = await fetch(`/api/resenas/producto/${productoId}`);
    if (!res.ok) throw new Error('No se pudieron cargar las opiniones');
    return res.json();
};

const fecha = (iso) => new Date(iso).toLocaleDateString('es-PE', { year: 'numeric', month: 'long', day: 'numeric' });

function Estrellas({ valor, etiqueta }) {
    const llenas = Math.round(valor);
    return (
        <span className={styles.estrellas} role="img" aria-label={etiqueta ?? `${valor} de 5 estrellas`}>
            {'★'.repeat(llenas)}<span className={styles.vacias}>{'★'.repeat(5 - llenas)}</span>
        </span>
    );
}

// Opiniones de clientes en la ficha de producto. `inicial` llega del servidor (SSR) para SEO.
export default function Resenas({ productoId, inicial }) {
    const { usuario } = useAuth();
    const { data: respuesta } = useQuery({
        queryKey: ['resenas', productoId],
        queryFn: () => obtenerResenas(productoId),
        initialData: Array.isArray(inicial?.resenas) ? inicial : undefined,
        staleTime: 60 * 1000
    });
    // Respuesta incompleta o backend caído: se muestra como sin opiniones
    const data = Array.isArray(respuesta?.resenas) ? respuesta : VACIO;

    const [calificacion, setCalificacion] = useState(0);
    const [comentario, setComentario] = useState('');
    const [estado, setEstado] = useState({ tipo: '', texto: '' });
    const [enviando, setEnviando] = useState(false);

    const enviar = async (e) => {
        e.preventDefault();
        if (!calificacion) {
            setEstado({ tipo: 'error', texto: 'Elige de 1 a 5 estrellas.' });
            return;
        }
        setEnviando(true);
        setEstado({ tipo: '', texto: '' });
        try {
            const res = await fetch(`/api/resenas/producto/${productoId}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ calificacion, comentario })
            });
            const datos = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(datos.error || 'No se pudo enviar tu opinión');
            setEstado({ tipo: 'exito', texto: datos.message });
            setCalificacion(0);
            setComentario('');
        } catch (err) {
            setEstado({ tipo: 'error', texto: err.message });
        } finally {
            setEnviando(false);
        }
    };

    return (
        <section className={styles.resenas} aria-labelledby="resenas-titulo">
            <h2 id="resenas-titulo" className={styles.titulo}>Opiniones de clientes</h2>

            {data.total > 0 ? (
                <p className={styles.resumen}>
                    <Estrellas valor={data.promedio} />
                    <span>{`${data.promedio.toFixed(1)} de 5 · ${data.total} ${data.total === 1 ? 'opinión' : 'opiniones'}`}</span>
                </p>
            ) : (
                <p className={styles.sinResenas}>Aún no hay opiniones de este producto.</p>
            )}

            {data.resenas.length > 0 && (
                <ul className={styles.lista}>
                    {data.resenas.map((r) => (
                        <li key={r.id} className={styles.item}>
                            <div className={styles.cabecera}>
                                <Estrellas valor={r.calificacion} />
                                <strong>{r.autor}</strong>
                                <span className={styles.fecha}>{fecha(r.creadoEn)}</span>
                            </div>
                            {r.comentario && <p className={styles.comentario}>{r.comentario}</p>}
                        </li>
                    ))}
                </ul>
            )}

            {usuario ? (
                <form className={styles.formulario} onSubmit={enviar}>
                    <fieldset className={styles.selector}>
                        <legend>Tu calificación</legend>
                        {[1, 2, 3, 4, 5].map((n) => (
                            <label key={n} className={n <= calificacion ? styles.activa : ''}>
                                <input
                                    type="radio" name="calificacion" value={n}
                                    aria-label={`${n} estrella${n !== 1 ? 's' : ''}`}
                                    checked={calificacion === n} onChange={() => setCalificacion(n)}
                                />
                                <span aria-hidden="true">★</span>
                            </label>
                        ))}
                    </fieldset>
                    <textarea
                        aria-label="Tu opinión" placeholder="Cuéntanos qué te pareció (opcional)"
                        maxLength={1000} rows={3}
                        value={comentario} onChange={(e) => setComentario(e.target.value)}
                    />
                    {estado.texto && (
                        <p className={estado.tipo === 'error' ? styles.error : styles.exito} role={estado.tipo === 'error' ? 'alert' : 'status'}>
                            {estado.texto}
                        </p>
                    )}
                    <button type="submit" disabled={enviando}>{enviando ? 'Enviando...' : 'Publicar opinión'}</button>
                </form>
            ) : (
                <p className={styles.aviso}>Inicia sesión con la cuenta de tu compra para dejar tu opinión.</p>
            )}
        </section>
    );
}
