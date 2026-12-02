import { describe, it, expect } from 'vitest';
import { imagenOptimizada } from './imagenOptimizada.js';

const URL_CLD = 'https://res.cloudinary.com/demo/image/upload/v1795395501/lecco/gafa.png';

describe('imagenOptimizada', () => {
    it('añade formato, calidad y ancho máximo a las imágenes de Cloudinary', () => {
        expect(imagenOptimizada(URL_CLD, 600))
            .toBe('https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_600/v1795395501/lecco/gafa.png');
    });
    it('no toca otras URLs, vídeos, valores vacíos ni imágenes ya transformadas', () => {
        expect(imagenOptimizada('/portadaInicio.jpg')).toBe('/portadaInicio.jpg');
        expect(imagenOptimizada('https://res.cloudinary.com/demo/video/upload/v1/a.mp4')).toBe('https://res.cloudinary.com/demo/video/upload/v1/a.mp4');
        expect(imagenOptimizada(null)).toBe(null);
        expect(imagenOptimizada('en proceso')).toBe('en proceso');
        const transformada = 'https://res.cloudinary.com/demo/image/upload/w_300,c_fill/v1/a.png';
        expect(imagenOptimizada(transformada)).toBe(transformada);
    });
});
