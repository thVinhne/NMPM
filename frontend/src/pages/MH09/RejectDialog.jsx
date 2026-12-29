import { useState } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog.jsx';
import { Field } from '../../components/Field.jsx';
import { REJECT_REASONS } from '../../utils/labels.js';

export function RejectDialog({ request, onReject, ...dialog }) {
  const [reasonType, setReasonType] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});

  function confirm() {
    const text = reason.trim();
    const found = {};
    if (!reasonType) found.reasonType = 'Chọn loại lý do';
    if (!text) found.reason = 'Nhập lý do từ chối';
    else if (text.length > 500) found.reason = `Tối đa 500 ký tự (đang có ${text.length})`;
    setErrors(found);
    if (!Object.keys(found).length) onReject({ reasonType, reason: text });
  }

  return (
    <ConfirmDialog title={`Từ chối hồ sơ ${request.code}?`} confirmLabel="Xác nhận từ chối" danger onConfirm={confirm} {...dialog}>
      <Field label="Loại lý do" required value={reasonType} onChange={setReasonType} error={errors.reasonType}
        options={[['', 'Chọn loại lý do'], ...Object.entries(REJECT_REASONS)]} />
      <Field label="Mô tả lý do" required multiline minRows={3} value={reason} onChange={setReason} error={errors.reason}
        helperText="Người đăng ký đọc được nội dung này." />
    </ConfirmDialog>
  );
}
