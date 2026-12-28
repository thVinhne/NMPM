import { useState } from 'react';
import { apiFetch } from '../../api/client.js';
import { useAction } from '../../hooks/useAction.js';

/** Mã sự kiện trong kết quả lưu. Lịch lặp trả `items`, mỗi buổi có thể có một mã. */
export const eventIdsOf = (saved) => [...new Set([saved.impactEventId, ...(saved.items ?? []).map((item) => item.impactEventId)])].filter(Boolean);

const hasImpact = (impact) => impact.invalidatedHolds + impact.pending + impact.approved > 0;

/**
 * Luồng lưu chung của MH11: xem trước ảnh hưởng -> xác nhận nếu có -> lưu kèm số đã xác nhận.
 * `preview` là thân của POST /api/impact-preview, hoặc null khi thay đổi không thể ảnh hưởng ai.
 * `send(confirmedImpact)` thực hiện lưu và trả kết quả của máy chủ.
 */
export function useImpactSave(onSaved) {
  const { busy, error, setError, run } = useAction();
  const [pending, setPending] = useState(null);

  async function store(job, impact, changed) {
    try {
      const saved = await job.send(impact);
      setPending(null);
      onSaved(saved);
    } catch (cause) {
      if (cause.reason !== 'IMPACT_CHANGED') {
        setPending(null);
        throw cause;
      }
      setPending({ ...job, impact: cause.details.impact, changed });
    }
  }

  const save = (job) => run(async () => {
    const impact = job.preview ? await apiFetch('/api/impact-preview', { method: 'POST', body: job.preview }) : null;
    if (impact && hasImpact(impact)) setPending({ ...job, impact, changed: false });
    else await store(job, undefined, false);
  });
  const confirm = () => run(() => store(pending, pending.impact, true));

  return { busy, error, setError, save, dialog: pending && { ...pending, busy, onConfirm: confirm, onClose: () => setPending(null) } };
}
