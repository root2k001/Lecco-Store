'use client';

import { useRef, useState } from 'react';

/**
 * Carrusel horizontal que se arrastra con el mouse (en pantallas táctiles basta el scroll nativo).
 * Lo usan las colecciones de Inicio y los favoritos del carrito.
 *
 * Uso: const { pistaRef, arrastrando, manejadores } = useCarruselArrastrable();
 *      <div ref={pistaRef} {...manejadores} className={arrastrando ? 'arrastrando' : ''}>
 */
export function useCarruselArrastrable() {
  const pistaRef = useRef(null);
  const [arrastrando, setArrastrando] = useState(false);
  const estadoArrastre = useRef({
    activo: false,
    inicioX: 0,
    scrollInicial: 0,
    seMovio: false,
  });

  const onMouseDown = (e) => {
    const pista = pistaRef.current;
    if (!pista) return;

    estadoArrastre.current = {
      activo: true,
      inicioX: e.pageX - pista.offsetLeft,
      scrollInicial: pista.scrollLeft,
      seMovio: false,
    };
    setArrastrando(true);
  };

  const onMouseMove = (e) => {
    if (!estadoArrastre.current.activo) return;
    const pista = pistaRef.current;
    if (!pista) return;

    e.preventDefault();
    const x = e.pageX - pista.offsetLeft;
    const distancia = x - estadoArrastre.current.inicioX;

    // Si se desplazó más de 5px, se considera arrastre y no un clic normal
    if (Math.abs(distancia) > 5) {
      estadoArrastre.current.seMovio = true;
    }

    pista.scrollLeft = estadoArrastre.current.scrollInicial - distancia * 1.2;
  };

  const detenerArrastre = () => {
    if (!estadoArrastre.current.activo) return;
    estadoArrastre.current.activo = false;
    setArrastrando(false);
  };

  // Evita que un arrastre dispare el clic de la tarjeta o de sus botones
  const onClickCapture = (e) => {
    if (estadoArrastre.current.seMovio) {
      e.preventDefault();
      e.stopPropagation();
      estadoArrastre.current.seMovio = false;
    }
  };

  return {
    pistaRef,
    arrastrando,
    manejadores: { onMouseDown, onMouseMove, onMouseUp: detenerArrastre, onMouseLeave: detenerArrastre, onClickCapture },
  };
}
