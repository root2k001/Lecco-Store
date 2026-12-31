import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ToastProvider } from '../context/ToastContext';
import AdminMetricas from './AdminMetricas.jsx';
import AdminPedidos from './AdminPedidos.jsx';
import { ventasUltimos7Dias, enlaceWhatsAppCliente } from './pedidosAdmin.js';
import AdminProductos from './AdminProductos.jsx';

const DIA = 24 * 60 * 60 * 1000;
const hace = (dias) => new Date(Date.now() - dias * DIA).toISOString();
const pedido = (id, estado, extra = {}) => ({ id, estado, total: '40', creadoEn: hace(1), telefono: '900000000', items: [], ...extra });

describe('Panel: inicio', () => {
    beforeEach(() => {
        globalThis.fetch = vi.fn(() => Promise.resolve({
            ok: true, status: 200, json: () => Promise.resolve({
                ingresosTotales: 310, totalPedidos: 13, pedidosHoy: 0, totalClientes: 1, totalProductos: 19, totalMensajes: 0,
                pedidosPorEstado: { pendiente: 3, procesando: 1, enviado: 1, entregado: 2, cancelado: 7 },
                productosBajoStock: [{ id: 1, nombre: 'Satie 00', stock: 0 }], ventasPorCampana: []
            })
        }));
    });

    it('lo pendiente abre su pestaña ya filtrada', async () => {
        const onIrA = vi.fn();
        render(<AdminMetricas pedidos={[]} onIrA={onIrA} />);
        fireEvent.click(await screen.findByRole('button', { name: /3\s*Pedidos por confirmar/ }));
        expect(onIrA).toHaveBeenCalledWith('pedidos', 'pendiente');
        fireEvent.click(screen.getByRole('button', { name: /1\s*Modelo por reponer/ }));
        expect(onIrA).toHaveBeenLastCalledWith('productos');
    });

    it('las ventas de 7 días cuentan solo pedidos confirmados y recientes', () => {
        const pedidos = [pedido(1, 'entregado'), pedido(2, 'procesando'), pedido(3, 'pendiente'), pedido(4, 'cancelado'), pedido(5, 'enviado', { creadoEn: hace(8) })];
        expect(ventasUltimos7Dias(pedidos)).toBe(80);
    });
});

describe('Panel: pedidos', () => {
    it('arma el enlace de WhatsApp con el prefijo de Perú y lo omite sin un teléfono válido', () => {
        expect(enlaceWhatsAppCliente(pedido(8, 'pendiente'))).toMatch(/^https:\/\/wa\.me\/51900000000\?text=.*%238/);
        expect(enlaceWhatsAppCliente(pedido(8, 'pendiente', { telefono: '+51 900 000 000' }))).toContain('wa.me/51900000000');
        expect(enlaceWhatsAppCliente(pedido(8, 'pendiente', { telefono: '123' }))).toBeNull();
        expect(enlaceWhatsAppCliente(pedido(8, 'pendiente', { telefono: null }))).toBeNull();
        expect(enlaceWhatsAppCliente(pedido(8, 'pendiente', { telefono: '12345678' }))).toBeNull();
        expect(enlaceWhatsAppCliente(pedido(8, 'pendiente', { telefono: '+51 1 234 5678' }))).toBeNull();
        expect(enlaceWhatsAppCliente(pedido(8, 'pendiente', { telefono: '+51 51 234567' }))).toBeNull();
    });

    it('un pedido vencido invita a retomarlo, avisa si cambió el precio y no vuelve a pendiente', () => {
        const vencido = pedido(8, 'vencido', { items: [{ productoId: 1, cantidad: 1, precioUnit: '40', producto: { nombre: 'Satie 00', precio: '50' } }] });
        expect(decodeURIComponent(enlaceWhatsAppCliente(vencido))).toContain('¿Quieres retomarlo?');
        render(<ToastProvider><AdminPedidos pedidos={[vencido]} onReload={vi.fn()} /></ToastProvider>);
        const lista = screen.getByLabelText('Cambiar estado del pedido #8');
        expect(lista).toHaveValue('vencido');
        expect([...lista.options].map(o => o.value)).not.toContain('pendiente');
        fireEvent.click(screen.getByText('#8'));
        expect(screen.getByText('Precio actual: S/ 50')).toBeInTheDocument();
    });

    it('un segundo cambio mientras se guarda no se envía', () => {
        globalThis.fetch = vi.fn(() => new Promise(() => {}));
        render(<ToastProvider><AdminPedidos pedidos={[pedido(8, 'pendiente')]} onReload={vi.fn()} /></ToastProvider>);
        const lista = screen.getByLabelText('Cambiar estado del pedido #8');
        fireEvent.change(lista, { target: { value: 'procesando' } });
        fireEvent.change(lista, { target: { value: 'procesando' } });
        expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    });

    it('un entregado real queda bloqueado; si falta la marca se trata como real', () => {
        render(<ToastProvider><AdminPedidos pedidos={[pedido(9, 'entregado')]} onReload={vi.fn()} /></ToastProvider>);
        expect(screen.getByLabelText('Cambiar estado del pedido #9')).toBeDisabled();
        expect(screen.getByLabelText('Pedido de prueba #9')).not.toBeChecked();
    });

    it('un entregado de prueba sí puede cambiar de estado', () => {
        render(<ToastProvider><AdminPedidos pedidos={[pedido(10, 'entregado', { esPrueba: true })]} onReload={vi.fn()} /></ToastProvider>);
        expect(screen.getByLabelText('Cambiar estado del pedido #10')).not.toBeDisabled();
        expect(screen.getByLabelText('Pedido de prueba #10')).toBeChecked();
        expect(document.querySelector('.pedido-prueba-badge')).toHaveTextContent('Prueba');
    });

    it('marcar un entregado como prueba pide confirmación y no llama al servidor al volver', () => {
        globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
        render(<ToastProvider><AdminPedidos pedidos={[pedido(11, 'entregado')]} onReload={vi.fn()} /></ToastProvider>);
        fireEvent.click(screen.getByLabelText('Pedido de prueba #11'));
        expect(screen.getByText('Al marcarlo como prueba se podrá cambiar su estado.')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Volver'));
        expect(globalThis.fetch).not.toHaveBeenCalled();
        expect(screen.getByLabelText('Cambiar estado del pedido #11')).toBeDisabled();
    });
});

describe('Panel: productos', () => {
    const productos = [
        { id: 1, nombre: 'Satie 00', color: 'negro', precio: 40, stock: 4, genero: 'unisex' },
        { id: 2, nombre: 'Medici 02', color: 'marron', precio: 40, stock: 2, genero: 'unisex' },
        { id: 3, nombre: 'Caravaggio 00', color: 'negro', precio: 40, stock: 0, genero: 'unisex' }
    ];

    it('busca por nombre o color y solo alerta el stock que hay que reponer', () => {
        render(<ToastProvider><AdminProductos productos={productos} onReload={vi.fn()} /></ToastProvider>);
        expect(screen.getByLabelText('Stock de Satie 00')).not.toHaveClass('stock-bajo');
        expect(screen.getByLabelText('Stock de Medici 02')).toHaveClass('stock-bajo');
        expect(screen.getByText('Agotado')).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('Buscar productos'), { target: { value: 'marron' } });
        expect(screen.getByText('Medici 02')).toBeInTheDocument();
        expect(screen.queryByText('Satie 00')).toBeNull();
    });
});
