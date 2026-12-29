import { useId, useState } from 'react';
import { api, json } from './api';
import { useAction } from './kit';
import './ui-message-recall.css';

export const recalledText = 'Tin nhắn đã được thu hồi';
export const recalledImage = 'Ảnh đã được thu hồi';

export function RecallMessage({
  url,
  refresh,
  image = false,
}: {
  url: string;
  refresh: () => void;
  image?: boolean;
}) {
  const action = useAction(),
    [open, setOpen] = useState(false),
    [done, setDone] = useState(false),
    id = useId();
  async function recall() {
    if (!(await action.run(() => api(url, json('POST', {}))))) return;
    setDone(true);
    refresh();
  }
  if (done)
    return (
      <small className="tc-recall-muted" role="status">
        Đã thu hồi
      </small>
    );
  return (
    <div className="tc-recall">
      <button
        type="button"
        className="tc-recall-trigger"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((x) => !x)}
        disabled={action.busy}
      >
        {image ? 'Thu hồi ảnh' : 'Thu hồi tin nhắn'}
      </button>
      <div className="tc-recall-confirm" id={id} hidden={!open}>
        <p>
          {image ? 'Ảnh' : 'Tin nhắn'} sẽ không còn hiển thị cho người tham gia. Việc thu hồi không
          xóa bản sao họ đã lưu.
        </p>
        <div className="tc-recall-buttons">
          <button
            type="button"
            className="tc-btn tc-btn-brand"
            onClick={() => void recall()}
            disabled={action.busy}
          >
            {action.busy ? 'Đang thu hồi…' : 'Xác nhận thu hồi'}
          </button>
          <button
            type="button"
            className="tc-btn tc-btn-outline"
            onClick={() => setOpen(false)}
            disabled={action.busy}
          >
            Giữ lại
          </button>
        </div>
        {action.result?.error && (
          <small className="tc-recall-error" role="alert">
            {action.result.message}
          </small>
        )}
      </div>
    </div>
  );
}
