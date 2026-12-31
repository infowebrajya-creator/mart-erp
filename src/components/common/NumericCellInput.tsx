import React, { useEffect, useRef, useState } from 'react';

interface NumericCellInputProps {
  value: number;
  min?: number;
  max?: number;
  step?: string;
  allowDecimal?: boolean;
  fallbackValue?: number;
  disabled?: boolean;
  title?: string;
  className?: string;
  onCommit: (val: number) => void;
  onBlurCommit?: (val: number) => void;
}

export const NumericCellInput: React.FC<NumericCellInputProps> = ({
  value,
  min = 0,
  max,
  step = '1',
  allowDecimal = false,
  fallbackValue = 0,
  disabled = false,
  title,
  className = '',
  onCommit,
  onBlurCommit,
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (document.activeElement !== inputRef.current) {
      setDraft(null);
    }
  }, [value]);

  const selectWhole = (el: HTMLInputElement) => {
    setTimeout(() => {
      if (document.activeElement === el) {
        try {
          el.select();
        } catch { /* ignore */ }
      }
    }, 0);
  };

  return (
    <input
      ref={inputRef}
      type="number"
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      title={title}
      value={draft !== null ? draft : value}
      onFocus={(e) => {
        setDraft(String(value));
        selectWhole(e.currentTarget);
      }}
      onMouseUp={(e) => {
        if (draft === String(value)) {
          selectWhole(e.currentTarget);
        }
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw.trim() === '') return;
        const parsed = allowDecimal ? parseFloat(raw) : parseInt(raw, 10);
        if (!isNaN(parsed) && parsed >= min) {
          onCommit(max !== undefined ? Math.min(max, parsed) : parsed);
        }
      }}
      onBlur={() => {
        const raw = draft;
        setDraft(null);
        if (raw === null) return;
        const parsed = raw.trim() === '' ? fallbackValue : allowDecimal ? parseFloat(raw) : parseInt(raw, 10);
        const safe = isNaN(parsed) || parsed < min ? fallbackValue : max !== undefined ? Math.min(max, parsed) : parsed;
        if (safe !== value) {
          onCommit(safe);
        }
        onBlurCommit?.(safe);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
};
