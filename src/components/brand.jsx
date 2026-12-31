/** Brand mark (matches build/icon) + tiny inline glyphs used in brand spots. */
import { tr } from '../i18n.js';

export function BrandMark({ size = 22, title = 'GitHarbor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-label={title} role="img">
      <path
        d="M31.5 13.2A14.2 14.2 0 1 0 34.2 20.2H23.6"
        stroke="#f7f1e3"
        strokeWidth="4.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="17.4" cy="20" r="4.1" fill="#f3b04b" />
      <circle cx="16.1" cy="18.7" r="1.25" fill="#ffe0a8" />
    </svg>
  );
}

export function BrandLockup() {
  return (
    <>
      <div className="brand-mark">
        <BrandMark size={24} />
      </div>
      <div className="brand-text">
        <span className="brand-name">GitHarbor</span>
        <span className="brand-sub">{tr('GitHub 桌面工作台')}</span>
      </div>
    </>
  );
}
