import { Suspense } from 'react';
import RestablecerPassword from '../../PaginaPerfil/RestablecerPassword.jsx';

export const metadata = {
    title: 'Restablecer contraseña',
    robots: { index: false, follow: false }
};

export default function PaginaRestablecerPassword() {
    return (
        <Suspense fallback={null}>
            <RestablecerPassword />
        </Suspense>
    );
}
