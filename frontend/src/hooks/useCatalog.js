import { apiFetch } from '../api/client.js';
import { useLoad } from './useLoad.js';

const EMPTY = { campuses: [], buildings: [], equipment: [] };

/** Cơ sở, tòa và loại thiết bị, dùng để hiện tên thay cho mã số. */
export function useCatalog() {
  const { data, error, loading, reload } = useLoad(async () => {
    const [campuses, buildings, equipment] = await Promise.all(
      ['campuses', 'buildings', 'equipment'].map((name) => apiFetch(`/api/${name}`)),
    );
    return { campuses: campuses.items, buildings: buildings.items, equipment: equipment.items };
  });
  return { ...(data ?? EMPTY), error, loading, reload };
}
