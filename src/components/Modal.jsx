import { useEffect } from 'react';
import { X } from 'lucide-react';

export function Modal({ title, icon: Icon, onClose, children, footer, width = 520 }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose && onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose && onClose(); }}
      role="dialog"
      aria-modal="true"
      aria-label={typeof title === 'string' ? title : '对话框'}
    >
      <div className="modal" style={{ width: `min(${width}px, 100%)` }}>
        <div className="modal-head">
          {Icon && <span style={{ color: 'var(--amber-deep)', display: 'inline-grid' }}><Icon size={19} /></span>}
          <h3>{title}</h3>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="关闭"><X size={16} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}
