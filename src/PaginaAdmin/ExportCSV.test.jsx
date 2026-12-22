import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ExportCSV from './ExportCSV.jsx';

describe('ExportCSV', () => {
    afterEach(() => { vi.restoreAllMocks(); });

    it('los textos que parecen fórmulas se exportan como texto; los números no cambian', async () => {
        let archivo;
        vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => { archivo = blob; return 'blob:x'; });
        vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
        render(<ExportCSV
            data={[{ dir: '=HYPERLINK("http://malo")', total: -5 }]}
            headers={[{ label: 'Dirección', accessor: d => d.dir }, { label: 'Total', accessor: d => d.total }]}
        />);
        fireEvent.click(screen.getByText('Exportar CSV'));
        const texto = await archivo.text();
        expect(texto).toContain(`"'=HYPERLINK(""http://malo"")"`);
        expect(texto).toContain('"-5"');
    });
});
