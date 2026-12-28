import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../context/ToastContext';
import { AuthProvider } from '../../context/AuthContext';
import Resenas from './Resenas.jsx';

const json = (data, ok = true, status = ok ? 200 : 400) => Promise.resolve({
    ok, status, headers: { get: () => 'application/json' }, json: () => Promise.resolve(data)
});

const INICIAL = {
    total: 2, promedio: 4.5,
    resenas: [
        { id: 1, calificacion: 5, comentario: 'Excelentes', creadoEn: '2026-11-20T10:00:00Z', autor: 'Lucía' },
        { id: 2, calificacion: 4, comentario: null, creadoEn: '2026-11-21T10:00:00Z', autor: 'Mario' }
    ]
};

const renderResenas = (conSesion) => {
    globalThis.fetch = vi.fn((url, opciones) => {
        if (url === '/api/usuarios/me') return conSesion ? json({ usuario: { id: 1, nombre: 'Lucía' } }) : json({ error: 'No autorizado' }, false, 401);
        if (url === '/api/usuarios/refresh') return json({ error: 'No autorizado' }, false, 401);
        if (url === '/api/resenas/producto/9' && opciones?.method !== 'POST') return json(INICIAL);
        if (url === '/api/resenas/producto/9') return json({ message: 'Gracias por tu opinión. Se publicará cuando la revisemos.' }, true, 201);
        return json({ error: 'No encontrado' }, false, 404);
    });
    return render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <ToastProvider><AuthProvider><Resenas productoId={9} inicial={INICIAL} /></AuthProvider></ToastProvider>
        </QueryClientProvider>
    );
};

describe('Reseñas en la ficha de producto', () => {
    beforeEach(() => localStorage.clear());

    it('muestra el promedio y las opiniones aprobadas que llegan del servidor', () => {
        renderResenas(false);
        expect(screen.getByText('4.5 de 5 · 2 opiniones')).toBeInTheDocument();
        expect(screen.getByText('Excelentes')).toBeInTheDocument();
        expect(screen.getByText('Mario')).toBeInTheDocument();
        expect(screen.getByText(/Inicia sesión con la cuenta de tu compra/)).toBeInTheDocument();
    });

    it('con sesión exige estrellas y envía la opinión a moderación', async () => {
        renderResenas(true);
        const publicar = await screen.findByText('Publicar opinión');
        fireEvent.click(publicar);
        expect(await screen.findByText('Elige de 1 a 5 estrellas.')).toBeInTheDocument();

        fireEvent.click(screen.getByLabelText('4 estrellas'));
        fireEvent.change(screen.getByLabelText('Tu opinión'), { target: { value: 'Muy cómodas' } });
        fireEvent.click(publicar);
        expect(await screen.findByText(/Se publicará cuando la revisemos/)).toBeInTheDocument();
        await waitFor(() => {
            const [, opciones] = globalThis.fetch.mock.calls.find(([url, o]) => url === '/api/resenas/producto/9' && o?.method === 'POST');
            expect(JSON.parse(opciones.body)).toEqual({ calificacion: 4, comentario: 'Muy cómodas' });
        });
    });
});
