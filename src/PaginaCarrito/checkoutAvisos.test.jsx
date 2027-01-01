import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import Carrito from './Carrito.jsx';
import { renderConProviders } from '../test/renderRuta.jsx';

// Checkout por WhatsApp: si el navegador bloquea la ventana emergente el cliente aún puede
// abrir el chat, y los errores se muestran con un aviso propio (no alert()).
const json = (data, ok = true, status = ok ? 200 : 400) => Promise.resolve({
    ok, status, headers: { get: () => 'application/json' }, json: () => Promise.resolve(data)
});

const llenarEnvio = () => {
    fireEvent.change(screen.getByPlaceholderText('Dirección completa'), { target: { value: 'Av. Sol 123' } });
    fireEvent.change(screen.getByPlaceholderText('Ciudad'), { target: { value: 'Lima' } });
    fireEvent.change(screen.getByPlaceholderText('C.P.'), { target: { value: '15001' } });
    fireEvent.change(screen.getByPlaceholderText('Teléfono'), { target: { value: '999999999' } });
};

describe('Checkout por WhatsApp', () => {
    let abrir;
    let alerta;
    beforeEach(() => {
        localStorage.clear();
        localStorage.setItem('carrito-lecco', JSON.stringify([{ id: 10, name: 'Gafa Playa', price: 150, quantity: 1, stock: 5 }]));
        abrir = vi.fn(() => null); // como con noopener o con el pop-up bloqueado
        alerta = vi.fn();
        vi.stubGlobal('alert', alerta);
        window.open = abrir;
        window.alert = alerta;
        window.scrollTo = vi.fn();
    });
    afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

    it('pedido correcto: intenta abrir WhatsApp y deja un enlace de respaldo con el pedido', async () => {
        globalThis.fetch = vi.fn((url) => url === '/api/pedidos'
            ? json({ pedido: { id: 77 } }, true, 201)
            : json({ whatsapp: true, mercadopago: false }));
        renderConProviders(<Carrito />);
        fireEvent.click(await screen.findByText('Proceder al Pago'));
        llenarEnvio();
        fireEvent.click(screen.getByText('Confirmar por WhatsApp'));

        const enlace = await screen.findByText('Abrir el chat con tu pedido');
        expect(screen.getByText('¡Gracias por tu confianza!')).toBeInTheDocument();
        expect(abrir).toHaveBeenCalledTimes(1);
        const url = abrir.mock.calls[0][0];
        expect(url).toMatch(/^https:\/\/wa\.me\/\d*\?text=/);
        expect(decodeURIComponent(url)).toContain('Pedido #77');
        expect(enlace.getAttribute('href')).toBe(url);
        expect(enlace.getAttribute('rel')).toContain('noopener');
        // El mensaje y el enlace quedan a la vista aunque el formulario dejara la página desplazada
        expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    });

    it('muestra mensajes en español si faltan datos o el teléfono no es peruano', async () => {
        globalThis.fetch = vi.fn((url) => url === '/api/pedidos/metodos-pago'
            ? json({ whatsapp: true, mercadopago: false })
            : json({ error: 'no debería llamarse' }, false, 500));
        renderConProviders(<Carrito />);
        fireEvent.click(await screen.findByText('Proceder al Pago'));
        fireEvent.change(screen.getByPlaceholderText('Dirección completa'), { target: { value: '   ' } });
        fireEvent.change(screen.getByPlaceholderText('Ciudad'), { target: { value: '  ' } });
        fireEvent.change(screen.getByPlaceholderText('C.P.'), { target: { value: '15001' } });
        fireEvent.change(screen.getByPlaceholderText('Teléfono'), { target: { value: 'abcdefghi' } });
        fireEvent.click(screen.getByText('Confirmar por WhatsApp'));

        expect(await screen.findByText('Escribe la dirección de entrega.')).toBeInTheDocument();
        expect(screen.getByText('Escribe la ciudad o distrito de entrega.')).toBeInTheDocument();
        expect(screen.getByText(/celular de 9 dígitos o un fijo/)).toBeInTheDocument();
        expect(globalThis.fetch.mock.calls.some(([url]) => url === '/api/pedidos')).toBe(false);
    });

    it('si el servidor rechaza el pedido muestra un aviso y conserva el carrito', async () => {
        globalThis.fetch = vi.fn((url) => url === '/api/pedidos'
            ? json({ error: 'Stock insuficiente para Gafa Playa' }, false, 400)
            : json({ whatsapp: true, mercadopago: false }));
        vi.spyOn(console, 'error').mockImplementation(() => {});
        renderConProviders(<Carrito />);
        fireEvent.click(await screen.findByText('Proceder al Pago'));
        llenarEnvio();
        fireEvent.click(screen.getByText('Confirmar por WhatsApp'));

        expect(await screen.findByText('Stock insuficiente para Gafa Playa')).toBeInTheDocument();
        expect(alerta).not.toHaveBeenCalled();
        expect(abrir).not.toHaveBeenCalled();
        await waitFor(() => expect(JSON.parse(localStorage.getItem('carrito-lecco'))).toHaveLength(1));
    });
});
