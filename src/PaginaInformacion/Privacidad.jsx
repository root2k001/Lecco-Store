import Cabecera from "../Compartidos/cabecera/cabecera";
import PiePagina from '../Compartidos/footer/Footer.jsx';

// Política de privacidad (Ley N.º 29733 y su reglamento, D.S. N.º 016-2024-JUS).
// Usa los estilos de Nosotros.css (hoja global importada en layout.jsx).
const CORREO = 'lecco-eyewear@lecco.pe';
const ACTUALIZADA = '2 de diciembre de 2026';

function Privacidad() {
    return (
        <div className="nosotros-page">
            <Cabecera />

            <div className="nosotros-hero">
                <h1>Política de privacidad</h1>
                <p>Cómo cuidamos tus datos personales</p>
            </div>

            <div className="nosotros-container">
                <section className="nosotros-seccion">
                    <p>Última actualización: {ACTUALIZADA}.</p>
                    <p>
                        En Lecco tratamos tus datos personales conforme a la Ley N.º 29733, Ley de
                        Protección de Datos Personales, y su reglamento. Aquí te explicamos qué datos
                        recogemos, para qué los usamos, con quién los compartimos y cómo ejercer tus derechos.
                    </p>
                </section>

                <section className="nosotros-seccion">
                    <h2>Responsable</h2>
                    <p>
                        Lecco, tienda online de lentes con sede en Lima, Perú. Para cualquier consulta sobre
                        tus datos escríbenos a <a href={`mailto:${CORREO}`}>{CORREO}</a>.
                    </p>
                </section>

                <section className="nosotros-seccion">
                    <h2>Qué datos recogemos</h2>
                    <ul>
                        <li><strong>Cuenta:</strong> nombre, correo electrónico y contraseña (guardada cifrada).</li>
                        <li><strong>Pedidos:</strong> productos comprados, dirección de envío, teléfono e importe. Los datos de tu tarjeta los gestiona directamente Mercado Pago; nosotros no los vemos ni los guardamos.</li>
                        <li><strong>Newsletter:</strong> tu correo electrónico y, si lo indicas, tu nombre.</li>
                        <li><strong>Datos técnicos:</strong> cookies necesarias para mantener tu sesión y tu carrito, y registros de errores para que la web funcione bien.</li>
                    </ul>
                </section>

                <section className="nosotros-seccion">
                    <h2>Para qué los usamos</h2>
                    <ul>
                        <li>Gestionar tu cuenta, procesar tus pedidos, enviarlos y atender tus consultas.</li>
                        <li>Enviarte correos sobre tus pedidos (confirmaciones y avisos de envío).</li>
                        <li>
                            <strong>Solo si lo aceptas expresamente:</strong> enviarte ofertas, novedades y nuevas
                            colecciones por correo. Para suscribirte marcas una casilla y confirmas desde un correo
                            que te enviamos (doble confirmación). No es obligatorio para comprar.
                        </li>
                    </ul>
                    <p>No vendemos ni alquilamos tus datos a nadie.</p>
                </section>

                <section className="nosotros-seccion">
                    <h2>Con quién los compartimos</h2>
                    <p>Solo con los proveedores que necesitamos para operar la tienda, que tratan los datos por encargo nuestro:</p>
                    <ul>
                        <li><strong>Brevo</strong> (Francia): envío de correos comerciales y gestión de suscriptores.</li>
                        <li><strong>Mercado Pago</strong>: procesamiento de pagos.</li>
                        <li><strong>Resend</strong>: envío de correos de pedidos y de cuenta.</li>
                        <li><strong>Vercel, Render y Neon</strong>: alojamiento de la web, del servidor y de la base de datos.</li>
                        <li><strong>Sentry</strong>: registro de errores técnicos de la web.</li>
                    </ul>
                    <p>
                        Algunos de estos proveedores guardan los datos fuera del Perú (por ejemplo, en Estados Unidos
                        o la Unión Europea). Al usar nuestra web y aceptar esta política consientes esa transferencia,
                        necesaria para prestarte el servicio.
                    </p>
                </section>

                <section className="nosotros-seccion">
                    <h2>Cuánto tiempo los guardamos</h2>
                    <p>
                        Los datos de tu cuenta y tus pedidos, mientras tengas la cuenta y durante el tiempo que exijan
                        las obligaciones legales y tributarias. Tu correo de la newsletter, hasta que te des de baja.
                    </p>
                </section>

                <section className="nosotros-seccion">
                    <h2>Tus derechos</h2>
                    <ul>
                        <li>
                            <strong>Darte de baja de los correos comerciales:</strong> en cualquier momento, con el enlace
                            que aparece al final de cada correo o desmarcando la casilla en tu perfil.
                        </li>
                        <li>
                            <strong>Acceso, rectificación, cancelación y oposición:</strong> escríbenos
                            a <a href={`mailto:${CORREO}`}>{CORREO}</a> indicando qué solicitas. Te responderemos en los
                            plazos que fija la ley.
                        </li>
                        <li>
                            Si consideras que no hemos atendido tu solicitud, puedes acudir a la Autoridad Nacional de
                            Protección de Datos Personales del Ministerio de Justicia y Derechos Humanos.
                        </li>
                    </ul>
                </section>

                <section className="nosotros-seccion">
                    <h2>Seguridad</h2>
                    <p>
                        Usamos conexiones cifradas (HTTPS), guardamos las contraseñas cifradas y limitamos el acceso a
                        los datos a lo necesario para operar la tienda.
                    </p>
                </section>

                <section className="nosotros-seccion">
                    <h2>Cambios en esta política</h2>
                    <p>
                        Si cambiamos esta política, publicaremos la nueva versión en esta página con su fecha de
                        actualización.
                    </p>
                </section>
            </div>

            <PiePagina />
        </div>
    )
}

export default Privacidad
