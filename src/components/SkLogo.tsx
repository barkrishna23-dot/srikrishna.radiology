import React from 'react';

interface SkLogoProps {
  className?: string;
  size?: number;
}

export const SkLogo: React.FC<SkLogoProps> = ({ className = '', size = 52 }) => {
  return (
    <div
      className={`relative inline-flex items-center justify-center select-none shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <img
        src="/assets/aistudio/Neon_SK_Orbital_Logo_f3c679d9.png"
        alt="SK Logo"
        width={size}
        height={size}
        draggable={false}
        className="w-full h-full object-contain drop-shadow-[0_0_10px_rgba(66,216,213,0.3)]"
      />
    </div>
  );
};
