import React from 'react';
import { useTheme } from '../context/ThemeContext';
import { cn } from '@/lib/utils';

interface ThemeToggleProps {
  className?: string;
  size?: number;
}

const SunIcon = ({ size, color }: { size: number; color: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="12" cy="12" r="5" fill={color} />
    <path
      d="M12 1v2m0 18v2M4.22 4.22l1.42 1.42m12.72 12.72l1.42 1.42M1 12h2m18 0h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"
      stroke={color}
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

const MoonIcon = ({ size, color }: { size: number; color: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" fill={color} />
  </svg>
);

const ThemeToggle: React.FC<ThemeToggleProps> = ({ className, size = 32 }) => {
  const { theme, setTheme } = useTheme();
  const isLight = theme === 'light';

  const switchWidth = size * 1.8;
  const switchHeight = size;
  const knobSize = switchHeight * 0.8;
  const knobIconSize = knobSize * 0.6;
  const pad = (switchHeight - knobSize) / 2;

  return (
    <button
      type="button"
      aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
      aria-pressed={isLight}
      onClick={() => setTheme(isLight ? 'dark' : 'light')}
      className={cn('shrink-0 border-0 p-0 outline-none', className)}
      style={{
        width: switchWidth,
        height: switchHeight,
        background: isLight ? '#DBDBDB' : '#424242',
        borderRadius: switchHeight / 2,
        position: 'relative',
        cursor: 'pointer',
        transition: 'background 0.2s',
        boxShadow: isLight ? '0 1px 3px rgba(0,0,0,0.06)' : '0 2px 8px rgba(0,0,0,0.10)',
      }}
    >
      <span
        style={{
          position: 'absolute',
          top: pad,
          left: isLight ? switchWidth - knobSize - pad : pad,
          width: knobSize,
          height: knobSize,
          borderRadius: '50%',
          background: '#FFFFFF',
          boxShadow: '0 1px 4px rgba(0,0,0,0.10)',
          transition: 'left 0.2s cubic-bezier(.4,1.2,.6,1)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {isLight ? (
          <SunIcon size={knobIconSize} color="#FF9100" />
        ) : (
          <MoonIcon size={knobIconSize} color="#6B6B6B" />
        )}
      </span>
    </button>
  );
};

export default ThemeToggle;
