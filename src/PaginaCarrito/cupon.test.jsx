import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import Carrito from './Carrito.jsx';
import { renderConProviders } from '../test/renderRuta.jsx';

const json = (data, ok = true, status = ok ? 200 : 400) => Promise.resolve({
    ok, status, headers: { get: () => 'application/json' }, json: () => Promise.resolve(data)
});

// API simulada: VERANO10 = 10 % del subtotal enviado; cualquier otro código no existe
const mockApi = () => vi.fn((url, opciones) => {
    if (url === '/api/pedidos/metodos-pago') return json({ whatsapp: true, mercadopago: false });
    if (url === '/api/cupones/validar') {
        const { codigo, subtotal } = JSON.parse(opciones.body);
        return codigo === 'VERANO10'
            ? json({ codigo, tipo: 'porcentaje', valor: 10, descuento: subtotal / 10 })
            : json({ error: 'El cupón no existe o no está activo.' }, false);
    }
    if (url === '/api/pedidos') return json({ pedido: { id: 5, total: '270.00', descuento: '30.00', cuponCodigo: 'VERANO10' } }, true, 201);
    return json({ error: 'No autorizado' }, false, 401);
});

const cuerpoPedido = () => JSON.parse(globalThis.fetch.mock.calls.find(([url]) => url === '/api/pedidos')[1].body);

describe('Cupón de descuento en el carrito', () => {
    beforeEach(() => {
        localStorage.clear();
        localStorage.setItem('carrito-lecco', JSON.stringify([{ id: 10, name: 'Gafa Playa', price: 150, quantity: 2, stock: 5 }]));
        globalThis.fetch = mockApi();
        vi.stubGlobal('open', vi.fn());
    });
    afterEach(() => vi.unstubAllGlobals());

    const aplicar = async (codigo) => {
        fireEvent.change(await screen.findByLabelText('Código de descuento'), { target: { value: codigo } });
        fireEvent.click(screen.getByText('Aplicar'));
    };

    it('aplica el cupón, muestra el descuento y lo envía con el pedido', async () => {
        renderConProviders(<Carrito />);
        await aplicar('verano10');
        expect(await screen.findByText('Descuento (VERANO10)')).toBeInTheDocument();
        // El servidor necesita las unidades para los cupones con mínimo de productos
        const consulta = JSON.parse(globalThis.fetch.mock.calls.find(([url]) => url === '/api/cupones/validar')[1].body);
        expect(consulta).toMatchObject({ subtotal: 300, unidades: 2 });
        expect(screen.getByText('− S/ 30')).toBeInTheDocument();
        expect(screen.getByText('S/ 270')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Proceder al Pago'));
        fireEvent.change(screen.getByPlaceholderText('Dirección completa'), { target: { value: 'Av. Sol 123' } });
        fireEvent.change(screen.getByPlaceholderText('Ciudad'), { target: { value: 'Lima' } });
        fireEvent.change(screen.getByPlaceholderText('C.P.'), { target: { value: '15001' } });
        fireEvent.change(screen.getByPlaceholderText('Teléfono'), { target: { value: '999999999' } });
        fireEvent.click(screen.getByText('Confirmar por WhatsApp'));

        await waitFor(() => expect(cuerpoPedido().cupon).toBe('VERANO10'));
        // El mensaje de WhatsApp usa los importes confirmados por el servidor
        await waitFor(() => expect(window.open).toHaveBeenCalled());
        const mensaje = decodeURIComponent(window.open.mock.calls[0][0]);
        expect(mensaje).toContain('Descuento (VERANO10)');
        expect(mensaje).toContain('Total: S/ 270');
    });

    it('un código inválido muestra el motivo y no aplica descuento', async () => {
        renderConProviders(<Carrito />);
        await aplicar('FALSO');
        expect(await screen.findByText('El cupón no existe o no está activo.')).toBeInTheDocument();
        expect(screen.queryByText(/Descuento \(/)).not.toBeInTheDocument();
    });
});
