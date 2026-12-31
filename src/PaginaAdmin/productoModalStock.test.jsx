import { describe, it, expect, vi, afterEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ProductoModal } from './AdminModals.jsx';
import AdminProductos from './AdminProductos.jsx';
import { ToastProvider } from '../context/ToastContext';

const json = (data, ok = true, status = ok ? 200 : 400) => Promise.resolve({
    ok, status, json: () => Promise.resolve(data)
});

const producto = {
    id: 7, nombre: 'Satie 00', precio: 40, stock: 10, genero: 'unisex',
    color: 'negro', descripcion: '', imagen: '', imagenesAdicionales: [], videos: [],
    coleccion: false, sale: false, nuevosingresos: false
};

describe('ProductoModal: stock al editar', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('al guardar solo el nombre no envía el stock cargado al abrir el formulario', async () => {
        const fetchMock = vi.fn(() => json({ ...producto, nombre: 'Satie 01' }));
        vi.stubGlobal('fetch', fetchMock);
        const onSave = vi.fn();
        render(<ProductoModal producto={producto} onClose={vi.fn()} onSave={onSave} />);

        fireEvent.change(screen.getByPlaceholderText('Ej: Gafas Aviador Premium'), { target: { value: 'Satie 01' } });
        fireEvent.submit(screen.getByRole('button', { name: 'Guardar cambios' }).closest('form'));

        await waitFor(() => expect(onSave).toHaveBeenCalled());
        const cuerpo = JSON.parse(fetchMock.mock.calls[0][1].body);
        expect(cuerpo.nombre).toBe('Satie 01');
        expect(cuerpo).not.toHaveProperty('stock');
        expect(cuerpo).not.toHaveProperty('stockEsperado');
    });

    it('si el admin cambia el stock, envía el valor nuevo y el stock que había al abrir', async () => {
        const fetchMock = vi.fn(() => json({ ...producto, stock: 6 }));
        vi.stubGlobal('fetch', fetchMock);
        render(<ProductoModal producto={producto} onClose={vi.fn()} onSave={vi.fn()} />);

        fireEvent.change(screen.getByDisplayValue('10'), { target: { value: '6' } });
        fireEvent.submit(screen.getByRole('button', { name: 'Guardar cambios' }).closest('form'));

        await waitFor(() => expect(fetchMock).toHaveBeenCalled());
        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ stock: 6, stockEsperado: 10 });
    });

    it('si el stock cambió en el servidor, pide recargar con un mensaje claro', async () => {
        vi.stubGlobal('fetch', vi.fn(() => json({
            error: 'El stock cambió mientras editabas. Recarga el producto e inténtalo de nuevo.'
        }, false, 409)));
        render(<ProductoModal producto={producto} onClose={vi.fn()} onSave={vi.fn()} />);

        fireEvent.change(screen.getByDisplayValue('10'), { target: { value: '6' } });
        fireEvent.submit(screen.getByRole('button', { name: 'Guardar cambios' }).closest('form'));

        expect(await screen.findByText('El stock cambió mientras editabas. Recarga el producto e inténtalo de nuevo.')).toBeInTheDocument();
    });
});

describe('AdminProductos: reabrir tras un 409 de stock', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('después de un 409, al cerrar y reabrir el producto muestra el stock actual', async () => {
        const inicial = { ...producto, nombre: 'Satie 00', stock: 10 };
        vi.stubGlobal('fetch', vi.fn(() => json({
            error: 'El stock cambió mientras editabas. Recarga el producto e inténtalo de nuevo.'
        }, false, 409)));

        function Panel() {
            const [productos, setProductos] = useState([inicial]);
            return (
                <ToastProvider>
                    <AdminProductos
                        productos={productos}
                        onReload={() => setProductos([{ ...inicial, stock: 7 }])}
                    />
                </ToastProvider>
            );
        }

        render(<Panel />);
        fireEvent.click(screen.getByTitle('Editar producto'));
        fireEvent.change(document.querySelector('.admin-modal input[name="stock"]'), { target: { value: '6' } });
        fireEvent.submit(screen.getByRole('button', { name: 'Guardar cambios' }).closest('form'));
        expect(await screen.findByText('El stock cambió mientras editabas. Recarga el producto e inténtalo de nuevo.')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
        fireEvent.click(screen.getByTitle('Editar producto'));
        expect(document.querySelector('.admin-modal input[name="stock"]')).toHaveValue(7);
    });
});
