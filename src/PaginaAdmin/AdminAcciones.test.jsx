import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../context/ToastContext';
import AdminCampanas from './AdminCampanas.jsx';
import AdminPedidos from './AdminPedidos.jsx';
import AdminProductos from './AdminProductos.jsx';

// Acciones del panel admin: sin diálogos nativos del navegador (alert/confirm), con avisos
// propios, y con la cookie de sesión enviada correctamente (credentials fuera de headers).
const json = (data, ok = true, status = ok ? 200 : 400) => Promise.resolve({
    ok, status, json: () => Promise.resolve(data)
});

const conProviders = (ui) => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider>{ui}</ToastProvider>
    </QueryClientProvider>
);

const opcionesDe = (url, metodo) => globalThis.fetch.mock.calls
    .find(([u, o = {}]) => u === url && o.method === metodo)?.[1];

let alerta;
let confirmar;
beforeEach(() => {
    // happy-dom no implementa los diálogos nativos: se simulan para comprobar que NO se usan
    alerta = vi.fn();
    confirmar = vi.fn(() => true);
    vi.stubGlobal('alert', alerta);
    vi.stubGlobal('confirm', confirmar);
    window.alert = alerta;
    window.confirm = confirmar;
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Campañas: eliminar', () => {
    const campana = {
        id: 1, slug: 'verano', titulo: 'Verano', activa: true, descripcion: null, banner: null,
        inicio: new Date(Date.now() - 864e5).toISOString(), fin: new Date(Date.now() + 864e5).toISOString(),
        productos: []
    };

    const mockApi = (borrarOk) => vi.fn((url, o = {}) => {
        if (url === '/api/campanas/1' && o.method === 'DELETE') return json({}, borrarOk, borrarOk ? 200 : 500);
        if (url === '/api/campanas') return json([campana]);
        if (url.startsWith('/api/productos')) return json({ productos: [], totalPages: 1 });
        return json({});
    });

    it('pide confirmación con un diálogo propio; Cancelar no borra nada', async () => {
        globalThis.fetch = mockApi(true);
        conProviders(<AdminCampanas />);
        fireEvent.click(within((await screen.findByText('Verano')).closest('tr')).getByText('Eliminar'));

        const dialogo = screen.getByRole('alertdialog');
        expect(dialogo).toHaveTextContent('¿Eliminar la campaña "Verano"?');
        expect(confirmar).not.toHaveBeenCalled();

        fireEvent.click(within(dialogo).getByText('Cancelar'));
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(opcionesDe('/api/campanas/1', 'DELETE')).toBeUndefined();
    });

    it('Escape también cierra la confirmación', async () => {
        globalThis.fetch = mockApi(true);
        conProviders(<AdminCampanas />);
        fireEvent.click(within((await screen.findByText('Verano')).closest('tr')).getByText('Eliminar'));
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it('al confirmar borra con la sesión; si falla muestra un aviso (no alert)', async () => {
        globalThis.fetch = mockApi(false);
        conProviders(<AdminCampanas />);
        fireEvent.click(within((await screen.findByText('Verano')).closest('tr')).getByText('Eliminar'));
        fireEvent.click(within(screen.getByRole('alertdialog')).getByText('Eliminar'));

        expect(await screen.findByText('No se pudo eliminar la campaña.')).toBeInTheDocument();
        expect(opcionesDe('/api/campanas/1', 'DELETE').credentials).toBe('include');
        expect(alerta).not.toHaveBeenCalled();
    });
});

describe('Pedidos: selector de estado', () => {
    it('un pedido cancelado muestra "Cancelado"; uno activo ofrece "Cancelar Pedido"', () => {
        globalThis.fetch = vi.fn(() => json({}));
        const base = { total: '50', creadoEn: new Date().toISOString(), items: [] };
        conProviders(<AdminPedidos pedidos={[{ ...base, id: 1, estado: 'cancelado' }, { ...base, id: 2, estado: 'pendiente' }]} onReload={vi.fn()} />);
        const [cancelado, activo] = screen.getAllByRole('combobox').filter(s => s.className === 'admin-select-sm');
        expect(cancelado.selectedOptions[0].textContent).toBe('Cancelado');
        expect(within(activo).getByRole('option', { name: 'Cancelar Pedido' })).toBeInTheDocument();
    });
});

describe('Pedidos: cambiar estado', () => {
    const pedido = {
        id: 7, estado: 'pendiente', total: '150', creadoEn: new Date().toISOString(),
        usuario: { nombre: 'Ana', email: 'ana@test.pe' }, metodoPago: 'whatsapp', items: []
    };

    it('envía credentials como opción de fetch, no como cabecera HTTP', async () => {
        globalThis.fetch = vi.fn(() => json({}));
        const onReload = vi.fn();
        conProviders(<AdminPedidos pedidos={[pedido]} onReload={onReload} />);
        fireEvent.change(screen.getByDisplayValue('Pendiente'), { target: { value: 'enviado' } });

        await waitFor(() => expect(onReload).toHaveBeenCalled());
        const opciones = opcionesDe('/api/pedidos/admin/estado/7', 'PUT');
        expect(opciones.credentials).toBe('include');
        expect(opciones.headers).toEqual({ 'Content-Type': 'application/json' });
        expect(JSON.parse(opciones.body)).toEqual({ estado: 'enviado', motivo: null });
    });

    it('confirmar un entregado como prueba envía la sesión al endpoint de admin', async () => {
        globalThis.fetch = vi.fn(() => json({}));
        const onReload = vi.fn();
        const entregado = { ...pedido, id: 12, estado: 'entregado' };
        conProviders(<AdminPedidos pedidos={[entregado]} onReload={onReload} />);
        fireEvent.click(screen.getByLabelText('Pedido de prueba #12'));
        fireEvent.click(screen.getByText('Confirmar'));

        await waitFor(() => expect(onReload).toHaveBeenCalled());
        const opciones = opcionesDe('/api/pedidos/admin/prueba/12', 'PUT');
        expect(opciones.credentials).toBe('include');
        expect(JSON.parse(opciones.body)).toEqual({ esPrueba: true });
    });

    it('error del servidor → aviso en pantalla; cancelar sin motivo → aviso, sin petición', async () => {
        globalThis.fetch = vi.fn(() => json({}, false, 500));
        conProviders(<AdminPedidos pedidos={[pedido]} onReload={vi.fn()} />);

        fireEvent.change(screen.getByDisplayValue('Pendiente'), { target: { value: 'enviado' } });
        expect(await screen.findByText('Error al actualizar el estado')).toBeInTheDocument();

        globalThis.fetch.mockClear();
        fireEvent.change(screen.getByDisplayValue('Pendiente'), { target: { value: 'cancelado' } });
        fireEvent.click(screen.getByText('Cancelar pedido'));
        expect(screen.getByText('Por favor, ingresa un motivo para la cancelación.')).toBeInTheDocument();
        expect(globalThis.fetch).not.toHaveBeenCalled();
        expect(alerta).not.toHaveBeenCalled();
    });
});

describe('Productos: stock rápido', () => {
    it('envía la cookie de sesión y avisa si el servidor rechaza el cambio', async () => {
        globalThis.fetch = vi.fn(() => json({}, false, 403));
        const producto = { id: 3, nombre: 'Gafa Sol', precio: '100', genero: 'unisex', stock: 10, imagen: null };
        conProviders(<AdminProductos productos={[producto]} onReload={vi.fn()} />);

        const input = screen.getByDisplayValue('10');
        fireEvent.change(input, { target: { value: '4' } });
        fireEvent.blur(input);

        expect(await screen.findByText('No se pudo actualizar el stock')).toBeInTheDocument();
        const opciones = opcionesDe('/api/productos/3', 'PUT');
        expect(opciones.credentials).toBe('include');
        expect(opciones.headers).toEqual({ 'Content-Type': 'application/json' });
        expect(JSON.parse(opciones.body)).toEqual({ stock: 4, stockEsperado: 10 });
    });
});
