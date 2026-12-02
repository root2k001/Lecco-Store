import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../context/ToastContext';
import { AuthProvider } from '../context/AuthContext';
import AuthModal from '../Compartidos/AuthModal/AuthModal.jsx';
import RestablecerPassword from './RestablecerPassword.jsx';

let parametros = new URLSearchParams();
vi.mock('next/navigation', () => ({ useSearchParams: () => parametros }));

const json = (data, ok = true, status = ok ? 200 : 400) => Promise.resolve({
    ok, status, headers: { get: () => 'application/json' }, json: () => Promise.resolve(data)
});
const cuerpoDe = (ruta) => {
    const llamada = globalThis.fetch.mock.calls.find(([url]) => url === ruta);
    return llamada ? JSON.parse(llamada[1].body) : undefined;
};
const conProveedores = (ui) => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider><AuthProvider>{ui}</AuthProvider></ToastProvider>
    </QueryClientProvider>
);

describe('Recuperar contraseña', () => {
    beforeEach(() => {
        globalThis.fetch = vi.fn((url) => {
            if (url === '/api/usuarios/olvide-password') return json({ message: 'Si el correo está registrado, te enviamos un enlace.' });
            if (url === '/api/usuarios/restablecer-password') return json({ message: 'Contraseña actualizada. Ya puedes iniciar sesión.' });
            return json({ error: 'No autorizado' }, false, 401);
        });
    });

    it('desde el login se pide el enlace solo con el correo', async () => {
        conProveedores(<AuthModal onClose={() => {}} onSuccess={() => {}} />);
        fireEvent.click(screen.getByText('¿Olvidaste tu contraseña?'));
        expect(screen.queryByText('Contraseña')).not.toBeInTheDocument();
        fireEvent.change(screen.getByText('Correo Electrónico').parentElement.querySelector('input'), { target: { value: 'ana@test.local' } });
        fireEvent.click(screen.getByText('Enviar enlace'));
        expect(await screen.findByText(/te enviamos un enlace/)).toHaveAttribute('role', 'status');
        expect(cuerpoDe('/api/usuarios/olvide-password')).toEqual({ email: 'ana@test.local' });
    });

    it('la página del enlace exige que las contraseñas coincidan y envía el token', async () => {
        parametros = new URLSearchParams({ token: 'a'.repeat(64) });
        render(<RestablecerPassword />);
        fireEvent.change(screen.getByLabelText('Nueva contraseña'), { target: { value: 'Nueva12345' } });
        fireEvent.change(screen.getByLabelText('Repite la contraseña'), { target: { value: 'Otra12345' } });
        fireEvent.click(screen.getByText('Guardar contraseña'));
        expect(await screen.findByRole('alert')).toHaveTextContent('no coinciden');
        expect(globalThis.fetch).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText('Repite la contraseña'), { target: { value: 'Nueva12345' } });
        fireEvent.click(screen.getByText('Guardar contraseña'));
        expect(await screen.findByRole('status')).toHaveTextContent('Contraseña actualizada');
        expect(cuerpoDe('/api/usuarios/restablecer-password')).toEqual({ token: 'a'.repeat(64), password: 'Nueva12345' });
    });

    it('sin token muestra que el enlace no es válido', () => {
        parametros = new URLSearchParams();
        render(<RestablecerPassword />);
        expect(screen.getByRole('alert')).toHaveTextContent('no es válido');
    });
});
