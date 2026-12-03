import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../context/ToastContext';
import AdminCupones from './AdminCupones.jsx';
import AdminResenas from './AdminResenas.jsx';

const DIA = 24 * 60 * 60 * 1000;
const json = (data, ok = true, status = ok ? 200 : 400) => Promise.resolve({ ok, status, json: () => Promise.resolve(data) });
const renderAdmin = (ui) => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider>{ui}</ToastProvider>
    </QueryClientProvider>
);
const llamada = (url, metodo) => globalThis.fetch.mock.calls.find(([u, o]) => u === url && o?.method === metodo);

describe('Panel admin: Cupones', () => {
    beforeEach(() => {
        const cupones = [
            { id: 1, codigo: 'VERANO10', tipo: 'porcentaje', valor: '10.00', minimoCompra: '100.00', usosMax: null, inicio: null, fin: null, activo: true, usos: 3, descuentoTotal: 45 },
            { id: 2, codigo: 'VIEJO', tipo: 'monto', valor: '20.00', minimoCompra: null, usosMax: null, inicio: null, fin: new Date(Date.now() - DIA).toISOString(), activo: true, usos: 0, descuentoTotal: 0 },
            { id: 3, codigo: 'UNICO', tipo: 'monto', valor: '15.00', minimoCompra: null, minimoProductos: 2, usosMax: 1, inicio: null, fin: null, activo: true, usos: 1, descuentoTotal: 15 }
        ];
        globalThis.fetch = vi.fn((url, opciones = {}) => {
            if (url === '/api/cupones' && opciones.method === 'POST') return json({ id: 9, ...JSON.parse(opciones.body) }, true, 201);
            if (url === '/api/cupones') return json(cupones);
            return json({}, false, 404);
        });
    });

    it('lista los cupones con su valor, condiciones, estado y usos', async () => {
        renderAdmin(<AdminCupones />);
        const fila = (await screen.findByText('VERANO10')).closest('tr');
        expect(within(fila).getByText('10 %')).toBeInTheDocument();
        expect(within(fila).getByText('Mínimo S/ 100.00')).toBeInTheDocument();
        expect(within(fila).getByText('Vigente')).toBeInTheDocument();
        expect(within(fila).getByText('− S/ 45.00')).toBeInTheDocument();
        expect(within(screen.getByText('VIEJO').closest('tr')).getByText('Caducado')).toBeInTheDocument();
        expect(within(screen.getByText('UNICO').closest('tr')).getByText('Agotado')).toBeInTheDocument();
        expect(within(screen.getByText('UNICO').closest('tr')).getByText('Mínimo 2 productos')).toBeInTheDocument();
    });

    it('crea un cupón enviando los campos opcionales vacíos como null', async () => {
        renderAdmin(<AdminCupones />);
        fireEvent.click(await screen.findByText('+ Nuevo cupón'));
        fireEvent.change(screen.getByLabelText('Código'), { target: { value: 'bienvenida' } });
        fireEvent.change(screen.getByLabelText('Descuento (%)'), { target: { value: '15' } });
        // submit directo: happy-dom valida mal step="0.01" (en navegadores reales es válido)
        fireEvent.submit(screen.getByText('Guardar cupón').closest('form'));
        await waitFor(() => expect(llamada('/api/cupones', 'POST')).toBeDefined());
        expect(JSON.parse(llamada('/api/cupones', 'POST')[1].body)).toEqual({
            codigo: 'BIENVENIDA', tipo: 'porcentaje', valor: 15, minimoCompra: null, minimoProductos: null, usosMax: null, inicio: null, fin: null, activo: true
        });
    });
});

describe('Panel admin: Reseñas', () => {
    beforeEach(() => {
        globalThis.fetch = vi.fn((url, opciones = {}) => {
            if (url === '/api/resenas/4' && opciones.method === 'PATCH') return json({ message: 'Reseña publicada' });
            if (url === '/api/resenas?estado=pendiente') {
                return json([{ id: 4, calificacion: 4, comentario: 'Muy cómodas', aprobada: false, producto: { id: 1, nombre: 'Gafa Playa' }, usuario: { nombre: 'Lucía', email: 'lucia@test.local' } }]);
            }
            return json([]);
        });
    });

    it('muestra las pendientes y permite publicarlas', async () => {
        renderAdmin(<AdminResenas />);
        const fila = (await screen.findByText('Muy cómodas')).closest('tr');
        expect(within(fila).getByText('Pendiente')).toBeInTheDocument();
        fireEvent.click(within(fila).getByText('Publicar'));
        await waitFor(() => expect(llamada('/api/resenas/4', 'PATCH')).toBeDefined());
        expect(JSON.parse(llamada('/api/resenas/4', 'PATCH')[1].body)).toEqual({ aprobada: true });
    });

    it('el filtro "Publicadas" pide solo las aprobadas', async () => {
        renderAdmin(<AdminResenas />);
        fireEvent.click(await screen.findByText('Publicadas'));
        await waitFor(() => expect(globalThis.fetch.mock.calls.some(([u]) => u === '/api/resenas?estado=aprobada')).toBe(true));
    });
});
