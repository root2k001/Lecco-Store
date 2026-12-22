'use client';

import { useState, useEffect, useMemo, Suspense } from 'react';
import { imagenOptimizada, ANCHO } from '../lib/imagenOptimizada.js';
import { useCarruselArrastrable } from '../lib/useCarruselArrastrable.js';
import Link from 'next/link';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { useToast } from '../context/ToastContext';
import { useQuery } from '@tanstack/react-query';
import { CLAVE_CAMPANAS_ACTIVAS, obtenerCampanasActivas, obtenerProductosDeCampana } from '../utils/campanasApi.js';
import Cabecera from '../Compartidos/cabecera/cabecera';
import PiePagina from '../Compartidos/footer/Footer';
import DetalleProducto from '../PaginaCatalogo/DetallesProductos/DetallesProductos.jsx';
import { mapearProducto } from '../PaginaCatalogo/mapearProducto.js';
import styles from './Inicio.module.css';


// Agrupa los productos con foto por familia (primera palabra del nombre: "Satie 05" → "Satie")
const obtenerFamilias = (lista) => {
  const familias = new Map();
  (Array.isArray(lista) ? lista : []).forEach((p) => {
    const nombre = p.nombre?.trim().split(/\s+/)[0];
    if (!nombre || !p.imagen || p.imagen === 'en proceso') return;
    const clave = nombre.toLowerCase();
    if (!familias.has(clave)) familias.set(clave, { clave, nombre, imagenes: [] });
    familias.get(clave).imagenes.push(p.imagen);
  });
  // Primero las familias con más modelos
  return [...familias.values()].sort((a, b) => b.imagenes.length - a.imagenes.length);
};

// Mientras no hay productos: tres tarjetas vacías que llevan al catálogo
const FAMILIAS_VACIAS = [1, 2, 3].map((clave) => ({ clave, nombre: '', imagenes: [] }));

function CategoriaCarrusel({ imagenes, fallbackClass }) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (!imagenes || imagenes.length <= 1) return;
    // Rota la imagen cada 3 segundos
    const interval = setInterval(() => {
      setIdx(prev => (prev + 1) % imagenes.length);
    }, 3000);
    return () => clearInterval(interval);
  }, [imagenes]);

  if (!imagenes || imagenes.length === 0) {
    return <div className={`${styles['categoria-img-placeholder']} ${styles[fallbackClass] || ''}`}></div>;
  }

  return (
    <div className={styles['categoria-carrusel-container']}>
      {imagenes.map((img, i) => (
        <img
          key={i}
          src={imagenOptimizada(img, ANCHO.detalle)}
          alt=""
          className={`${styles['categoria-carrusel-img']} ${i === idx ? styles['active'] : ''}`}
        />
      ))}
    </div>
  );
}

// Al confirmar la newsletter, Brevo redirige a /?suscripcion=confirmada.
// Va aparte (dentro de Suspense) porque useSearchParams impediría prerenderizar la página.
function AvisoSuscripcion() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { addToast } = useToast();
  useEffect(() => {
    if (searchParams.get('suscripcion') === 'confirmada') {
      addToast('¡Suscripción confirmada! Te avisaremos de ofertas y nuevas colecciones.', 'success');
      router.replace(pathname, { scroll: false });
    }
  }, [searchParams, router, pathname, addToast]);
  return null;
}

function CarruselProductos({ titulo, productos, loading, enlaceRuta = '/Lentes', onSeleccionarProducto }) {
  const { pistaRef: pistaCarruselRef, arrastrando, manejadores: manejadoresArrastre } = useCarruselArrastrable();

  if (!loading && (!productos || productos.length === 0)) return null;

  return (
    <section className={styles['seccion-coleccion']}>
      <div className={styles['encabezado-coleccion']}>
        <h2 className={styles['titulo-coleccion']}>{titulo}</h2>
        <Link href={enlaceRuta} className={styles['enlace-ver-todo']}>
          Ver todos
        </Link>
      </div>

      <div className={styles['contenedor-carrusel']}>
        {loading ? (
          <div className={styles['pista-carrusel']}>
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className={styles['tarjeta-coleccion']}>
                <div className={styles['esqueleto-celda']} />
              </div>
            ))}
          </div>
        ) : (
          <div
            ref={pistaCarruselRef}
            {...manejadoresArrastre}
            className={`${styles['pista-carrusel']} ${arrastrando ? styles['arrastrando'] : ''
              }`}
          >
            {productos.map((prod) => (
              // Al hacer clic se abre directamente el detalle del producto
              <div
                key={prod.id}
                role="button"
                tabIndex={0}
                aria-label={`Ver ${prod.nombre}`}
                draggable={false}
                className={styles['tarjeta-coleccion']}
                onClick={() => onSeleccionarProducto(prod)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSeleccionarProducto(prod);
                  }
                }}
              >
                <div className={styles['contenedor-imagen-coleccion']}>
                  {prod.imagen && prod.imagen !== 'en proceso' ? (
                    <img
                      src={imagenOptimizada(prod.imagen, ANCHO.tarjeta)}
                      alt={prod.nombre}
                      loading="lazy"
                      draggable={false}
                    />
                  ) : (
                    <div className={styles['marcador-imagen']} aria-hidden="true" />
                  )}
                </div>

                <div className={styles['info-coleccion']}>
                  <h3>{prod.nombre}</h3>
                  <span>S/ {Number(prod.precio).toLocaleString('es-PE')}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

// datosIniciales: listas precargadas en el servidor (SSR). Si faltan, se piden en el cliente.
function Inicio({ datosIniciales = null }) {
  const [todosLosProductos, setTodosLosProductos] = useState(datosIniciales?.general ?? []);
  // 12 productos para que el carrusel de Nuevos Ingresos tenga recorrido horizontal
  const [productosDestacados, setProductosDestacados] = useState((datosIniciales?.general ?? []).slice(0, 12));
  const [loading, setLoading] = useState(!datosIniciales);
  const [productosColeccion, setProductosColeccion] = useState(datosIniciales?.coleccion ?? []);
  const [productosSale, setProductosSale] = useState(datosIniciales?.sale ?? []);
  // Producto abierto en el detalle (null = cerrado)
  const [productoSeleccionado, setProductoSeleccionado] = useState(null);
  const abrirDetalle = (prod) => setProductoSeleccionado(mapearProducto(prod));
  const familias = useMemo(() => {
    const conFoto = obtenerFamilias(todosLosProductos).slice(0, 3);
    return conFoto.length > 0 ? conFoto : FAMILIAS_VACIAS;
  }, [todosLosProductos]);
  // La pestaña Colección ya no existe: sus productos llevan al catálogo completo
  const router = useRouter();
  const irALentes = () => router.push('/Lentes');

  // Campaña vigente (ej. Colección de Verano): se destaca con su propio carrusel
  const { data: campanasActivas = [] } = useQuery({
    queryKey: CLAVE_CAMPANAS_ACTIVAS,
    queryFn: () => obtenerCampanasActivas(),
    staleTime: 5 * 60 * 1000
  });
  const campanaDestacada = campanasActivas[0];
  const { data: productosCampana = [], isPending: cargandoCampana } = useQuery({
    queryKey: ['productos', 'campana-inicio', campanaDestacada?.slug],
    queryFn: () => obtenerProductosDeCampana(campanaDestacada.slug),
    enabled: Boolean(campanaDestacada),
    staleTime: 60 * 1000
  });

  useEffect(() => {
    if (datosIniciales) return; // ya vienen renderizados desde el servidor
    const fetchProductos = async () => {
      try {
        const [resGeneral, resColeccion, resSale] = await Promise.all([
          fetch('/api/productos?page=1&limit=50'),
          fetch('/api/productos?coleccion=true&page=1&limit=20'),
          fetch('/api/productos?sale=true&page=1&limit=20')
        ]);

        const dataGeneral = await resGeneral.json();
        const lista = dataGeneral.productos || dataGeneral;
        setTodosLosProductos(lista);

        // 12 productos para que el carrusel de Nuevos Ingresos tenga recorrido horizontal
        setProductosDestacados(lista.slice(0, 12));

        const dataColeccion = await resColeccion.json();
        setProductosColeccion(dataColeccion.productos || dataColeccion);

        const dataSale = await resSale.json();
        setProductosSale(dataSale.productos || dataSale);
      } catch (err) {
        console.error('Error cargando productos', err);
      } finally {
        setLoading(false);
      }
    };
    fetchProductos();
  }, [datosIniciales]);


  return (
    <div className={styles['inicio-pagina']}>
      <Cabecera />
      <Suspense fallback={null}>
        <AvisoSuscripcion />
      </Suspense>

      {/* HERO SECTION */}
      <section className={styles['hero-section']}>
        <div className={styles['hero-content']}>
          <span className={styles['hero-temporada']}>Verano</span>
          <div>
            <h1 className={styles['hero-title']}>Satie 05</h1>
            <Link href="/Lentes" className={styles['hero-btn']}>Ver lentes</Link>
          </div>
        </div>
        <img
          src="/portada-satie-05.jpg"
          alt="Modelo con los lentes de sol Satie 05"
          className={styles['hero-imagen']}
          width={768}
          height={1024}
          fetchPriority="high"
        />
      </section>



      {/* CATEGORIES SECTION */}
      <section>
        <h2 className={styles['section-title']}>Encuentra tu estilo</h2>
        <div className={styles['categorias-grid']}>
          {familias.map(({ clave, nombre, imagenes }) => (
            <Link
              key={clave}
              href={nombre ? `/Lentes?q=${encodeURIComponent(nombre)}` : '/Lentes'}
              className={styles['categoria-card']}
            >
              <CategoriaCarrusel imagenes={imagenes} fallbackClass="unisex-bg" />
              <div className={styles['categoria-info']}>
                <h3>{nombre}</h3>
                <span className={styles['categoria-link']}>Explorar →</span>
              </div>
            </Link>
          ))}
        </div>
      </section>


      {/* CARRUSEL DE LA CAMPAÑA VIGENTE */}
      {campanaDestacada && (
        <CarruselProductos
          titulo={campanaDestacada.titulo}
          enlaceRuta={`/campanas/${campanaDestacada.slug}`}
          productos={productosCampana}
          loading={cargandoCampana}
          onSeleccionarProducto={abrirDetalle}
        />
      )}

      {/* CARRUSEL NUEVOS INGRESOS */}
      <CarruselProductos
        titulo="Nuevos Ingresos"
        enlaceRuta="/Lentes"
        productos={productosDestacados}
        loading={loading}
        onSeleccionarProducto={abrirDetalle}
      />

      {/* CARRUSEL COLECCIÓN */}
      <CarruselProductos
        titulo="Colección"
        enlaceRuta="/Lentes"
        productos={productosColeccion}
        loading={loading}
        onSeleccionarProducto={irALentes}
      />

      {/* CARRUSEL SALE */}
      <CarruselProductos
        titulo="Sale"
        enlaceRuta="/Sale"
        productos={productosSale}
        loading={loading}
        onSeleccionarProducto={abrirDetalle}
      />

      <PiePagina />

      {productoSeleccionado && (
        <DetalleProducto
          producto={productoSeleccionado}
          onCerrar={() => setProductoSeleccionado(null)}
        />
      )}
    </div>
  );
}

export default Inicio;