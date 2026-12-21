import { useState } from 'react';
import { Star } from 'lucide-react';
import { formatRating } from '../lib/format';

interface StarsProps {
  value: number | null | undefined;
  size?: number;
  className?: string;
  label?: string;
}

/** Estrelas somente leitura com suporte a meias-estrelas. */
export function Stars({ value, size = 16, className = '', label }: StarsProps) {
  const safe = value == null ? 0 : Math.max(0, Math.min(5, value));
  return (
    <span
      className={`stars ${className}`.trim()}
      role="img"
      aria-label={label ?? (value == null ? 'Sem nota' : `Nota ${formatRating(value)} de 5 estrelas`)}
      style={{ ['--star-size' as string]: `${size}px` }}
    >
      {[1, 2, 3, 4, 5].map((index) => {
        const fill = Math.max(0, Math.min(1, safe - (index - 1))) * 100;
        return (
          <span key={index} className="stars__slot">
            <Star size={size} className="stars__track" strokeWidth={1.6} aria-hidden="true" />
            <span className="stars__fill" style={{ width: `${fill}%` }} aria-hidden="true">
              <Star size={size} strokeWidth={1.6} aria-hidden="true" />
            </span>
          </span>
        );
      })}
    </span>
  );
}

interface StarPickerProps {
  value: number | null;
  onChange: (value: number | null) => void;
  size?: number;
  disabled?: boolean;
  id?: string;
}

/** Seletor interativo de estrelas com meias-estrelas (0,5 a 5). */
export function StarPicker({ value, onChange, size = 30, disabled = false, id }: StarPickerProps) {
  const [hover, setHover] = useState<number | null>(null);
  const display = hover ?? value ?? 0;

  return (
    <div className="star-picker" id={id} role="group" aria-label="Sua nota">
      <div className="star-picker__stars" onMouseLeave={() => setHover(null)}>
        {[1, 2, 3, 4, 5].map((index) => {
          const fill = Math.max(0, Math.min(1, display - (index - 1))) * 100;
          return (
            <span key={index} className="star-picker__slot" style={{ width: size, height: size }}>
              <Star size={size} className="star-picker__track" strokeWidth={1.4} aria-hidden="true" />
              <span className="star-picker__fill" style={{ width: `${fill}%` }} aria-hidden="true">
                <Star size={size} strokeWidth={1.4} aria-hidden="true" />
              </span>
              <button
                type="button"
                className="star-picker__hit star-picker__hit--half"
                disabled={disabled}
                aria-label={`Dar ${(index - 0.5).toLocaleString('pt-BR')} de 5 estrelas`}
                aria-pressed={value === index - 0.5}
                onMouseEnter={() => setHover(index - 0.5)}
                onFocus={() => setHover(index - 0.5)}
                onBlur={() => setHover(null)}
                onClick={() => onChange(value === index - 0.5 ? null : index - 0.5)}
              />
              <button
                type="button"
                className="star-picker__hit star-picker__hit--full"
                disabled={disabled}
                aria-label={`Dar ${index} de 5 estrelas`}
                aria-pressed={value === index}
                onMouseEnter={() => setHover(index)}
                onFocus={() => setHover(index)}
                onBlur={() => setHover(null)}
                onClick={() => onChange(value === index ? null : index)}
              />
            </span>
          );
        })}
      </div>
      <div className="star-picker__meta">
        <span className="star-picker__value">
          {display > 0 ? (
            <>
              <strong>{formatRating(display)}</strong> de 5
            </>
          ) : (
            'Sem nota'
          )}
        </span>
        {value != null && !disabled && (
          <button type="button" className="link-btn" onClick={() => onChange(null)}>
            Limpar nota
          </button>
        )}
      </div>
    </div>
  );
}
