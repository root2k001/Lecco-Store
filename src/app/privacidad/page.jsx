import Privacidad from '../../PaginaInformacion/Privacidad.jsx';

export const metadata = {
    title: 'Política de privacidad',
    description: 'Cómo Lecco trata tus datos personales: qué datos recogemos, para qué, con quién los compartimos y cómo ejercer tus derechos.',
    alternates: { canonical: '/privacidad' },
    openGraph: { url: '/privacidad', title: 'Política de privacidad | Lecco Store' }
};

export default function PaginaPrivacidad() {
    return <Privacidad />;
}
