import React from 'react';
import { motion } from 'motion/react';

interface AppLogoProps {
  className?: string;
  animate?: boolean;
}

export const AppLogo: React.FC<AppLogoProps> = ({ className = "w-14 h-14", animate = true }) => {
  const logoContent = (
    <svg 
      className="w-full h-full drop-shadow-[0_4px_10px_rgba(0,0,0,0.32)]" 
      viewBox="0 0 100 100" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        {/* Crisp Metallic Gold Gradient */}
        <linearGradient id="logo-gold-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="35%" stopColor="#FACC15" />
          <stop offset="72%" stopColor="#EAB308" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        {/* Rich Deep Theme-Matched Medallion Background */}
        <linearGradient id="logo-emerald-grad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="var(--brand-logo-top, #343622)" />
          <stop offset="100%" stopColor="var(--brand-logo-bottom, #1D1E12)" />
        </linearGradient>
        {/* Subtle Satin Highlight */}
        <linearGradient id="logo-sheen-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
          <stop offset="48%" stopColor="#FFFFFF" stopOpacity="0.02" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Base Circle with Rich Contrast & Crisp Gold Border */}
      <circle cx="50" cy="50" r="46" fill="url(#logo-emerald-grad)" stroke="url(#logo-gold-grad)" strokeWidth="2.75" />
      <circle cx="50" cy="50" r="45" fill="url(#logo-sheen-grad)" />
      
      {/* Outer Dotted Ring */}
      <circle cx="50" cy="50" r="41" stroke="url(#logo-gold-grad)" strokeWidth="0.85" strokeDasharray="3 2.5" opacity="0.85" />
      
      {/* Inner Ring */}
      <circle cx="50" cy="50" r="38" stroke="url(#logo-gold-grad)" strokeWidth="1" opacity="0.65" />

      {/* Crisp App Title inside the Logo */}
      <g>
        <text 
          x="50" 
          y="28" 
          fill="url(#logo-gold-grad)" 
          fontFamily="Cairo, Amiri, sans-serif" 
          fontSize="7.6" 
          fontWeight="800" 
          textAnchor="middle"
        >
          جامع الفوائد
        </text>
        {/* Decorative flourish line under the title */}
        <path d="M 33 32 Q 50 34.5 67 32" stroke="url(#logo-gold-grad)" strokeWidth="0.85" strokeLinecap="round" fill="none" opacity="0.9" />
        <path d="M 49 33.5 L 50 32.5 L 51 33.5 L 50 34.5 Z" fill="url(#logo-gold-grad)" />
      </g>

      {/* Symbolic Book & Quill Design */}
      <g transform="translate(0, 4)">
        {/* Left page */}
        <path d="M 50 60 C 45 54, 31 54, 23 57 L 23 37 C 31 34, 45 34, 50 40" stroke="url(#logo-gold-grad)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        {/* Right page */}
        <path d="M 50 60 C 55 54, 69 54, 77 57 L 77 37 C 69 34, 55 34, 50 40" stroke="url(#logo-gold-grad)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        
        {/* Book binding spine */}
        <path d="M 50 40 L 50 61" stroke="url(#logo-gold-grad)" strokeWidth="2" strokeLinecap="round" />

        {/* Mini lines inside the left page */}
        <path d="M 28 43 H 41 M 27 47 H 42 M 29 51 H 39" stroke="url(#logo-gold-grad)" strokeWidth="1.1" strokeLinecap="round" opacity="0.85" />
        
        {/* Mini lines inside the right page */}
        <path d="M 59 43 H 72 M 58 47 H 73 M 61 51 H 71" stroke="url(#logo-gold-grad)" strokeWidth="1.1" strokeLinecap="round" opacity="0.85" />

        {/* Quill/Feather Pen */}
        <path d="M 45 58 C 47 46, 58 33, 68 26 C 65 32, 59 46, 51 55 Z" fill="url(#logo-gold-grad)" />
        <path d="M 42 61 L 70 24" stroke="url(#logo-gold-grad)" strokeWidth="1.75" strokeLinecap="round" />
        <circle cx="41.5" cy="61.5" r="1.1" fill="#FFFBEB" />
      </g>

      {/* Decorative Ornaments at the bottom */}
      <g>
        <path d="M 46 80 L 50 76.5 L 54 80 L 50 83.5 Z" fill="url(#logo-gold-grad)" opacity="0.95" />
        <line x1="38" y1="80" x2="43" y2="80" stroke="url(#logo-gold-grad)" strokeWidth="0.85" strokeLinecap="round" opacity="0.7" />
        <line x1="57" y1="80" x2="62" y2="80" stroke="url(#logo-gold-grad)" strokeWidth="0.85" strokeLinecap="round" opacity="0.7" />
      </g>

      {/* Crisp Corner Stars */}
      <path d="M 21 27 L 22 30 L 25 31 L 22 32 L 21 35 L 20 32 L 17 31 L 20 30 Z" fill="url(#logo-gold-grad)" opacity="0.9" />
      <path d="M 79 27 L 80 30 L 83 31 L 80 32 L 79 35 L 78 32 L 75 31 L 78 30 Z" fill="url(#logo-gold-grad)" opacity="0.9" />
    </svg>
  );

  if (!animate) {
    return <div className={className}>{logoContent}</div>;
  }

  return (
    <motion.div 
      whileHover={{ scale: 1.06, rotate: 3 }}
      transition={{ type: "spring", stiffness: 400, damping: 15 }}
      className={className}
    >
      {logoContent}
    </motion.div>
  );
};
